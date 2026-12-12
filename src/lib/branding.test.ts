import { test } from "node:test";
import assert from "node:assert/strict";
import { companyInitials, companyNameProblem, detectLogoType, logoPath, logoProblem, MAX_LOGO_BYTES, normalizeBrandColor } from "./branding";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const webp = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBPVP8 ")]);
const svg = new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'));

test("a logo's type comes from its bytes, and SVG is refused", () => {
  assert.equal(detectLogoType(png), "image/png");
  assert.equal(detectLogoType(jpeg), "image/jpeg");
  assert.equal(detectLogoType(webp), "image/webp");
  assert.equal(detectLogoType(svg), null);
  assert.equal(detectLogoType(new Uint8Array([0x47, 0x49, 0x46, 0x38])), null, "GIF isn't accepted");
});

test("logo size and content are checked", () => {
  assert.equal(logoProblem(png), null);
  assert.equal(logoProblem(new Uint8Array()), "That file is empty");
  assert.equal(logoProblem(svg), "Use a PNG, JPEG or WebP image");
  const big = new Uint8Array(MAX_LOGO_BYTES + 1);
  big.set(png);
  assert.equal(logoProblem(big), "Logos must be 512 KB or smaller");
});

test("logo URLs carry the version so they can be cached", () => {
  assert.equal(logoPath("org1", null), null);
  assert.equal(logoPath("org1", "ab12"), "/api/public/logo/org1?v=ab12");
});

test("colours, names and initials", () => {
  assert.equal(normalizeBrandColor("#0f766e"), "#0F766E");
  assert.equal(normalizeBrandColor("0f766e"), "#0F766E");
  assert.equal(normalizeBrandColor("red"), null);
  assert.equal(normalizeBrandColor("#12345"), null);
  assert.equal(companyNameProblem("T"), "Company names need at least 2 characters");
  assert.equal(companyNameProblem("TCS"), null);
  assert.equal(companyInitials("Tata Consultancy Services"), "TC");
  assert.equal(companyInitials("imaginum"), "IM");
  assert.equal(companyInitials("  "), "?");
});
