import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, createVerify, generateKeyPairSync } from "node:crypto";
import { appJwt, githubAppConfig, manageUrl, readInstallState, signInstallState, verifyWebhookSignature } from "./client";

test("config needs all six values", () => {
  const env = {
    GITHUB_APP_ID: "123",
    GITHUB_APP_SLUG: "iflow-app",
    GITHUB_APP_PRIVATE_KEY: "-----BEGIN KEY-----\\nabc\\n-----END KEY-----",
    GITHUB_APP_WEBHOOK_SECRET: "s",
    GITHUB_APP_CLIENT_ID: "Iv1.x",
    GITHUB_APP_CLIENT_SECRET: "y",
  } as unknown as NodeJS.ProcessEnv;
  const cfg = githubAppConfig(env);
  assert.ok(cfg);
  assert.equal(cfg.privateKey, "-----BEGIN KEY-----\nabc\n-----END KEY-----");
  assert.equal(githubAppConfig({ ...env, GITHUB_APP_CLIENT_SECRET: "" }), null);
  assert.equal(githubAppConfig({ ...env, GITHUB_APP_SLUG: "bad slug/../x" }), null);
});

test("webhook signatures: right body and secret only", () => {
  const body = '{"action":"opened"}';
  const sig = `sha256=${createHmac("sha256", "secret").update(body).digest("hex")}`;
  assert.equal(verifyWebhookSignature("secret", body, sig), true);
  assert.equal(verifyWebhookSignature("other", body, sig), false);
  assert.equal(verifyWebhookSignature("secret", body + " ", sig), false);
  assert.equal(verifyWebhookSignature("secret", body, null), false);
  assert.equal(verifyWebhookSignature("secret", body, "sha1=abc"), false);
});

test("install state: signed, tied to company and admin, expires", () => {
  const now = Date.now();
  const s = signInstallState("k", "org_1", "user_1", now);
  assert.deepEqual(readInstallState("k", s, now + 1000), { orgId: "org_1", userId: "user_1" });
  assert.equal(readInstallState("other-key", s, now), null);
  assert.equal(readInstallState("k", s, now + 31 * 60_000), null);
  const [body, sig] = s.split(".");
  const forged = Buffer.from(JSON.stringify({ o: "org_2", u: "user_1", e: now + 60_000, n: "x" })).toString("base64url");
  assert.equal(readInstallState("k", `${forged}.${sig}`, now), null);
  assert.equal(readInstallState("k", `${body}`, now), null);
  assert.equal(readInstallState("k", null, now), null);
});

test("app JWT is RS256 and verifiable with the app's public key", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwt = appJwt({ appId: "42", privateKey: privateKey.export({ type: "pkcs1", format: "pem" }).toString() }, 1_000_000);
  const [h, p, s] = jwt.split(".");
  const v = createVerify("RSA-SHA256");
  v.update(`${h}.${p}`);
  assert.ok(v.verify(publicKey, Buffer.from(s!, "base64url")));
  const payload = JSON.parse(Buffer.from(p!, "base64url").toString());
  assert.deepEqual(payload, { iat: 1_000_000 - 60, exp: 1_000_000 + 540, iss: "42" });
});

test("manage links", () => {
  assert.equal(manageUrl("Organization", "acme", "9"), "https://github.com/organizations/acme/settings/installations/9");
  assert.equal(manageUrl("User", "kamal", "9"), "https://github.com/settings/installations/9");
});
