/** Lowercase, url-safe slug: "Acme Corp!" → "acme-corp". */
export function slugify(input: string, max = 40): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
}

/** Workspace slugs that would clash with routes, subdomains or look official. */
export const RESERVED_SLUGS = new Set([
  "www", "app", "api", "admin", "platform", "login", "signup", "signin", "logout", "invite", "help",
  "support", "status", "docs", "blog", "mail", "email", "iflow", "imaginum", "static", "assets",
  "billing", "security", "pricing", "features", "contact", "terms", "privacy", "dashboard", "settings",
]);

/** Short username from an email: "Jane.Doe+x@acme.com" → "jane.doe". */
export function usernameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "user";
  const base = local
    .split("+")[0]!
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 24);
  return base.length >= 3 ? base : `user${base}`;
}

export function randomSuffix(len = 4): string {
  return Math.random().toString(36).slice(2, 2 + len).padEnd(len, "0");
}
