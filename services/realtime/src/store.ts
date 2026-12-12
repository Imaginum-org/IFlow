import pg from "pg";

/**
 * Persistence for collaborative documents: the Yjs state lives in
 * "Notebook"."ydoc". Every statement is pinned to the organization from the
 * verified ticket, so a document can never be read or written across companies.
 */
export class NotebookStore {
  private pool: pg.Pool;

  constructor(connectionString: string) {
    this.pool = new pg.Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX ?? 5),
      idleTimeoutMillis: 30_000,
      // Managed Postgres (Neon/RDS) needs TLS, and the server certificate is verified.
      // sslmode in the URL still wins. PG_SSL_NO_VERIFY=1 turns verification off (only
      // for a self-signed local/test database; never in production).
      ssl: /sslmode=disable/.test(connectionString)
        ? undefined
        : { rejectUnauthorized: process.env.PG_SSL_NO_VERIFY !== "1" },
    });
  }

  async load(notebookId: string, orgId: string): Promise<Uint8Array | null> {
    const r = await this.pool.query<{ ydoc: Buffer | null }>(
      'SELECT "ydoc" FROM "Notebook" WHERE "id" = $1 AND "organizationId" = $2',
      [notebookId, orgId],
    );
    const row = r.rows[0];
    if (!row) throw new Error("notebook not found");
    return row.ydoc ? new Uint8Array(row.ydoc) : null;
  }

  async exists(notebookId: string, orgId: string): Promise<boolean> {
    const r = await this.pool.query('SELECT 1 FROM "Notebook" WHERE "id" = $1 AND "organizationId" = $2', [notebookId, orgId]);
    return (r.rowCount ?? 0) > 0;
  }

  async save(notebookId: string, orgId: string, state: Uint8Array): Promise<void> {
    await this.pool.query('UPDATE "Notebook" SET "ydoc" = $3 WHERE "id" = $1 AND "organizationId" = $2', [notebookId, orgId, Buffer.from(state)]);
  }

  /**
   * Is this person still allowed to edit this notebook? Active account, company allowed
   * in (ACTIVE/TRIAL, or IFlow staff), notebook still in that company.
   */
  async accessStillValid(userId: string, orgId: string, notebookId: string): Promise<boolean> {
    const r = await this.pool.query(
      `SELECT 1
         FROM "User" u
         JOIN "Organization" o ON o."id" = u."organizationId"
         JOIN "Notebook" n ON n."organizationId" = o."id"
        WHERE u."id" = $1 AND o."id" = $2 AND n."id" = $3
          AND u."isActive" = true
          AND (o."status" IN ('ACTIVE', 'TRIAL') OR u."isPlatformAdmin" = true)`,
      [userId, orgId, notebookId],
    );
    return (r.rowCount ?? 0) > 0;
  }

  /** Is this person still allowed in (active account, company allowed in or IFlow staff)? Used for chat inbox connections. */
  async userStillValid(userId: string, orgId: string): Promise<boolean> {
    const r = await this.pool.query(
      `SELECT 1
         FROM "User" u
         JOIN "Organization" o ON o."id" = u."organizationId"
        WHERE u."id" = $1 AND o."id" = $2
          AND u."isActive" = true
          AND (o."status" IN ('ACTIVE', 'TRIAL') OR u."isPlatformAdmin" = true)`,
      [userId, orgId],
    );
    return (r.rowCount ?? 0) > 0;
  }

  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }

  close() {
    return this.pool.end();
  }
}
