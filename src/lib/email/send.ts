/**
 * Transactional email through Resend's HTTP API (no SDK needed).
 *
 *   RESEND_API_KEY  re_...                        (required to actually send)
 *   EMAIL_FROM      "IFlow <no-reply@yourdomain>"  (a domain verified in Resend)
 *
 * Without RESEND_API_KEY nothing is sent: the message is printed to the server
 * log instead, so sign-up, invites and password reset still work locally.
 */
export type EmailMessage = {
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

export async function sendEmail(msg: EmailMessage): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`[email:not-configured] to=${msg.to} subject="${msg.subject}"\n${msg.text}\n`);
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
      const body = await res.text().catch(() => "");
      console.error(`[email] Resend rejected the message (${res.status}): ${body.slice(0, 300)}`);
      return { delivered: false, error: `resend_${res.status}` };
    }
    const json = (await res.json().catch(() => ({}))) as { id?: string };
    return { delivered: true, id: json.id };
  } catch (e) {
    console.error("[email] send failed:", e);
    return { delivered: false, error: "network" };
  }
}
