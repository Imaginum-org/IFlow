import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { APP_SECTIONS, authConfig, isPublicPath } from "./auth.config";

const folders = (dir: string) =>
  readdirSync(join(process.cwd(), dir), { withFileTypes: true })
    .filter((d) => d.isDirectory() && !/^[(_@[]/.test(d.name))
    .map((d) => d.name);

/** What a signed-out visitor gets: true (let through) or the middleware's response. */
const visit = async (path: string) => {
  const authorized = authConfig.callbacks!.authorized as unknown as (p: object) => Promise<true | Response>;
  return authorized({ auth: null, request: { nextUrl: new URL(path, "https://iflow.test") } });
};

test("every page folder is either public or in the list that needs an account", async () => {
  for (const f of folders("src/app/(app)")) assert.ok(APP_SECTIONS.has(f), `add "${f}" to APP_SECTIONS`);
  assert.ok(APP_SECTIONS.has("platform"));
  for (const f of [...folders("src/app/(marketing)"), ...folders("src/app/(auth)")]) {
    if (f === "lost") continue; // the "page not found" page itself
    const open = isPublicPath(`/${f}`) || isPublicPath(`/${f}/x`) || (await visit(`/${f}`)) === true;
    assert.ok(open || APP_SECTIONS.has(f), `/${f} would say "page not found" to visitors`);
  }
});

test("a signed-out visitor signs in for the app and gets a 404 page for made-up addresses", async () => {
  for (const path of ["/overview", "/board/abc?tab=list", "/platform/orgs", "/change-password"]) {
    const res = (await visit(path)) as Response;
    const to = new URL(res.headers.get("location")!);
    assert.equal(to.pathname, "/login");
    assert.equal(to.searchParams.get("callbackUrl"), path);
  }
  for (const path of ["/pricng", "/asdf/qwer", "/pricing/old", "/Overview"]) {
    const res = (await visit(path)) as Response;
    assert.equal(new URL(res.headers.get("x-middleware-rewrite")!).pathname, "/lost", path);
  }
});

test("the API stays closed to signed-out visitors, also at addresses that don't exist", async () => {
  for (const path of ["/api/issues", "/api/nope"]) assert.equal(((await visit(path)) as Response).status, 401);
  assert.equal(await visit("/api/health"), true);
});
