import { test } from "node:test";
import assert from "node:assert/strict";
import { clientIp } from "./rate-limit";

const h = (o: Record<string, string>) => new Headers(o);
const offVercel = {};
const onVercel = { VERCEL: "1" };

test("never trusts the left-most X-Forwarded-For entry (QA-08)", () => {
  assert.equal(clientIp(h({ "x-forwarded-for": "6.6.6.6, 10.0.0.1, 203.0.113.9" }), offVercel), "203.0.113.9");
  // Rotating the spoofed left part doesn't change the bucket.
  assert.equal(clientIp(h({ "x-forwarded-for": "7.7.7.7, 203.0.113.9" }), offVercel), "203.0.113.9");
});

test("prefers x-real-ip over X-Forwarded-For", () => {
  assert.equal(clientIp(h({ "x-real-ip": "198.51.100.4", "x-forwarded-for": "1.1.1.1, 2.2.2.2" }), offVercel), "198.51.100.4");
});

test("on Vercel, x-vercel-forwarded-for wins", () => {
  const headers = h({ "x-vercel-forwarded-for": "192.0.2.7", "x-real-ip": "198.51.100.4", "x-forwarded-for": "1.1.1.1" });
  assert.equal(clientIp(headers, onVercel), "192.0.2.7");
});

test("off Vercel, a client-sent x-vercel-forwarded-for is ignored", () => {
  const headers = h({ "x-vercel-forwarded-for": "6.6.6.6", "x-forwarded-for": "6.6.6.6, 203.0.113.9" });
  assert.equal(clientIp(headers, offVercel), "203.0.113.9");
});

test("junk values are ignored, not used as keys", () => {
  assert.equal(clientIp(h({ "x-real-ip": "evil:key*with junk" }), offVercel), "unknown");
  assert.equal(clientIp(h({ "x-real-ip": "x".repeat(100) }), offVercel), "unknown");
  assert.equal(clientIp(h({ "x-forwarded-for": "1.2.3.4, not-an-ip" }), offVercel), "unknown");
  assert.equal(clientIp(h({ "x-real-ip": ":::" }), offVercel), "unknown");
});

test("IPv6 is accepted and normalised to lower case", () => {
  assert.equal(clientIp(h({ "x-real-ip": "2001:DB8::1" }), offVercel), "2001:db8::1");
});

test("no headers gives one shared 'unknown' bucket", () => {
  assert.equal(clientIp(h({}), offVercel), "unknown");
});
