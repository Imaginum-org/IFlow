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
      // Managed Postgres (Neon/Supabase/RDS) needs TLS; sslmode in the URL still wins.
      ssl: /sslmode=disable/.test(connectionString) ? undefined : { rejectUnauthorized: false },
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

  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }

  close() {
    return this.pool.end();
  }
}
