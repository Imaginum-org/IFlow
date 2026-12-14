/**
 * The IFlow GitHub App: configuration, signing in as the app (JWT) and as an installation,
 * webhook signatures, the signed install "state", and the few GitHub API calls IFlow makes.
 * Setup for IFlow staff: docs/GITHUB.md.
 *
 * Environment (all six, or GitHub stays off and the Admin card says so):
 *   GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_PRIVATE_KEY (PEM; "\n" escapes are fine),
 *   GITHUB_APP_WEBHOOK_SECRET, GITHUB_APP_CLIENT_ID, GITHUB_APP_CLIENT_SECRET.
 *
 * Guardrails: requests only go to https://api.github.com and https://github.com, bodies are
 * capped, every call has a timeout, and installation tokens live only in this process's memory.
 */
import { createHmac, createSign, randomBytes, timingSafeEqual } from "node:crypto";

export type GithubAppConfig = {
  appId: string;
  slug: string;
  privateKey: string;
  webhookSecret: string;
  clientId: string;
  clientSecret: string;
};

export function githubAppConfig(env: NodeJS.ProcessEnv = process.env): GithubAppConfig | null {
  const appId = env.GITHUB_APP_ID?.trim();
  const slug = env.GITHUB_APP_SLUG?.trim();
  const privateKey = env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  const webhookSecret = env.GITHUB_APP_WEBHOOK_SECRET?.trim();
  const clientId = env.GITHUB_APP_CLIENT_ID?.trim();
  const clientSecret = env.GITHUB_APP_CLIENT_SECRET?.trim();
  if (!appId || !slug || !privateKey || !webhookSecret || !clientId || !clientSecret) return null;
  if (!/^[a-z0-9-]{1,80}$/i.test(slug) || !/^\d{1,12}$/.test(appId)) return null;
  return { appId, slug, privateKey, webhookSecret, clientId, clientSecret };
}

const API = "https://api.github.com";
const WEB = "https://github.com";
const MAX_BODY = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;

export class GithubAppError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "GithubAppError";
  }
}

const b64url = (buf: Buffer | string) => Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** A JWT that signs in as the app itself (10 minutes, RS256), per GitHub's docs. */
export function appJwt(cfg: Pick<GithubAppConfig, "appId" | "privateKey">, nowSec = Math.floor(Date.now() / 1000)): string {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({ iat: nowSec - 60, exp: nowSec + 9 * 60, iss: cfg.appId }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${payload}`);
  return `${header}.${payload}.${b64url(signer.sign(cfg.privateKey))}`;
}

/** Is `signature` (X-Hub-Signature-256) right for this exact body? */
export function verifyWebhookSignature(secret: string, body: string, signature: string | null): boolean {
  if (!signature || !signature.startsWith("sha256=")) return false;
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`);
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * The install link's `state`: which company and admin started the install, signed with
 * AUTH_SECRET and valid for 30 minutes. GitHub hands it back to /api/github/setup.
 */
export function signInstallState(secret: string, orgId: string, userId: string, nowMs = Date.now()): string {
  const body = b64url(JSON.stringify({ o: orgId, u: userId, e: nowMs + 30 * 60_000, n: randomBytes(8).toString("hex") }));
  return `${body}.${b64url(createHmac("sha256", secret).update(body).digest())}`;
}

export function readInstallState(secret: string, state: string | null, nowMs = Date.now()): { orgId: string; userId: string } | null {
  if (!state || state.length > 600) return null;
  const [body, sig] = state.split(".");
  if (!body || !sig) return null;
  const expected = b64url(createHmac("sha256", secret).update(body).digest());
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const v = JSON.parse(Buffer.from(body.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as { o?: unknown; u?: unknown; e?: unknown };
    if (typeof v.o !== "string" || typeof v.u !== "string" || typeof v.e !== "number" || v.e < nowMs) return null;
    return { orgId: v.o, userId: v.u };
  } catch {
    return null;
  }
}

async function call<T>(url: string, init: RequestInit & { token?: string; jwt?: string } = {}): Promise<T> {
  if (!url.startsWith(`${API}/`) && !url.startsWith(`${WEB}/`)) throw new GithubAppError(0, "Refusing a non-GitHub URL");
  const headers: Record<string, string> = {
    Accept: url.startsWith(WEB) ? "application/json" : "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "IFlow-GitHub-App",
    ...((init.headers as Record<string, string>) ?? {}),
  };
  if (init.token) headers.Authorization = `token ${init.token}`;
  if (init.jwt) headers.Authorization = `Bearer ${init.jwt}`;
  const res = await fetch(url, { ...init, headers, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  const text = await res.text();
  if (text.length > MAX_BODY) throw new GithubAppError(res.status, "GitHub's answer was too large");
  if (!res.ok) throw new GithubAppError(res.status, `GitHub answered ${res.status}`);
  return (text ? JSON.parse(text) : null) as T;
}

export type InstallationInfo = { id: string; accountLogin: string; accountType: string; suspended: boolean };

export async function getInstallation(cfg: GithubAppConfig, installationId: string): Promise<InstallationInfo> {
  const data = await call<{ id: number; account: { login: string; type: string } | null; suspended_at: string | null }>(
    `${API}/app/installations/${encodeURIComponent(installationId)}`,
    { jwt: appJwt(cfg) },
  );
  return { id: String(data.id), accountLogin: data.account?.login ?? "unknown", accountType: data.account?.type ?? "Organization", suspended: !!data.suspended_at };
}

/** Removes the app from that GitHub account (IFlow → Disconnect). */
export async function deleteInstallation(cfg: GithubAppConfig, installationId: string): Promise<void> {
  await call(`${API}/app/installations/${encodeURIComponent(installationId)}`, { method: "DELETE", jwt: appJwt(cfg) });
}

/** The person who just installed: exchanges GitHub's one-time `code` for their user token. */
export async function exchangeUserCode(cfg: GithubAppConfig, code: string): Promise<string> {
  const data = await call<{ access_token?: string; error?: string }>(`${WEB}/login/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: cfg.clientId, client_secret: cfg.clientSecret, code }),
  });
  if (!data?.access_token) throw new GithubAppError(400, "GitHub didn't accept the sign-in code");
  return data.access_token;
}

/**
 * Can this GitHub user manage the installation? Proves the installation id in the redirect is one
 * the admin actually installed (anyone can type an id into a URL).
 */
export async function userCanSeeInstallation(userToken: string, installationId: string): Promise<boolean> {
  for (let page = 1; page <= 5; page++) {
    const data = await call<{ installations: { id: number }[] }>(`${API}/user/installations?per_page=100&page=${page}`, { token: userToken });
    if (data.installations.some((i) => String(i.id) === installationId)) return true;
    if (data.installations.length < 100) return false;
  }
  return false;
}

const tokens = new Map<string, { token: string; until: number }>();

/** A short-lived token that acts as the installation (cached until 5 minutes before it expires). */
export async function installationToken(cfg: GithubAppConfig, installationId: string): Promise<string> {
  const hit = tokens.get(installationId);
  if (hit && hit.until > Date.now()) return hit.token;
  const data = await call<{ token: string; expires_at: string }>(`${API}/app/installations/${encodeURIComponent(installationId)}/access_tokens`, {
    method: "POST",
    jwt: appJwt(cfg),
  });
  tokens.set(installationId, { token: data.token, until: new Date(data.expires_at).getTime() - 5 * 60_000 });
  return data.token;
}

export type RepoRef = { fullName: string; htmlUrl: string };
export type PullRef = {
  number: number;
  title: string;
  html_url: string;
  state: "open" | "closed";
  draft?: boolean;
  merged_at: string | null;
  closed_at: string | null;
  updated_at: string;
  user: { login: string } | null;
  head: { ref: string };
};

export async function listInstallationRepos(token: string, max = 30): Promise<RepoRef[]> {
  const data = await call<{ repositories: { full_name: string; html_url: string; archived?: boolean }[] }>(`${API}/installation/repositories?per_page=100`, { token });
  return data.repositories.filter((r) => !r.archived).slice(0, max).map((r) => ({ fullName: r.full_name, htmlUrl: r.html_url }));
}

const repoPath = (fullName: string) => fullName.split("/").map(encodeURIComponent).join("/");

export async function listRecentPulls(token: string, repo: string): Promise<PullRef[]> {
  return call<PullRef[]>(`${API}/repos/${repoPath(repo)}/pulls?state=all&sort=updated&direction=desc&per_page=50`, { token });
}

export async function listBranches(token: string, repo: string): Promise<{ name: string }[]> {
  return call<{ name: string }[]>(`${API}/repos/${repoPath(repo)}/branches?per_page=100`, { token });
}

export const installUrl = (cfg: GithubAppConfig, state: string) => `${WEB}/apps/${cfg.slug}/installations/new?state=${encodeURIComponent(state)}`;
export const manageUrl = (accountType: string, accountLogin: string, installationId: string) =>
  accountType === "Organization"
    ? `${WEB}/organizations/${encodeURIComponent(accountLogin)}/settings/installations/${encodeURIComponent(installationId)}`
    : `${WEB}/settings/installations/${encodeURIComponent(installationId)}`;
