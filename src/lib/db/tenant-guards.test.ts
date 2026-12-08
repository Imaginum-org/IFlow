import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tenantGuardSql } from "../../../scripts/db/tenant-guards";

/**
 * The database triggers that block cross-organization references must match
 * the current schema. When this fails, a relation between company tables was
 * added or changed: generate a new migration with
 *
 *   pnpm tsx scripts/db/tenant-guards.ts > prisma/migrations/<timestamp>_tenant_guards/migration.sql
 */

const MIGRATIONS = path.join(process.cwd(), "prisma", "migrations");
const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** Table -> the CREATE TRIGGER tenant_guard statement in effect after running the SQL in order. */
function triggersIn(sql: string, into = new Map<string, string>()): Map<string, string> {
  const re = /DROP TRIGGER IF EXISTS tenant_guard ON "([^"]+)";|CREATE TRIGGER tenant_guard\b[\s\S]*?ON "([^"]+)"[\s\S]*?;/g;
  for (const m of sql.matchAll(re)) {
    if (m[1]) into.delete(m[1]);
    else into.set(m[2]!, norm(m[0]));
  }
  return into;
}

function migratedTriggers(): Map<string, string> {
  const dirs = fs
    .readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  const state = new Map<string, string>();
  for (const d of dirs) {
    const file = path.join(MIGRATIONS, d, "migration.sql");
    if (fs.existsSync(file)) triggersIn(fs.readFileSync(file, "utf8"), state);
  }
  return state;
}

test("every company table has an up-to-date tenant_guard trigger in the migrations", () => {
  const expected = triggersIn(tenantGuardSql());
  const actual = migratedTriggers();
  assert.ok(expected.size > 20, "the generator should cover the company tables");

  const missing = [...expected.keys()].filter((t) => !actual.has(t));
  assert.deepEqual(missing, [], `no tenant_guard trigger for: ${missing.join(", ")}`);

  const stale = [...expected].filter(([t, sql]) => actual.get(t) !== sql).map(([t]) => t);
  assert.deepEqual(stale, [], `tenant_guard trigger is out of date for: ${stale.join(", ")}`);

  const extra = [...actual.keys()].filter((t) => !expected.has(t));
  assert.deepEqual(extra, [], `tenant_guard trigger on a table the schema no longer links: ${extra.join(", ")}`);
});

test("the guard functions are defined by the migrations", () => {
  const all = fs
    .readdirSync(MIGRATIONS)
    .map((d) => path.join(MIGRATIONS, d, "migration.sql"))
    .filter((f) => fs.existsSync(f))
    .map((f) => fs.readFileSync(f, "utf8"))
    .join("\n");
  assert.match(all, /CREATE OR REPLACE FUNCTION iflow_tenant_fk_guard\(\)/);
  assert.match(all, /CREATE OR REPLACE FUNCTION iflow_tenant_pair_guard\(\)/);
});
