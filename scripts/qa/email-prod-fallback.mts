// QA (no app, no DB): in production with no RESEND_API_KEY, sendEmail logs only {event:"email.not_configured",kind},
// never the address, name, link or token, for every real template; outside production the link is still printed.
//   npx tsx scripts/qa/email-prod-fallback.mts
import { reportUnsent, sendEmail } from "../../src/lib/email/send.ts";
import { inviteMessage, resetPasswordMessage, salesLeadMessage, verifyEmailMessage } from "../../src/lib/email/templates.ts";

const TO = "qa-canary.person@example.test", NAME = "Canary Person", TOKEN = "tok_QACANARY1234567890abcdef";
const URL_ = `https://app.example.test/reset-password?token=${TOKEN}`;
const msgs = [
  resetPasswordMessage({ to: TO, name: NAME, url: URL_ }),
  verifyEmailMessage({ to: TO, name: NAME, url: `https://app.example.test/verify-email?token=${TOKEN}`, welcomeOrg: "Canary Org" }),
  inviteMessage({ to: TO, inviterName: NAME, orgName: "Canary Org", url: `https://app.example.test/invite/${TOKEN}` }),
  salesLeadMessage({ to: "sales@example.test", name: NAME, email: TO, company: "Canary Org", message: "hello" }),
];
const captured: string[] = [];
const orig = { log: console.log, info: console.info, warn: console.warn, error: console.error };
for (const k of ["log", "info", "warn", "error"] as const) (console as any)[k] = (...a: unknown[]) => captured.push(a.map(String).join(" "));
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = "") => { ok ? pass++ : fail++; orig.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const leaks = (s: string) => [TO, "example.test", NAME, TOKEN, "https://", "reset-password", "verify-email", "token=", "Canary Org"].filter((x) => s.includes(x));

for (const m of msgs) {
  captured.length = 0;
  reportUnsent(m, true);
  const out = captured.join("\n");
  const lines = captured.map((l) => { try { return JSON.parse(l); } catch { return null; } });
  check(`prod reportUnsent(${m.kind}): one JSON line email.not_configured with kind`, lines.length === 1 && lines[0]?.event === "email.not_configured" && lines[0]?.kind === m.kind && lines[0]?.level === "warn", out.slice(0, 160));
  check(`prod reportUnsent(${m.kind}): no address, name, link or token`, leaks(out).length === 0, JSON.stringify(leaks(out)));
}
// dev path still prints the link (local sign-up / reset keep working)
captured.length = 0;
reportUnsent(msgs[0], false);
check("dev reportUnsent: prints the reset link", captured.join("\n").includes(URL_));
// sendEmail end-to-end without a key, NODE_ENV=production
const env = process.env as Record<string, string | undefined>;
const savedKey = env.RESEND_API_KEY, savedEnv = env.NODE_ENV;
delete env.RESEND_API_KEY; env.NODE_ENV = "production";
captured.length = 0;
const r = await sendEmail(msgs[0]);
check("sendEmail in production without a key: not_configured, only the kind logged", r.delivered === false && r.error === "not_configured" && leaks(captured.join("\n")).length === 0 && captured.length === 1, captured.join(" | ").slice(0, 160));
if (savedKey !== undefined) env.RESEND_API_KEY = savedKey; env.NODE_ENV = savedEnv;
orig.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
