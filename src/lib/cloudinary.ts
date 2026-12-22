/** Server-side Cloudinary basics: signing a browser's direct upload, and deleting a file. */
import { createHash } from "node:crypto";
import { ATTACHMENT_FORMATS, attachmentFolder } from "@/lib/attachments";
import { log } from "@/lib/log";

export function cloudinary() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  return cloudName && apiKey && apiSecret ? { cloudName, apiKey, apiSecret } : null;
}

const sign = (params: string, secret: string) => createHash("sha1").update(params + secret).digest("hex");

export type FileSignature = { cloudName: string; apiKey: string; timestamp: number; signature: string; folder: string; allowedFormats: string };

/** A short-lived signature for uploading one file to the company's folder; null when Cloudinary isn't set up. */
export function signFileUpload(orgId: string): FileSignature | null {
  const c = cloudinary();
  if (!c) return null;
  const folder = attachmentFolder(orgId);
  const timestamp = Math.floor(Date.now() / 1000);
  // Cloudinary signs the alphabetically sorted parameters (not file, api_key or resource_type).
  const signature = sign(`allowed_formats=${ATTACHMENT_FORMATS}&folder=${folder}&timestamp=${timestamp}`, c.apiSecret);
  return { cloudName: c.cloudName, apiKey: c.apiKey, timestamp, signature, folder, allowedFormats: ATTACHMENT_FORMATS };
}

/** Best effort: a file left behind in Cloudinary is only storage, never visible in IFlow. */
export async function destroyFile(publicId: string, resourceType: string) {
  const c = cloudinary();
  if (!c) return;
  try {
    const timestamp = Math.floor(Date.now() / 1000);
    const body = new URLSearchParams({ public_id: publicId, timestamp: String(timestamp), api_key: c.apiKey, signature: sign(`public_id=${publicId}&timestamp=${timestamp}`, c.apiSecret) });
    const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloudName}/${resourceType === "image" ? "image" : "raw"}/destroy`, { method: "POST", body, signal: AbortSignal.timeout(8000) });
    if (!res.ok) log.warn("attachment.destroy_failed", { status: res.status });
  } catch (error) {
    log.warn("attachment.destroy_failed", { error });
  }
}
