/**
 * Instant chat signals through the realtime service (services/realtime, POST /notify).
 *
 * A signal names what changed (channel id, message id), never its text: the browser
 * fetches the content from this app, which checks access. Fail-soft and sent after the
 * response (next/server `after`), so a slow or missing realtime service never slows chat
 * down; browsers fall back to checking every few seconds.
 */
import { createHash } from "node:crypto";
import { after } from "next/server";
import { realtimeConfigured, signRealtimeToken } from "@/lib/realtime-token";
import { log } from "@/lib/log";

/** Event fields: short lowercase keys, short string values (the service refuses anything else). */
export type PushEvent = { t: "msg" | "chan" | "typing" } & Record<string, string>;

/** The realtime service's HTTP address, from REALTIME_HTTP_URL or the public WebSocket URL. */
export function realtimeHttpUrl(): string | null {
  const explicit = process.env.REALTIME_HTTP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const ws = process.env.NEXT_PUBLIC_REALTIME_URL?.trim();
  if (!ws) return null;
  return ws.replace(/^ws(s?):\/\//i, "http$1://").replace(/\/+$/, "");
}

async function send(orgId: string, userIds: string[], event: PushEvent): Promise<void> {
  const url = realtimeHttpUrl();
  if (!url) return;
  const body = JSON.stringify({ users: userIds, event });
  const token = signRealtimeToken(
    { sub: "iflow-app", org: orgId, doc: `notify:${createHash("sha256").update(body).digest("hex")}`, name: "" },
    60,
  );
  try {
    const res = await fetch(`${url}/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body,
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });
    if (!res.ok) log.warn("chat.push.refused", { status: res.status, type: event.t });
  } catch (error) {
    log.warn("chat.push.failed", { error, type: event.t });
  }
}

/** Tell these people (except `skip`) that something changed. Never throws. */
export function pushChat(orgId: string, userIds: string[], event: PushEvent, skip?: string): void {
  if (!realtimeConfigured()) return;
  const users = [...new Set(userIds)].filter((u) => u !== skip);
  if (users.length === 0) return;
  // Long member lists go in chunks the service accepts (1000 per request).
  const chunks: string[][] = [];
  for (let i = 0; i < users.length; i += 1000) chunks.push(users.slice(i, i + 1000));
  const run = () => Promise.all(chunks.map((c) => send(orgId, c, event))).then(() => undefined);
  try {
    after(run);
  } catch {
    // Outside a request (scripts): send now, still without waiting.
    void run();
  }
}
