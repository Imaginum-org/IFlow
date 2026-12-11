import { test } from "node:test";
import assert from "node:assert/strict";
import { describeDbTarget } from "./target";

test("host, port and database, never credentials or params", () => {
  const out = describeDbTarget("postgresql://iflow:s3cr3t-pa55@db.example.com:6543/iflow_prod?sslmode=require&password=x");
  assert.equal(out, "db.example.com:6543/iflow_prod");
  assert.ok(!out.includes("s3cr3t") && !out.includes("iflow:") && !out.includes("sslmode"));
});

test("local scratch database", () => {
  assert.equal(describeDbTarget("postgresql://postgres:pw@127.0.0.1:55432/iflow_scratch"), "127.0.0.1:55432/iflow_scratch");
});

test("missing or junk values don't throw and don't echo input", () => {
  assert.equal(describeDbTarget(undefined), "<DATABASE_URL not set>");
  assert.equal(describeDbTarget("  "), "<DATABASE_URL not set>");
  assert.equal(describeDbTarget("user:secret@nohost"), "<DATABASE_URL unparseable>");
  assert.equal(describeDbTarget("mysql://u:secret@h/db"), "<DATABASE_URL unparseable>");
  assert.equal(describeDbTarget("postgresql:///secret-socket-path"), "<DATABASE_URL unparseable>");
  assert.equal(describeDbTarget("postgresql://u:p@h:5432"), "h:5432/<no database name>");
});
