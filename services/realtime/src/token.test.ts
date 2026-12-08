import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { parseDocumentName, TokenError, verifyRealtimeToken } from "./token.js";

const SECRET = "x".repeat(40);
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function sign(claims: object, secret = SECRET, alg = "HS256") {
  const h = b64({ alg, typ: "JWT" });
  const p = b64(claims);
  return `${h}.${p}.${crypto.createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url")}`;
}
const now = Math.floor(Date.now() / 1000);
const good = { sub: "u1", org: "org_a", doc: "notebook:clxyz1234567890", name: "A", exp: now + 60 };

test("accepts a valid ticket", () => {
  assert.deepEqual(verifyRealtimeToken(sign(good), SECRET), good);
});

test("rejects tampering, wrong secret, expiry and other algorithms", () => {
  const t = sign(good);
  const [h, , s] = t.split(".");
  assert.throws(() => verifyRealtimeToken(`${h}.${b64({ ...good, org: "org_b" })}.${s}`, SECRET), TokenError);
  assert.throws(() => verifyRealtimeToken(sign(good, "y".repeat(40)), SECRET), TokenError);
  assert.throws(() => verifyRealtimeToken(sign({ ...good, exp: now - 1 }), SECRET), TokenError);
  assert.throws(() => verifyRealtimeToken(sign(good, SECRET, "none"), SECRET), TokenError);
  assert.throws(() => verifyRealtimeToken("garbage", SECRET), TokenError);
});

test("only notebook documents with sane ids are accepted", () => {
  assert.deepEqual(parseDocumentName("notebook:clxyz1234567890"), { kind: "notebook", id: "clxyz1234567890" });
  assert.equal(parseDocumentName("notebook:../../etc"), null);
  assert.equal(parseDocumentName("board:clxyz1234567890"), null);
});
