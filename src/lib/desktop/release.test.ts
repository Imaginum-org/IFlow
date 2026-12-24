import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWindowsRelease } from "./release";

const URL_OK = "https://github.com/Imaginum-org/IFlow/releases/download/windows-v1.0.0/IFlow_1.0.0_x64-setup.exe";
const release = (over: object = {}, file: object = {}) => ({
  version: "1.0.0",
  notes: "",
  pub_date: "2026-12-24T10:00:00Z",
  platforms: { "windows-x86_64": { url: URL_OK, signature: "sig", ...file } },
  ...over,
});

test("reads a release", () => {
  assert.deepEqual(parseWindowsRelease(release()), { version: "1.0.0", url: URL_OK, signature: "sig", date: "2026-12-24T10:00:00Z" });
  assert.equal(parseWindowsRelease(release({ pub_date: "soon" }))?.date, null);
});

test("refuses anything that isn't our own signed installer", () => {
  for (const bad of [
    null,
    "text",
    {},
    release({ version: "1.0" }),
    release({ platforms: {} }),
    release({}, { signature: "" }),
    release({}, { url: "https://example.com/IFlow_1.0.0_x64-setup.exe" }),
    release({}, { url: URL_OK.replace("Imaginum-org", "someone-else") }),
    release({}, { url: URL_OK.replace("windows-v1.0.0", "windows-v0.9.0") }),
    release({}, { url: URL_OK.replace(".exe", ".zip") }),
  ])
    assert.equal(parseWindowsRelease(bad), null, JSON.stringify(bad));
});
