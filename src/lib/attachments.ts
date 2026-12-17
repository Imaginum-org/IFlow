/**
 * File attachments on issues: which files are allowed, how big, and where they live in
 * Cloudinary. Shared by the upload button (browser) and the server actions.
 */
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENTS_PER_ISSUE = 50;

/** Shown inline as pictures. */
export const IMAGE_FORMATS = ["png", "jpg", "jpeg", "gif", "webp"] as const;
/** Kept as plain files. No HTML or SVG: those could run scripts when opened. */
export const FILE_FORMATS = ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "csv", "txt", "md", "json", "log", "zip", "rtf", "odt", "ods", "key", "numbers", "pages", "fig", "sketch", "mp4", "mov"] as const;
export const ATTACHMENT_FORMATS = [...IMAGE_FORMATS, ...FILE_FORMATS].join(",");

/** Each company's files sit in their own folder, so they can be listed, exported or deleted together. */
export const attachmentFolder = (orgId: string) => `iflow/${orgId}/files`;

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** "image" files are uploaded as pictures; everything else as a raw file. */
export function resourceTypeFor(name: string): "image" | "raw" {
  return (IMAGE_FORMATS as readonly string[]).includes(extensionOf(name)) ? "image" : "raw";
}

/** Why a file can't be attached, or null when it can. */
export function attachmentProblem(file: { name: string; size: number }): string | null {
  const ext = extensionOf(file.name);
  if (!ext || !ATTACHMENT_FORMATS.split(",").includes(ext)) return `${file.name}: that kind of file can't be attached`;
  if (file.size > ATTACHMENT_MAX_BYTES) return `${file.name} is over 10 MB`;
  if (file.size === 0) return `${file.name} is empty`;
  return null;
}

/** 1536 → "1.5 KB". */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * True when a Cloudinary upload result really is one of this company's attachments: served by
 * our Cloudinary account, from the company's folder, as the resource type it claims.
 */
export function isOwnAttachment(input: { url: string; publicId: string; resourceType: string }, cloudName: string, orgId: string): boolean {
  if (input.resourceType !== "image" && input.resourceType !== "raw") return false;
  if (!input.publicId.startsWith(`${attachmentFolder(orgId)}/`) || input.publicId.includes("..")) return false;
  let url: URL;
  try {
    url = new URL(input.url);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.hostname === "res.cloudinary.com" &&
    url.pathname.startsWith(`/${cloudName}/${input.resourceType}/upload/`) &&
    decodeURIComponent(url.pathname).includes(input.publicId)
  );
}
