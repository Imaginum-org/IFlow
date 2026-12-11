import { test } from "node:test";
import assert from "node:assert/strict";
import { formatLog, logId, redact, scrubString, stackFrames } from "./log";

test("secret-looking keys are redacted at any depth", () => {
  const out = redact({
    userId: "u1",
    password: "hunter2",
    passwordHash: "$2a$12$abc",
    newPasswd: "x",
    token: "t",
    accessToken: "a",
    REALTIME_SECRET: "s",
    Authorization: "Bearer abc",
    cookie: "sid=1",
    apiKey: "k",
    api_key: "k",
    nested: { inner: { refresh_token: "r", boardId: "b1" } },
    list: [{ secret: "s", id: "i" }],
  });
  assert.deepEqual(out, {
    userId: "u1",
    password: "[redacted]",
    passwordHash: "[redacted]",
    newPasswd: "[redacted]",
    token: "[redacted]",
    accessToken: "[redacted]",
    REALTIME_SECRET: "[redacted]",
    Authorization: "[redacted]",
    cookie: "[redacted]",
    apiKey: "[redacted]",
    api_key: "[redacted]",
    nested: { inner: { refresh_token: "[redacted]", boardId: "b1" } },
    list: [{ secret: "[redacted]", id: "i" }],
  });
});

test("URLs lose credentials and secret query parameters", () => {
  assert.equal(
    scrubString("postgres://app:s3cret@db.example.com:5432/iflow"),
    "postgres://[redacted]@db.example.com:5432/iflow",
  );
  assert.equal(
    scrubString("GET https://x.test/reset?token=abc123&next=/board&code=9"),
    "GET https://x.test/reset?token=[redacted]&next=/board&code=[redacted]",
  );
  assert.equal(scrubString("https://x.test/a?page=2"), "https://x.test/a?page=2");
  assert.equal(
    scrubString("POST https://oauth.test/token?client_secret=xyz&x-amz-security-token=t&keyword=ok"),
    "POST https://oauth.test/token?client_secret=[redacted]&x-amz-security-token=[redacted]&keyword=ok",
  );
});

test("bearer tokens and JWTs in free text are cut out", () => {
  assert.equal(scrubString("header Bearer abc.def-123 sent"), "header Bearer [redacted] sent");
  assert.equal(scrubString("jwt eyJhbGciOi.eyJzdWIiOiIx.sig_part here"), "jwt [redacted] here");
});

test("errors keep name, message and code only; strings are capped", () => {
  const e = Object.assign(new Error("connect to postgres://u:p@h/db failed"), { code: "P1001", meta: { secret: 1 } });
  assert.deepEqual(redact(e), { name: "Error", message: "connect to postgres://[redacted]@h/db failed", code: "P1001" });
  const long = redact("x".repeat(2000)) as string;
  assert.ok(long.length <= 501);
});

test("Prisma errors keep only the reason, not the call's arguments", () => {
  const e = Object.assign(
    new Error(
      '\nInvalid `prisma.user.create()` invocation:\n\n{\n  data: {\n    username: "jane",\n    email: "jane@example.com",\n    passwordHash: "$2a$12$abc"\n  }\n}\n\nUnknown argument `foo`. Available options are marked with ?.',
    ),
    { name: "PrismaClientValidationError" },
  );
  assert.deepEqual(redact(e), { name: "PrismaClientValidationError", message: "Unknown argument `foo`. Available options are marked with ?." });
  const known = Object.assign(new Error("\nInvalid `prisma.label.create()` invocation:\n\n\nUnique constraint failed on the fields: (`name`)"), {
    name: "PrismaClientKnownRequestError",
    code: "P2002",
  });
  assert.deepEqual(redact(known), { name: "PrismaClientKnownRequestError", message: "Unique constraint failed on the fields: (`name`)", code: "P2002" });
  // Other errors keep their whole message.
  assert.equal((redact(new Error("line one\nline two")) as { message: string }).message, "line one\nline two");
});

test("stackFrames: up to 5 app frames, repo-relative, no node_modules, internals or message", () => {
  const stack = [
    "PrismaClientValidationError: Invalid `prisma.user.create()` invocation: { email: \"jane@example.com\" }",
    "    at Rn (D:\\app\\node_modules\\@prisma\\client\\runtime\\library.js:115:6855)",
    "    at async createUser (D:\\app\\src\\server\\actions\\user.actions.ts:71:14)",
    "    at D:\\app\\src\\lib\\audit.ts:18:5",
    "    at process.processTicksAndRejections (node:internal/process/task_queues:95:5)",
    "    at async Promise.all (index 0)",
    "    at handler (file:///D:/app/src/app/api/health/route.ts:9:3)",
    "    at run (webpack-internal:///(rsc)/./src/lib/page-tracker/server.ts:52:11)",
    "    at Object.x (/var/task/.next/server/chunks/123.js:1:999)",
    "    at sixth (D:\\app\\src\\lib\\six.ts:6:1)",
  ].join("\n");
  assert.deepEqual(stackFrames(stack, "D:\\app"), [
    "async createUser (src/server/actions/user.actions.ts:71)",
    "src/lib/audit.ts:18",
    "handler (src/app/api/health/route.ts:9)",
    "run (src/lib/page-tracker/server.ts:52)",
    "Object.x (chunks/123.js:1)",
  ]);
  assert.deepEqual(stackFrames(undefined), []);
  assert.deepEqual(stackFrames("no frames here"), []);
});

test("errors carry stack frames at error level only", () => {
  const e = new Error("boom");
  const at = (level: "error" | "warn") => JSON.parse(formatLog(level, "x.failed", { error: e }, new Date(0))).error;
  const withStack = at("error");
  assert.ok(Array.isArray(withStack.stack) && withStack.stack.length > 0 && withStack.stack.length <= 5);
  assert.ok(withStack.stack[0].includes("src/lib/log.test.ts:"), withStack.stack[0]);
  assert.ok(!JSON.stringify(withStack.stack).includes(process.cwd().replace(/\\/g, "/")));
  assert.deepEqual(at("warn"), { name: "Error", message: "boom" });
  // redact() alone (no level) keeps the old shape.
  assert.deepEqual(redact(e), { name: "Error", message: "boom" });
});

test("logId passes record ids and drops anything else", () => {
  assert.equal(logId("clx1a2b3c0000abcd1234efgh"), "clx1a2b3c0000abcd1234efgh");
  assert.equal(logId("3f2b1c9e-8d7a-4b6c-9e5f-1a2b3c4d5e6f"), "3f2b1c9e-8d7a-4b6c-9e5f-1a2b3c4d5e6f");
  assert.equal(logId("jane@example.com"), null);
  assert.equal(logId("hello world"), null);
  assert.equal(logId("x".repeat(65)), null);
  assert.equal(logId(""), null);
  assert.equal(logId(42), null);
  assert.equal(logId(undefined), null);
  assert.equal(logId({ id: "a" }), null);
});

test("deep or odd values never throw", () => {
  const deep = { a: { b: { c: { d: { e: { f: 1 } } } } } };
  assert.deepEqual(redact(deep), { a: { b: { c: { d: "[truncated]" } } } });
  assert.equal(redact(BigInt(10)), "10");
  assert.equal(redact(new Date(0)), "1970-01-01T00:00:00.000Z");
  const odd = Object.assign(new Error("x"), { name: 42, message: undefined });
  assert.deepEqual(redact(odd), { name: 42, message: "" });
});

test("formatLog writes one JSON line; fields can't override level or event", () => {
  const line = formatLog("warn", "authz.board.denied", { userId: "u1", level: "info", event: "x", password: "p" }, new Date(0));
  assert.ok(!line.includes("\n"));
  assert.deepEqual(JSON.parse(line), {
    userId: "u1",
    password: "[redacted]",
    ts: "1970-01-01T00:00:00.000Z",
    level: "warn",
    event: "authz.board.denied",
  });
});
