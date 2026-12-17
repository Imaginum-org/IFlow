import test from "node:test";
import assert from "node:assert/strict";
import { attachmentProblem, formatBytes, isOwnAttachment, resourceTypeFor } from "./attachments";

test("only known file types, up to 10 MB", () => {
  assert.equal(attachmentProblem({ name: "spec.pdf", size: 2048 }), null);
  assert.match(attachmentProblem({ name: "page.html", size: 10 })!, /can't be attached/);
  assert.match(attachmentProblem({ name: "logo.svg", size: 10 })!, /can't be attached/);
  assert.match(attachmentProblem({ name: "big.zip", size: 11 * 1024 * 1024 })!, /over 10 MB/);
  assert.match(attachmentProblem({ name: "noext", size: 10 })!, /can't be attached/);
});

test("pictures upload as images, the rest as raw files", () => {
  assert.equal(resourceTypeFor("Shot.PNG"), "image");
  assert.equal(resourceTypeFor("notes.docx"), "raw");
});

test("an upload counts only from our account and the company's folder", () => {
  const ok = { url: "https://res.cloudinary.com/acme/raw/upload/v1/iflow/org1/files/spec_x.pdf", publicId: "iflow/org1/files/spec_x.pdf", resourceType: "raw" };
  assert.equal(isOwnAttachment(ok, "acme", "org1"), true);
  assert.equal(isOwnAttachment(ok, "acme", "org2"), false, "another company's folder");
  assert.equal(isOwnAttachment({ ...ok, url: ok.url.replace("res.cloudinary.com", "evil.example") }, "acme", "org1"), false);
  assert.equal(isOwnAttachment({ ...ok, url: ok.url.replace("/acme/", "/other/") }, "acme", "org1"), false);
  assert.equal(isOwnAttachment({ ...ok, resourceType: "video" }, "acme", "org1"), false);
  assert.equal(isOwnAttachment({ ...ok, url: "http://res.cloudinary.com/acme/raw/upload/v1/iflow/org1/files/spec_x.pdf" }, "acme", "org1"), false);
});

test("sizes read naturally", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(3 * 1024 * 1024), "3.0 MB");
});
