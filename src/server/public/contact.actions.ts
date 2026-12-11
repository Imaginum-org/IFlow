"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { basePrisma } from "@/lib/db/base";
import { contactSchema } from "@/lib/validators";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { HOUR } from "@/lib/tokens";
import { sendEmail } from "@/lib/email/send";
import { salesLeadMessage } from "@/lib/email/templates";
import { log } from "@/lib/log";

export type ContactResult = { ok: true } | { ok: false; error: string; field?: string };

/** Website contact form: stored as a SalesLead (visible in /platform/leads) and emailed to SALES_EMAIL. */
export async function submitContact(input: unknown): Promise<ContactResult> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) {
    const i = parsed.error.errors[0];
    return { ok: false, error: i?.message ?? "Check the form", field: i ? String(i.path[0] ?? "") : undefined };
  }
  // Honeypot: real people never fill the hidden "website" field.
  if (typeof input === "object" && input && "website" in input && (input as { website?: unknown }).website) return { ok: true };

  const ip = clientIp(await headers());
  if (!(await rateLimit(`contact:ip:${ip}`, 5, HOUR)).ok) return { ok: false, error: "Thanks! We already have your message. We'll be in touch soon." };

  const lead = await basePrisma.salesLead.create({ data: parsed.data });
  const to = process.env.SALES_EMAIL?.trim();
  if (to) after(() => sendEmail(salesLeadMessage({ to, ...parsed.data })));
  else log.info("contact.lead_not_emailed", { leadId: lead.id, hint: "Set SALES_EMAIL to get new leads by email" });
  return { ok: true };
}
