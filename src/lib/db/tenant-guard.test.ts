import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * basePrisma is the UNSCOPED database client: it can read every company's
 * data. Only code that runs before an organization is known (sign-in, sign-up,
 * invites, password reset, the website contact form) or that is meant to see
 * all organizations (the IFlow staff console, scripts) may use it. Everything else must use
 * `prisma` from "@/lib/prisma", which is scoped to the signed-in company.
 */
const ALLOWED = [
  /^src\/lib\/db\//,
  /^src\/lib\/prisma\.ts$/,
  /^src\/lib\/auth\.ts$/,
  /^src\/server\/auth\//,
  /^src\/server\/platform\//,
  /^src\/server\/public\//,
  /^src\/app\/api\/health\//,
  // GitHub: which company an installation belongs to, before a company is known (signed webhook;
  // setup refuses an installation another company already connected). Work then runs in withOrg.
  /^src\/app\/api\/github\/(webhook|setup)\/route\.ts$/,
  // Daily platform jobs across all companies (CRON_SECRET): deleting workspaces past their grace.
  /^src\/app\/api\/cron\//,
  /^scripts\//,
  /^prisma\/seed\.ts$/,
];

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "dist", "build", "coverage"]);

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name) || e.name.startsWith(".next")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mts|cts|js|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

const files = ["src", "scripts", "prisma", "services"]
  .map((d) => path.join(ROOT, d))
  .filter((d) => fs.existsSync(d))
  .flatMap((d) => walk(d))
  .map((abs) => ({ abs, rel: path.relative(ROOT, abs).replace(/\\/g, "/") }))
  .filter((f) => !f.rel.endsWith(".test.ts"));

test("only auth, platform and script code imports the unscoped basePrisma client", () => {
  const offenders = files
    .filter(({ rel }) => !ALLOWED.some((re) => re.test(rel)))
    .filter(({ abs }) => /from\s+["'](@\/lib\/db\/base|(\.\.?\/)+(lib\/)?db\/base)["']/.test(fs.readFileSync(abs, "utf8")))
    .map((f) => f.rel);
  assert.deepEqual(offenders, [], `use "@/lib/prisma" instead of basePrisma in: ${offenders.join(", ")}`);
});

test("nothing creates its own PrismaClient outside the db layer and scripts", () => {
  const offenders = files
    .filter(({ rel }) => !/^src\/lib\/db\//.test(rel) && !/^scripts\//.test(rel) && !/^prisma\//.test(rel) && !/^services\//.test(rel))
    .filter(({ abs }) => /new\s+PrismaClient\s*\(/.test(fs.readFileSync(abs, "utf8")))
    .map((f) => f.rel);
  assert.deepEqual(offenders, [], `a second PrismaClient bypasses tenant scoping: ${offenders.join(", ")}`);
});
