import crypto from 'crypto';
import { log } from './log';

/**
 * Encryption at rest for team secrets (environment variables, the Google refresh token).
 *
 * v2 (written by encryptValue):  "v2:<iv>:<authTag>:<ciphertext>" (hex parts)
 *   AES-256-GCM with a key derived ONCE per process from ENCRYPTION_KEY (HKDF-SHA256),
 *   so encrypting/decrypting costs microseconds. An optional `aad` binds a value to
 *   where it is stored (e.g. one environment variable), so ciphertexts can't be
 *   swapped between rows; decrypt with the same `aad`.
 *
 * v1 (legacy, read-only):        "<salt>:<iv>:<authTag>:<ciphertext>"
 *   PBKDF2-SHA512 100k rounds per value (~150 ms of blocking CPU each). Still readable;
 *   scripts/db/reencrypt-secrets.ts rewrites them as v2.
 *
 * ENCRYPTION_KEY must be a random 32-byte value (hex/base64); see docs/ENVIRONMENT.md.
 * In production a missing key fails closed. The public development fallback key is only
 * used to READ old values that were written with it, until those are re-encrypted; set
 * ENCRYPTION_LEGACY_FALLBACK=off to refuse even that.
 */
const FALLBACK_KEY = 'fallback_development_key_32_bytes_!';
const ALGORITHM = 'aes-256-gcm';
const V2 = 'v2';
const V2_IV_BYTES = 12;
const V1_ITERATIONS = 100000;
export const DECRYPTION_FAILED = '*** DECRYPTION_FAILED ***';

function configuredKey(): string | undefined {
  return typeof process !== 'undefined' && process.env ? process.env.ENCRYPTION_KEY?.trim() || undefined : undefined;
}
const isProduction = () => typeof process !== 'undefined' && process.env?.NODE_ENV === 'production';
const legacyFallbackAllowed = () => (process.env.ENCRYPTION_LEGACY_FALLBACK ?? 'on').toLowerCase() !== 'off';

function requireKey(): string {
  const key = configuredKey();
  if (!key && isProduction()) {
    throw new Error('ENCRYPTION_KEY is not set. Refusing to encrypt secrets with a fallback key.');
  }
  return key || FALLBACK_KEY;
}

const v2Keys = new Map<string, Buffer>();
function v2Key(material: string): Buffer {
  let k = v2Keys.get(material);
  if (!k) {
    k = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(material, 'utf8'), Buffer.from('iflow/encryption/v2'), Buffer.from('aes-256-gcm'), 32));
    v2Keys.set(material, k);
  }
  return k;
}

/** True when the stored value is in the current (v2) format. */
export function isCurrentFormat(stored: string): boolean {
  return typeof stored === 'string' && stored.startsWith(`${V2}:`);
}

/** Encrypts `text` (v2). Pass the same `aad` to decryptValue. */
export function encryptValue(text: string, aad?: string): string {
  const key = v2Key(requireKey());
  const iv = crypto.randomBytes(V2_IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  if (aad) cipher.setAAD(Buffer.from(aad, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [V2, iv.toString('hex'), cipher.getAuthTag().toString('hex'), encrypted.toString('hex')].join(':');
}

export type DecryptOutcome = {
  value: string;
  /** How the value was read: "v2", "v1", "v1-fallback-key" (written with the public dev key), "plaintext" (legacy, never encrypted), "failed". */
  via: 'v2' | 'v1' | 'v1-fallback-key' | 'plaintext' | 'failed';
};

/** Decrypts and reports which path was needed (used by the re-encryption script). */
export function decryptWithInfo(encryptedText: string, aad?: string): DecryptOutcome {
  if (!encryptedText) return { value: '', via: 'plaintext' };
  const parts = encryptedText.split(':');
  if (parts.length !== 4) {
    // Legacy cleartext written before encryption existed.
    return { value: encryptedText, via: 'plaintext' };
  }
  const primary = requireKey();
  if (parts[0] === V2) {
    try {
      return { value: decryptV2(parts, v2Key(primary), aad), via: 'v2' };
    } catch {
      // Only the format version: never the key, the ciphertext, the AAD or the value.
      log.error('encryption.decrypt_failed', { version: 'v2' });
      return { value: DECRYPTION_FAILED, via: 'failed' };
    }
  }
  try {
    return { value: decryptV1(parts, primary), via: 'v1' };
  } catch {
    // Legacy rows encrypted with the dev fallback key before a real ENCRYPTION_KEY existed.
    if (primary !== FALLBACK_KEY && legacyFallbackAllowed()) {
      try {
        const value = decryptV1(parts, FALLBACK_KEY);
        if (isProduction()) warnFallbackOnce();
        return { value, via: 'v1-fallback-key' };
      } catch {
        // fall through
      }
    }
    log.error('encryption.decrypt_failed', { version: 'v1' });
    return { value: DECRYPTION_FAILED, via: 'failed' };
  }
}

/** Decrypts a stored value. Returns DECRYPTION_FAILED (never throws) when it can't. */
export function decryptValue(encryptedText: string, aad?: string): string {
  return decryptWithInfo(encryptedText, aad).value;
}

let warnedFallback = false;
function warnFallbackOnce() {
  if (warnedFallback) return;
  warnedFallback = true;
  log.warn('encryption.legacy_fallback_key_used', { hint: 'Some secrets are still encrypted with the public development key. Run scripts/db/reencrypt-secrets.ts.' });
}

function decryptV2(parts: string[], key: Buffer, aad?: string): string {
  const [, ivHex, tagHex, ctHex] = parts as [string, string, string, string];
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  if (aad) decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(ctHex, 'hex')), decipher.final()]).toString('utf8');
}

function decryptV1(parts: string[], keyMaterial: string): string {
  const [saltHex, ivHex, authTagHex, encryptedHex] = parts as [string, string, string, string];
  const key = crypto.pbkdf2Sync(keyMaterial, Buffer.from(saltHex, 'hex'), V1_ITERATIONS, 32, 'sha512');
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

/** Test helper: writes a value in the legacy v1 format (never used by the app). */
export function encryptV1ForTests(text: string, keyMaterial: string): string {
  const salt = crypto.randomBytes(64);
  const key = crypto.pbkdf2Sync(keyMaterial, salt, V1_ITERATIONS, 32, 'sha512');
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return [salt.toString('hex'), iv.toString('hex'), cipher.getAuthTag().toString('hex'), encrypted].join(':');
}

/** Where an environment variable's value is bound (AAD): its environment and key. */
export const envVarAad = (environmentId: string, key: string) => `env-var:${environmentId}:${key}`;
