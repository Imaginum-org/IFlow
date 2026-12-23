/**
 * Company branding (works in the browser and on the server): each workspace can show
 * its own name, logo and colour next to IFlow's ("TCS on IFlow").
 */

export const MAX_LOGO_BYTES = 512 * 1024;
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type LogoType = (typeof LOGO_TYPES)[number];

export type Branding = {
  name: string;
  /** Null = no logo uploaded. */
  logoUrl: string | null;
  /** #RRGGBB, or null for IFlow's default. */
  brandColor: string | null;
};

/** Colours offered in settings. Any #RRGGBB is accepted too. */
export const BRAND_SWATCHES = ["#0B6A80", "#5B5FEF", "#2563EB", "#0EA5E9", "#0F766E", "#16A34A", "#CA8A04", "#EA580C", "#DC2626", "#DB2777", "#7C3AED", "#334155", "#111827"];

/**
 * The real type of an uploaded logo, read from its first bytes (never the file name or
 * the browser's claim). SVG is not accepted: it can carry scripts.
 */
export function detectLogoType(bytes: Uint8Array): LogoType | null {
  const at = (i: number) => bytes[i];
  if (bytes.length >= 8 && at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47 && at(4) === 0x0d && at(5) === 0x0a && at(6) === 0x1a && at(7) === 0x0a) {
    return "image/png";
  }
  if (bytes.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(at(0)!, at(1)!, at(2)!, at(3)!) === "RIFF" &&
    String.fromCharCode(at(8)!, at(9)!, at(10)!, at(11)!) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/** Why a logo file can't be used, or null. */
export function logoProblem(bytes: Uint8Array): string | null {
  if (bytes.length === 0) return "That file is empty";
  if (bytes.length > MAX_LOGO_BYTES) return "Logos must be 512 KB or smaller";
  if (!detectLogoType(bytes)) return "Use a PNG, JPEG or WebP image";
  return null;
}

/** Where a company's logo is served. The version changes with every upload, so browsers can cache it for good. */
export function logoPath(orgId: string, version: string | null | undefined): string | null {
  return version ? `/api/public/logo/${orgId}?v=${encodeURIComponent(version)}` : null;
}

/** Normalised #RRGGBB, or null when it isn't one. */
export function normalizeBrandColor(input: string | null | undefined): string | null {
  const s = (input ?? "").trim();
  const m = /^#?([0-9a-f]{6})$/i.exec(s);
  return m ? `#${m[1]!.toUpperCase()}` : null;
}

export function companyNameProblem(name: string): string | null {
  const n = name.trim();
  if (n.length < 2) return "Company names need at least 2 characters";
  if (n.length > 60) return "Company names can be at most 60 characters";
  return null;
}

/** "Tata Consultancy Services" → "TC"; "imaginum" → "IM". For the tile shown when there is no logo. */
export function companyInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}
