import { test } from "node:test";
import assert from "node:assert/strict";
import pkg from "../../package.json";
import { RELEASES } from "./releases";
import { APP_VERSION } from "./version";

const parts = (v: string) => v.split(".").map(Number);
const newer = (a: string, b: string) => {
  const [x, y] = [parts(a), parts(b)];
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
};

test("package.json, version.ts and the newest release say the same version", () => {
  assert.equal(pkg.version, APP_VERSION);
  assert.equal(RELEASES[0].version, APP_VERSION);
});

test("releases go from newest to oldest, each with a date and something to say", () => {
  RELEASES.forEach((r, i) => {
    assert.match(r.version, /^\d+\.\d+\.\d+$/);
    assert.ok(!Number.isNaN(Date.parse(r.date)) && /^\d{4}-\d{2}-\d{2}$/.test(r.date), r.version);
    assert.ok(r.title && r.changes.length > 0, r.version);
    const older = RELEASES[i + 1];
    if (older) {
      assert.ok(newer(r.version, older.version), `${r.version} comes after ${older.version}`);
      assert.ok(r.date >= older.date, `${r.version} is not older than ${older.version}`);
    }
  });
});
