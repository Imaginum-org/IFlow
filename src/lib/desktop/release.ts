/**
 * The newest published Windows app, from the latest.json file that every release carries
 * (.github/workflows/windows-app.yml). Null until the first release, or while GitHub is down.
 */
const REPO = "https://github.com/Imaginum-org/IFlow/releases";
/** Releases show up on the website and in installed apps within this many seconds. */
export const RELEASE_CHECK_SECONDS = 600;

export type WindowsRelease = { version: string; url: string; signature: string; date: string | null };

export function parseWindowsRelease(json: unknown): WindowsRelease | null {
  const r = json as { version?: unknown; pub_date?: unknown; platforms?: Record<string, { url?: unknown; signature?: unknown } | undefined> } | null;
  const file = r?.platforms?.["windows-x86_64"];
  if (!r || !file) return null;
  if (typeof r.version !== "string" || !/^\d+\.\d+\.\d+$/.test(r.version)) return null;
  // People run this file: never pass on an address outside our own releases.
  if (typeof file.url !== "string" || !file.url.startsWith(`${REPO}/download/windows-v${r.version}/`) || !file.url.endsWith(".exe")) return null;
  if (typeof file.signature !== "string" || !file.signature) return null;
  const date = typeof r.pub_date === "string" && !Number.isNaN(Date.parse(r.pub_date)) ? r.pub_date : null;
  return { version: r.version, url: file.url, signature: file.signature, date };
}

export async function latestWindowsRelease(): Promise<WindowsRelease | null> {
  try {
    const res = await fetch(`${REPO}/latest/download/latest.json`, {
      next: { revalidate: RELEASE_CHECK_SECONDS },
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? parseWindowsRelease(await res.json()) : null;
  } catch {
    return null;
  }
}
