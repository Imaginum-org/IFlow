import { test } from "node:test";
import assert from "node:assert/strict";
import { AppUrlNotConfiguredError, resolveAppUrl } from "./app-url";

const evilHost = () => ({ host: "evil.example", proto: "https" });

test("APP_URL wins and loses its trailing slash", () => {
  assert.equal(resolveAppUrl({ APP_URL: "https://app.iflow.test/", NODE_ENV: "production" }, evilHost), "https://app.iflow.test");
});

test("production never uses the Host header (QA-09)", () => {
  let asked = false;
  assert.throws(
    () => resolveAppUrl({ NODE_ENV: "production" }, () => ((asked = true), { host: "evil.example", proto: "https" })),
    AppUrlNotConfiguredError,
  );
  assert.equal(asked, false);
});

test("production falls back to Vercel's own production domain", () => {
  assert.equal(resolveAppUrl({ NODE_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "iflow.vercel.app" }, evilHost), "https://iflow.vercel.app");
});

test("a malformed APP_URL is not used", () => {
  assert.throws(() => resolveAppUrl({ NODE_ENV: "production", APP_URL: "javascript:alert(1)" }, evilHost), AppUrlNotConfiguredError);
  assert.throws(() => resolveAppUrl({ NODE_ENV: "production", APP_URL: "not a url" }, evilHost), AppUrlNotConfiguredError);
});

test("development falls back to the request host, then localhost", () => {
  assert.equal(resolveAppUrl({ NODE_ENV: "development" }, () => ({ host: "localhost:3000", proto: null })), "http://localhost:3000");
  assert.equal(resolveAppUrl({ NODE_ENV: "development" }, () => ({ host: "dev.box:3000", proto: "https" })), "https://dev.box:3000");
  assert.equal(resolveAppUrl({ NODE_ENV: "development" }, () => null), "http://localhost:3000");
  // A header with junk in it isn't echoed into links even in development.
  assert.equal(resolveAppUrl({ NODE_ENV: "development" }, () => ({ host: "a.test/@evil", proto: null })), "http://localhost:3000");
});
