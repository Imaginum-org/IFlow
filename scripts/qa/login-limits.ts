/**
 * QA live check for sign-in limits (QA-08 / BE-08 / QA-22) against a RUNNING dev server
 * on a DISPOSABLE, SEEDED database. The dev server must use in-memory limits (no Upstash).
 *
 *   - successful sign-ins never count against an account
 *   - 10 failures from one network block THAT network for the account, not other networks
 *   - rotating the left-most X-Forwarded-For entry does not give a fresh bucket
 *
 *   QA_BASE_URL=http://localhost:3100  QA_PASSWORD=<seed temp password>
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db>  npx tsx scripts/qa/login-limits.ts
 * Uses random documentation-range IPs (203.0.113.x / 198.51.100.x) so reruns start clean.
 * Restart the dev server to clear its in-memory counters if needed.
 */
const DB = process.env.DATABASE_URL ?? "";
const host = (() => { try { return new URL(DB).hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) { console.error(`Refusing: DATABASE_URL host "${host}" is not local.`); process.exit(2); }
const BASE = process.env.QA_BASE_URL ?? "http://localhost:3100";
const PASSWORD = process.env.QA_PASSWORD;
if (!PASSWORD) { console.error("Set QA_PASSWORD."); process.exit(2); }

let fail = 0;
const check = (name: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const rnd = () => 1 + Math.floor(Math.random() * 250);

type Outcome = "ok" | "bad" | "rate_limited" | string;
async function attempt(identifier: string, password: string, hdrs: Record<string, string>): Promise<Outcome> {
  const jar = new Map<string, string>();
  const keep = (r: Response) => { for (const c of r.headers.getSetCookie()) { const [kv] = c.split(";"); const i = kv.indexOf("="); jar.set(kv.slice(0, i), kv.slice(i + 1)); } };
  const ck = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const r1 = await fetch(BASE + "/api/auth/csrf", { headers: hdrs }); keep(r1);
  const { csrfToken } = (await r1.json()) as { csrfToken: string };
  const r2 = await fetch(BASE + "/api/auth/callback/credentials", {
    method: "POST", redirect: "manual",
    headers: { ...hdrs, "content-type": "application/x-www-form-urlencoded", cookie: ck() },
    body: new URLSearchParams({ csrfToken, identifier, password }),
  });
  keep(r2);
  if ([...jar.keys()].some((k) => k.includes("session-token"))) return "ok";
  const loc = r2.headers.get("location") ?? "";
  const code = new URL(loc, BASE).searchParams.get("code");
  return code === "rate_limited" ? "rate_limited" : !code || code === "credentials" ? "bad" : code;
}

async function main() {
  const user = "kamal";
  const a = `203.0.113.${rnd()}`, b = `198.51.100.${rnd()}`, c = `203.0.113.${rnd()}`;

  // 1. successes don't count
  const succ: Outcome[] = [];
  for (let i = 0; i < 12; i++) succ.push(await attempt("aditya", PASSWORD!, { "x-real-ip": c }));
  check("12 successful sign-ins in a row all succeed", succ.every((x) => x === "ok"), succ.join(","));

  // 2. 10 failures from network A
  const fails: Outcome[] = [];
  for (let i = 0; i < 10; i++) fails.push(await attempt(user, "wrong-password-qa", { "x-real-ip": a }));
  check("failures 1-10 are plain failures", fails.every((x) => x === "bad"), fails.join(","));
  const afterA = await attempt(user, PASSWORD!, { "x-real-ip": a });
  check("network A: correct password now refused as rate_limited", afterA === "rate_limited", afterA);
  const fromB = await attempt(user, PASSWORD!, { "x-real-ip": b });
  check("network B: the account is NOT locked out (correct password works)", fromB === "ok", fromB);

  // 3. left-most X-Forwarded-For is ignored
  const proxyHop = `198.51.100.${rnd()}`;
  const xff: Outcome[] = [];
  for (let i = 0; i < 10; i++) xff.push(await attempt("sarthak", "wrong-password-qa", { "x-forwarded-for": `10.${i}.${rnd()}.${rnd()}, ${proxyHop}` }));
  const spoof = await attempt("sarthak", PASSWORD!, { "x-forwarded-for": `10.99.${rnd()}.${rnd()}, ${proxyHop}` });
  check("rotating the left-most X-Forwarded-For entry doesn't reset the bucket", spoof === "rate_limited", `${xff.join(",")} → ${spoof}`);
  const other = await attempt("sarthak", PASSWORD!, { "x-forwarded-for": `10.99.1.1, 198.51.100.${(Number(proxyHop.split(".")[3]) % 250) + 1}` });
  check("a different right-most hop is a different network", other === "ok", other);

  // 4. A concurrent burst (QA-22 race): parallel wrong guesses from one network must not get
  // more password checks than the sequential cap of 10, and the account is then limited there.
  const d = `203.0.113.${rnd()}`;
  const burst = await Promise.all(Array.from({ length: 30 }, () => attempt("anurag", "wrong-password-qa", { "x-real-ip": d })));
  const tried = burst.filter((x) => x === "bad").length;
  const limited = burst.filter((x) => x === "rate_limited").length;
  check("30 parallel wrong guesses: at most 10 checked against the password", tried <= 10, `checked=${tried} rate_limited=${limited} other=${30 - tried - limited}`);
  const afterBurst = await attempt("anurag", PASSWORD!, { "x-real-ip": d });
  check("after the burst the account is limited from that network", afterBurst === "rate_limited", afterBurst);
  const elsewhere = await attempt("anurag", PASSWORD!, { "x-real-ip": `198.51.100.${rnd()}` });
  check("after the burst another network still signs in", elsewhere === "ok", elsewhere);
}

main().catch((e) => { console.error(e); fail++; }).finally(() => process.exit(fail ? 1 : 0));
