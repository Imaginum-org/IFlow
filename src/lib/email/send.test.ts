import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { reportUnsent, sendEmail } from "./send";
import { inviteMessage, resetPasswordMessage, verifyEmailMessage } from "./templates";

const ADDRESS = "jane.doe@example.com";
const TOKEN = "tok_9f8e7d6c5b4a";
const messages = [
  resetPasswordMessage({ to: ADDRESS, name: "Jane Doe", url: `https://app.test/reset-password?token=${TOKEN}` }),
  verifyEmailMessage({ to: ADDRESS, name: "Jane Doe", url: `https://app.test/verify-email?token=${TOKEN}`, welcomeOrg: "Acme" }),
  inviteMessage({ to: ADDRESS, inviterName: "Sam", orgName: "Acme", url: `https://app.test/invite/${TOKEN}` }),
];

/** Everything written to the console while `fn` runs. */
async function captureConsole(fn: () => unknown): Promise<string> {
  const lines: string[] = [];
  const mocks = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
    mock.method(console, m, (...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    }),
  );
  try {
    await fn();
  } finally {
    for (const m of mocks) m.mock.restore();
  }
  return lines.join("\n");
}

/** Runs `fn` with these environment variables (undefined = unset), then restores them. */
async function withEnv(vars: Record<string, string | undefined>, fn: () => unknown) {
  const env = process.env as Record<string, string | undefined>;
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, env[k]]));
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  try {
    await fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete env[k];
      else env[k] = v;
    }
  }
}

function assertNoPersonalData(out: string) {
  assert.ok(!out.includes(ADDRESS), "address logged");
  assert.ok(!out.includes(TOKEN), "token logged");
  assert.ok(!out.includes("https://"), "link logged");
  assert.ok(!out.includes("Jane"), "name logged");
}

test("production without RESEND_API_KEY logs only the kind: no address, link or name", async () => {
  for (const msg of messages) {
    let result: unknown;
    const out = await captureConsole(() =>
      withEnv({ NODE_ENV: "production", RESEND_API_KEY: undefined }, async () => {
        result = await sendEmail(msg);
      }),
    );
    assert.deepEqual(result, { delivered: false, error: "not_configured" });
    assertNoPersonalData(out);
    const entry = JSON.parse(out);
    assert.equal(entry.level, "warn");
    assert.equal(entry.event, "email.not_configured");
    assert.equal(entry.kind, msg.kind);
  }
});

test("outside production the whole message is still printed (local sign-up and reset)", async () => {
  const out = await captureConsole(() => reportUnsent(messages[0], false));
  assert.ok(out.includes(ADDRESS));
  assert.ok(out.includes(`https://app.test/reset-password?token=${TOKEN}`));
});

test("a rejected send logs status, kind and Resend's error type, not its message", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () =>
    new Response(JSON.stringify({ name: "validation_error", message: `Invalid \`to\` field: ${ADDRESS}` }), { status: 422 }),
  );
  try {
    let result: unknown;
    const out = await captureConsole(() =>
      withEnv({ RESEND_API_KEY: "re_test_not_real" }, async () => {
        result = await sendEmail(messages[0]);
      }),
    );
    assert.deepEqual(result, { delivered: false, error: "resend_422" });
    assertNoPersonalData(out);
    assert.ok(!out.includes("re_test_not_real"));
    const entry = JSON.parse(out);
    assert.equal(entry.event, "email.rejected");
    assert.equal(entry.status, 422);
    assert.equal(entry.kind, "reset_password");
    assert.equal(entry.reason, "validation_error");
  } finally {
    fetchMock.mock.restore();
  }
});
