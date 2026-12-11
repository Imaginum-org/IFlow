/**
 * GitHub overview through the server (BE-31). Browsers no longer call
 * api.github.com (60 requests/hour per IP, unauthenticated). The server
 * fetches a project's repo at most once per 5 minutes per repo (per server
 * instance).
 *
 * GITHUB_TOKEN (optional, raises the limit to 5,000 requests/hour): use a
 * FINE-GRAINED token with "Public repositories (read-only)" access and no
 * other permissions. Never a classic PAT with `repo` scope, and never one
 * with access to private repositories. The public-only check below is a
 * second line of defence, not a reason to use a broader token.
 *
 * Guardrails:
 *  - the repo must match ^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$ (parseRepo);
 *  - requests only ever go to https://api.github.com (asserted per request);
 *  - redirects are followed only within https://api.github.com (at most 2
 *    hops, e.g. a renamed repo); a redirect anywhere else is an error;
 *  - every response body is capped at MAX_RESPONSE_BYTES before parsing;
 *  - only PUBLIC repositories are shown, even when the token could read a
 *    private one, so a shared token can't leak private repository data;
 *  - any non-200 answer for the repository becomes one generic error;
 *    missing and private repositories are the same "not_found" (so the
 *    answer doesn't reveal that a private repo exists), never cached, and the
 *    other endpoints aren't called for them;
 *  - when GitHub fails, the last public copy is served for at most 1 hour.
 *
 * The mapping and guard functions are pure and unit tested (./github.test.ts).
 */

export const GITHUB_CACHE_MS = 5 * 60 * 1000;
export const GITHUB_API_ORIGIN = "https://api.github.com";
/** Serve a stale copy while GitHub is failing, but never one older than this. */
export const GITHUB_STALE_MAX_MS = 60 * 60 * 1000;
/** Largest response body read from GitHub (the biggest real one, commit_activity, is ~10 KB). */
export const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_REDIRECTS = 2;
/** The one message for every GitHub-side failure, so nothing about a repo's existence or visibility leaks. */
export const GITHUB_GENERIC_ERROR =
  "Couldn't load this repository from GitHub. Check that it exists and is public, then try again later.";
export const REPO_PATTERN = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

export type GithubOverview = {
  repo: {
    fullName: string;
    description: string | null;
    htmlUrl: string;
    stars: number;
    forks: number;
    openIssues: number;
    watchers: number;
    language: string | null;
    pushedAt: string | null;
  };
  commits: { sha: string; message: string; authorName: string; authorLogin: string | null; avatarUrl: string | null; date: string | null; htmlUrl: string }[];
  contributors: { login: string; avatarUrl: string | null; contributions: number; htmlUrl: string }[];
  languages: { name: string; percent: number }[];
  /** null while GitHub is still computing statistics (HTTP 202). */
  weeklyCommits: { weekStart: string; commits: number }[] | null;
  fetchedAt: string;
};

/**
 * not_configured: no valid repo on the project; not_found: missing OR private
 * (deliberately the same); rate_limited: OUR per-user limit; unavailable: any
 * other GitHub-side failure. The message is the same generic one for the last three.
 */
export type GithubErrorCode = "not_configured" | "not_found" | "rate_limited" | "unavailable";

export class GithubError extends Error {
  constructor(public code: GithubErrorCode, message: string) {
    super(message);
    this.name = "GithubError";
  }
}

/** "owner/name" as stored on Project.githubRepo, or null if it isn't one. */
export function parseRepo(value: string | null | undefined): string | null {
  const v = value?.trim();
  if (!v || v.length > 140 || !REPO_PATTERN.test(v)) return null;
  const name = v.split("/")[1];
  if (name === "." || name === "..") return null;
  return v;
}

/** The absolute API URL for `path`; throws unless it stays on https://api.github.com. */
export function githubApiUrl(path: string): URL {
  const url = new URL(path, GITHUB_API_ORIGIN);
  if (url.origin !== GITHUB_API_ORIGIN || !path.startsWith("/")) throw new GithubError("unavailable", GITHUB_GENERIC_ERROR);
  return url;
}

/** True only for a repository GitHub reports as public (private and internal are refused). */
export function isPublicRepo(json: unknown): boolean {
  const j = json as { private?: unknown; visibility?: unknown } | null;
  return !!j && typeof j === "object" && j.private === false && (j.visibility === undefined || j.visibility === "public");
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const safeUrl = (v: unknown, fallback: string): string => {
  const s = str(v);
  return s && s.startsWith("https://") ? s : fallback;
};

export function mapRepo(json: any, repo: string): GithubOverview["repo"] {
  return {
    fullName: str(json?.full_name) ?? repo,
    description: str(json?.description),
    htmlUrl: safeUrl(json?.html_url, `https://github.com/${repo}`),
    stars: num(json?.stargazers_count),
    forks: num(json?.forks_count),
    openIssues: num(json?.open_issues_count),
    watchers: num(json?.subscribers_count ?? json?.watchers_count),
    language: str(json?.language),
    pushedAt: str(json?.pushed_at),
  };
}

export function mapCommits(json: any, repo: string): GithubOverview["commits"] {
  if (!Array.isArray(json)) return [];
  return json.slice(0, 5).map((c: any) => ({
    sha: str(c?.sha) ?? "",
    message: (str(c?.commit?.message) ?? "").split("\n")[0].slice(0, 200),
    authorName: str(c?.commit?.author?.name) ?? str(c?.author?.login) ?? "Unknown",
    authorLogin: str(c?.author?.login),
    avatarUrl: str(c?.author?.avatar_url),
    date: str(c?.commit?.author?.date),
    htmlUrl: safeUrl(c?.html_url, `https://github.com/${repo}/commits`),
  }));
}

export function mapContributors(json: any): GithubOverview["contributors"] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((c: any) => typeof c?.login === "string")
    .slice(0, 5)
    .map((c: any) => ({
      login: c.login,
      avatarUrl: str(c.avatar_url),
      contributions: num(c.contributions),
      htmlUrl: safeUrl(c.html_url, `https://github.com/${encodeURIComponent(c.login)}`),
    }));
}

/** Top 5 languages by bytes, as whole percentages of the repo total. */
export function mapLanguages(json: any): GithubOverview["languages"] {
  if (!json || typeof json !== "object" || Array.isArray(json)) return [];
  const entries = Object.entries(json).filter((e): e is [string, number] => typeof e[1] === "number" && e[1] > 0);
  const total = entries.reduce((s, [, b]) => s + b, 0);
  if (total === 0) return [];
  return entries
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, bytes]) => ({ name, percent: Math.round((bytes / total) * 100) }));
}

/** Last 12 weeks of commit_activity; null when GitHub hasn't computed it yet (or it failed). */
export function mapWeekly(status: number, json: any): GithubOverview["weeklyCommits"] {
  if (status !== 200 || !Array.isArray(json) || json.length === 0) return null;
  return json.slice(-12).map((w: any) => ({
    weekStart: new Date(num(w?.week) * 1000).toISOString().slice(0, 10),
    commits: num(w?.total),
  }));
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Reads at most `max` bytes of the body as JSON; null if larger, empty or not JSON. */
export async function readJsonCapped(res: Response, max = MAX_RESPONSE_BYTES): Promise<unknown> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

type GhResult = { status: number; json: unknown };

async function gh(path: string): Promise<GhResult> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "IFlow-GitHub-Overview",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  let url = githubApiUrl(path);
  let res: Response;
  for (let hop = 0; ; hop++) {
    res = await fetch(url, {
      headers,
      redirect: "manual", // followed below, and only within api.github.com
      cache: "no-store", // our own 5-minute cache; Next's data cache would keep uncapped bodies
      signal: AbortSignal.timeout(8000),
    });
    const location = res.headers.get("location");
    if (![301, 302, 307, 308].includes(res.status) || !location) break;
    await res.body?.cancel().catch(() => {});
    if (hop >= MAX_REDIRECTS) return { status: 508, json: null };
    const target = new URL(location, url);
    if (target.origin !== GITHUB_API_ORIGIN) return { status: 502, json: null }; // never leave api.github.com
    url = target;
  }
  if (res.status !== 200) {
    await res.body?.cancel().catch(() => {});
    return { status: res.status, json: null };
  }
  return { status: 200, json: await readJsonCapped(res) };
}

type CacheEntry = { at: number; data: GithubOverview };
const cache = ((globalThis as unknown as { __iflowGithub?: Map<string, CacheEntry> }).__iflowGithub ??= new Map());

/**
 * The overview for `repo` ("owner/name"), cached per repo for
 * GITHUB_CACHE_MS. Only public repositories are cached or returned, so the
 * shared cache can't hand one company's private data to another. When GitHub
 * fails, the last public copy is returned if it is under GITHUB_STALE_MAX_MS old.
 */
export async function fetchGithubOverview(repo: string, now = Date.now()): Promise<GithubOverview> {
  if (!parseRepo(repo)) throw new GithubError("not_configured", "No GitHub repository is set for this project.");
  const hit = cache.get(repo);
  if (hit && now - hit.at < GITHUB_CACHE_MS) return hit.data;

  const base = `/repos/${repo.split("/").map(encodeURIComponent).join("/")}`;
  try {
    const main = await gh(base);
    // Missing or not public (a 404, or a 200 for a private/internal repo): one
    // "not_found", nothing cached, no other endpoint called, any old copy dropped.
    if (main.status === 404 || (main.status === 200 && !isPublicRepo(main.json))) {
      cache.delete(repo);
      throw new GithubError("not_found", GITHUB_GENERIC_ERROR);
    }
    // Any other non-200 (403/429/5xx, unreadable body): generic, stale copy allowed below.
    if (main.status !== 200) throw new GithubError("unavailable", GITHUB_GENERIC_ERROR);

    const [commits, contributors, languages, activity] = await Promise.all([
      gh(`${base}/commits?per_page=5`),
      gh(`${base}/contributors?per_page=5`),
      gh(`${base}/languages`),
      gh(`${base}/stats/commit_activity`),
    ]);
    // Secondary lists are best effort: a non-200 there shows as empty.
    const data: GithubOverview = {
      repo: mapRepo(main.json, repo),
      commits: mapCommits(commits.json, repo),
      contributors: mapContributors(contributors.json),
      languages: mapLanguages(languages.json),
      weeklyCommits: mapWeekly(activity.status, activity.json),
      fetchedAt: new Date(now).toISOString(),
    };
    cache.set(repo, { at: now, data });
    if (cache.size > 500) cache.delete(cache.keys().next().value as string);
    return data;
  } catch (e) {
    // GitHub down or limiting: the last public copy, if it is under an hour old
    // (a repo that went missing or private was dropped above).
    const stale = cache.get(repo);
    if (stale && !(e instanceof GithubError && e.code === "not_found") && now - stale.at < GITHUB_STALE_MAX_MS) return stale.data;
    if (e instanceof GithubError) throw e;
    throw new GithubError("unavailable", GITHUB_GENERIC_ERROR);
  }
}
