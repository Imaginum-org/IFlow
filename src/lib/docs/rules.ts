/** Rules for Docs that both the server and the browser use (no database access here). */

export const MAX_DOC_TITLE = 150;
export const MAX_DOC_CONTENT = 500_000;
/** Pages can be nested this deep. */
export const MAX_DOC_DEPTH = 8;
export const DOC_ICONS = [
  "📄", "📘", "📝", "📋", "📌", "📊", "📅", "🗂️",
  "🚀", "🎯", "💡", "⚙️", "🔧", "🐛", "🔒", "🧪",
  "🎨", "📣", "🤝", "👋", "🏠", "⭐", "✅", "❓",
] as const;

/* ─────────────────────────── links ─────────────────────────── */

export type DocProvider = { id: "google" | "microsoft" | "other"; label: string };

/** Only web addresses: anything else (javascript:, file:) is refused. */
export function normalizeDocUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw || raw.length > 2000 || /\s/.test(raw)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".") || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

const under = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

export function providerOf(link: string | null): DocProvider {
  let url: URL;
  try {
    url = new URL(link ?? "");
  } catch {
    return { id: "other", label: "Link" };
  }
  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  if (host === "docs.google.com") {
    const kind = /^\/(?:a\/[^/]+\/)?(document|spreadsheets|presentation|forms)\//.exec(path)?.[1];
    const label = { document: "Google Doc", spreadsheets: "Google Sheet", presentation: "Google Slides", forms: "Google Form" }[kind ?? ""] ?? "Google Drive";
    return { id: "google", label };
  }
  if (host === "drive.google.com") return { id: "google", label: "Google Drive" };
  if (["sharepoint.com", "onedrive.live.com", "1drv.ms", "office.com", "cloud.microsoft", "officeapps.live.com"].some((d) => under(host, d))) {
    // SharePoint and OneDrive share links carry the app: /:w:/ Word, /:x:/ Excel, /:p:/ PowerPoint.
    const app = /^\/:([wxp]):\//.exec(path)?.[1] ?? (host.startsWith("word") ? "w" : host.startsWith("excel") ? "x" : host.startsWith("powerpoint") ? "p" : /\.docx?\b/i.test(link!) ? "w" : "");
    return { id: "microsoft", label: { w: "Word", x: "Excel", p: "PowerPoint" }[app] ?? "Microsoft 365" };
  }
  return { id: "other", label: host.replace(/^www\./, "") };
}

/** Google's own read-only view of a document, which it lets other sites show. Null when there isn't one. */
export function embedUrlOf(link: string | null): string | null {
  let url: URL;
  try {
    url = new URL(link ?? "");
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const id = /\/d\/([A-Za-z0-9_-]{15,})/.exec(url.pathname)?.[1];
  if (!id) return null;
  if (url.hostname === "drive.google.com" && url.pathname.startsWith("/file/")) return `https://drive.google.com/file/d/${id}/preview`;
  if (url.hostname !== "docs.google.com") return null;
  const kind = /^\/(?:a\/[^/]+\/)?(document|spreadsheets|presentation)\//.exec(url.pathname)?.[1];
  if (!kind) return null;
  return `https://docs.google.com/${kind}/d/${id}/${kind === "presentation" ? "embed" : "preview"}`;
}

/* ─────────────────────────── tree ─────────────────────────── */

type Node = { id: string; parentId: string | null; title: string };

/** Each parent's children by title. A document whose parent isn't in the list is shown at the top. */
export function childrenByParent<T extends Node>(docs: T[]): Map<string | null, T[]> {
  const ids = new Set(docs.map((d) => d.id));
  const out = new Map<string | null, T[]>();
  for (const d of docs) {
    const parent = d.parentId && ids.has(d.parentId) ? d.parentId : null;
    out.set(parent, [...(out.get(parent) ?? []), d]);
  }
  for (const list of out.values()) list.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }));
  return out;
}

/** The documents above `id`, from the top down. */
export function ancestorsOf<T extends Node>(docs: T[], id: string): T[] {
  const byId = new Map(docs.map((d) => [d.id, d]));
  const out: T[] = [];
  const seen = new Set([id]);
  for (let p = byId.get(id)?.parentId; p && byId.has(p) && !seen.has(p); p = byId.get(p)!.parentId) {
    seen.add(p);
    out.unshift(byId.get(p)!);
  }
  return out;
}

/** `id` and everything under it: the places it can't be moved to. */
export function subtreeIds(docs: Node[], id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const d of docs) {
      if (d.parentId && out.has(d.parentId) && !out.has(d.id)) {
        out.add(d.id);
        grew = true;
      }
    }
  }
  return out;
}

/** Why `id` can't go under `parentId`, or null. */
export function moveProblem(docs: Node[], id: string | null, parentId: string | null): string | null {
  if (!parentId) return null;
  if (!docs.some((d) => d.id === parentId)) return "That page isn't in this project any more";
  if (id && subtreeIds(docs, id).has(parentId)) return "A page can't go inside itself";
  const above = ancestorsOf(docs, parentId).length + 1;
  const height = (x: string, guard = 0): number => (guard > 20 ? 0 : 1 + Math.max(0, ...docs.filter((d) => d.parentId === x).map((d) => height(d.id, guard + 1))));
  if (above + (id ? height(id) : 1) > MAX_DOC_DEPTH) return `Pages can be nested at most ${MAX_DOC_DEPTH} deep`;
  return null;
}

/* ─────────────────────────── content ─────────────────────────── */

/**
 * A page's saved content: JSON { "page-0": "<html>" }. Older documents are plain HTML or a list,
 * and may hold several sheets.
 */
export function parseDocContent(content: string | null): Record<string, string> {
  const raw = (content ?? "").trim();
  if (raw.startsWith("{") || raw.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(raw);
      const entries = Array.isArray(parsed)
        ? parsed.map((html, i) => [`page-${i}`, typeof html === "string" ? html : ""] as const)
        : parsed && typeof parsed === "object"
          ? Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === "string")
          : [];
      if (entries.length > 0) return Object.fromEntries(entries);
    } catch {
      /* HTML that happens to start with a bracket */
    }
  }
  return { "page-0": raw };
}

/** The sheets' ids in order (page-0 first, then by when they were added). */
export function sheetOrder(ids: string[]): string[] {
  const n = (id: string) => parseInt(id.replace("page-", ""), 10) || 0;
  return [...ids].sort((a, b) => n(a) - n(b));
}

const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/** Old documents repeat their title as the first heading; then it isn't shown a second time above the text. */
export function startsWithTitle(content: string | null, title: string): boolean {
  const pages = parseDocContent(content);
  const first = pages[sheetOrder(Object.keys(pages))[0] ?? ""] ?? "";
  const h1 = /^\s*<h1[^>]*>([\s\S]*?)<\/h1>/.exec(first)?.[1];
  return h1 !== undefined && decode(h1.replace(/<[^>]*>/g, "")).trim().toLowerCase() === title.trim().toLowerCase();
}
