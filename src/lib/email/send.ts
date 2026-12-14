/**
 * Transactional email through Resend's HTTP API (no SDK needed).
 *
 *   RESEND_API_KEY  re_...                        (required to actually send)
 *   EMAIL_FROM      "IFlow <no-reply@yourdomain>"  (a domain verified in Resend)
 *
 * Without RESEND_API_KEY nothing is sent. Outside production the message is
 * printed to the server log instead, so sign-up, invites and password reset
 * still work locally. In production only its kind is logged: the text holds
 * sign-in links (invite, verify, reset) and the address is personal data.
 */
import { log, logId } from "../log";

/** Which template a message came from; logged instead of the message itself. */
export type EmailKind = "verify_email" | "reset_password" | "invite" | "sales_lead" | "workspace_deletion";

export type EmailMessage = {
  kind?: EmailKind;
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
};

export type SendResult = { delivered: boolean; id?: string; error?: string };

export function emailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY;
}

/** What happens to a message when email isn't configured (see file comment). */
export function reportUnsent(msg: EmailMessage, production = process.env.NODE_ENV === "production"): void {
  if (production) {
    log.warn("email.not_configured", { kind: msg.kind ?? "unknown" });
    return;
  }
  // Local development only: the whole message, so its links can be opened from the terminal.
  console.info(`[email:not-configured] to=${msg.to} subject="${msg.subject}"\n${msg.text}\n`);
}

export async function sendEmail(msg: EmailMessage): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    reportUnsent(msg);
    return { delivered: false, error: "not_configured" };
  }
  const from = process.env.EMAIL_FROM || "IFlow <onboarding@resend.dev>";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [msg.to],
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
      }),
      cache: "no-store",
    });
    if (!res.ok) {
      // Only Resend's error type (e.g. "validation_error"): its message can quote the address.
      const body = (await res.json().catch(() => null)) as { name?: unknown } | null;
      log.error("email.rejected", { status: res.status, kind: msg.kind ?? "unknown", reason: logId(body?.name) });
      return { delivered: false, error: `resend_${res.status}` };
    }
    const json = (await res.json().catch(() => ({}))) as { id?: string };
    return { delivered: true, id: json.id };
  } catch (e) {
    log.error("email.send_failed", { error: e, kind: msg.kind ?? "unknown" });
    return { delivered: false, error: "network" };
  }
}
