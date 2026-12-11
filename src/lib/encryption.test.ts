import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DECRYPTION_FAILED,
  decryptValue,
  decryptWithInfo,
  encryptValue,
  encryptV1ForTests,
  envVarAad,
  isCurrentFormat,
} from "./encryption";

// The key is read at call time, so setting it here (after imports) is enough.
process.env.ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

test("v2 round-trip, with and without AAD", () => {
  const plain = "postgres://user:p@ss:word@host/db"; // colons inside the secret are fine
  const a = encryptValue(plain);
  assert.ok(isCurrentFormat(a));
  assert.equal(decryptValue(a), plain);

  const aad = envVarAad("env1", "DATABASE_URL");
  const b = encryptValue(plain, aad);
  assert.equal(decryptValue(b, aad), plain);
  assert.notEqual(encryptValue(plain, aad), b, "random IV: same input encrypts differently");
});

test("a v2 value bound to one place does not decrypt in another", () => {
  const b = encryptValue("secret", envVarAad("env1", "A"));
  assert.equal(decryptValue(b, envVarAad("env2", "A")), DECRYPTION_FAILED);
  assert.equal(decryptValue(b), DECRYPTION_FAILED);
});

test("tampered v2 ciphertext is rejected", () => {
  const b = encryptValue("secret");
  const parts = b.split(":");
  parts[3] = (parts[3]![0] === "0" ? "1" : "0") + parts[3]!.slice(1);
  assert.equal(decryptValue(parts.join(":")), DECRYPTION_FAILED);
});

test("legacy v1 values (current key) still decrypt", () => {
  const v1 = encryptV1ForTests("old secret", process.env.ENCRYPTION_KEY!);
  assert.equal(isCurrentFormat(v1), false);
  assert.deepEqual(decryptWithInfo(v1), { value: "old secret", via: "v1" });
});

test("legacy v1 values written with the public dev key are readable and flagged", () => {
  const v1 = encryptV1ForTests("dev secret", "fallback_development_key_32_bytes_!");
  assert.deepEqual(decryptWithInfo(v1), { value: "dev secret", via: "v1-fallback-key" });
  process.env.ENCRYPTION_LEGACY_FALLBACK = "off";
  try {
    assert.equal(decryptWithInfo(v1).via, "failed");
  } finally {
    delete process.env.ENCRYPTION_LEGACY_FALLBACK;
  }
});

test("legacy cleartext passes through and is flagged", () => {
  assert.deepEqual(decryptWithInfo("plain-value"), { value: "plain-value", via: "plaintext" });
});

test("v2 is fast: 200 decrypts well under 200 ms", () => {
  const values = Array.from({ length: 200 }, (_, i) => encryptValue(`value-${i}`, envVarAad("env", `K${i}`)));
  const t = performance.now();
  values.forEach((v, i) => assert.equal(decryptValue(v, envVarAad("env", `K${i}`)), `value-${i}`));
  assert.ok(performance.now() - t < 200, `took ${Math.round(performance.now() - t)} ms`);
});
