/**
 * "host[:port]/database" from a Postgres connection string, for maintenance
 * scripts to say which database they are about to read or write. Never
 * includes the user name, password or query parameters.
 */
export function describeDbTarget(url: string | undefined): string {
  if (!url?.trim()) return "<DATABASE_URL not set>";
  try {
    const u = new URL(url.trim());
    // Only real Postgres URLs: anything else could put a secret where the host or path would be.
    if ((u.protocol !== "postgresql:" && u.protocol !== "postgres:") || !u.host) return "<DATABASE_URL unparseable>";
    const db = decodeURIComponent(u.pathname.replace(/^\/+/, "")) || "<no database name>";
    return `${u.host}/${db}`;
  } catch {
    return "<DATABASE_URL unparseable>";
  }
}
