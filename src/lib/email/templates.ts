import type { EmailMessage } from "./send";

/** Plain, client-safe HTML (inline styles; at most the company logo as an image) that renders in Gmail/Outlook. */
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function layout(opts: {
  preheader: string;
  heading: string;
  body: string[];
  cta?: { label: string; url: string };
  footer: string;
  /** A customer workspace: its logo (absolute URL) and name next to IFlow's. */
  brand?: { name: string; logoUrl?: string | null };
}) {
  const header = opts.brand
    ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr>${
        opts.brand.logoUrl
          ? `<td style="padding-right:10px"><img src="${esc(opts.brand.logoUrl)}" width="32" height="32" alt="${esc(opts.brand.name)}" style="display:block;border-radius:8px;border:1px solid #e4e4e7;object-fit:contain;background:#ffffff"></td>`
          : ""
      }<td><div style="font-size:15px;font-weight:700;color:#18181b">${esc(opts.brand.name)}</div><div style="font-size:12px;color:#71717a">on IFlow</div></td></tr></table>`
    : `<div style="font-size:15px;font-weight:700;color:#18181b">IFlow</div>`;
  const paragraphs = opts.body
    .map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:22px;color:#3f3f46">${esc(p)}</p>`)
    .join("");
  const button = opts.cta
    ? `<p style="margin:22px 0"><a href="${esc(opts.cta.url)}" style="display:inline-block;background:#5B5FEF;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 18px;border-radius:8px">${esc(opts.cta.label)}</a></p>
       <p style="margin:0 0 14px;font-size:12px;line-height:18px;color:#71717a">Or paste this link into your browser:<br><span style="word-break:break-all">${esc(opts.cta.url)}</span></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px">
<tr><td style="padding:28px 28px 8px">${header}</td></tr>
<tr><td style="padding:8px 28px 24px">
<h1 style="margin:0 0 16px;font-size:20px;line-height:28px;color:#18181b">${esc(opts.heading)}</h1>
${paragraphs}${button}
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #f4f4f5;font-size:12px;line-height:18px;color:#a1a1aa">${esc(opts.footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

const text = (lines: string[]) => lines.filter(Boolean).join("\n\n");

/** `welcomeOrg` set = sent right after sign-up, so it doubles as the welcome email. */
export function verifyEmailMessage(p: { to: string; name: string; url: string; welcomeOrg?: string }): EmailMessage {
  const intro = p.welcomeOrg
    ? `Welcome to IFlow, ${p.name}. Your ${p.welcomeOrg} workspace is ready with a first project and board.`
    : `Hi ${p.name},`;
  return {
    kind: "verify_email",
    to: p.to,
    // Fixed subject: the company name is typed by whoever signs up (with anyone's email
    // address), so it must not become the headline of an email IFlow sends.
    subject: p.welcomeOrg ? "Your IFlow workspace is ready: confirm your email" : "Confirm your email for IFlow",
    html: layout({
      preheader: "Confirm this is your email address.",
      heading: p.welcomeOrg ? "Confirm your email to finish setting up" : "Confirm your email",
      body: [intro, "Confirm this address so you can reset your password, invite your team by email and get notifications. You'll need to be signed in when you open the link."],
      cta: { label: "Confirm email", url: p.url },
      footer: "The link works for 24 hours. If you didn't create an IFlow account, ignore this email.",
    }),
    text: text([intro, "Confirm this address for IFlow (you'll need to be signed in):", p.url, "The link works for 24 hours."]),
  };
}

export function resetPasswordMessage(p: { to: string; name: string; url: string }): EmailMessage {
  return {
    kind: "reset_password",
    to: p.to,
    subject: "Reset your IFlow password",
    html: layout({
      preheader: "Choose a new password.",
      heading: "Reset your password",
      body: [`Hi ${p.name},`, "Someone asked to reset the password for your IFlow account. If it was you, choose a new password below. Your other sessions will be signed out."],
      cta: { label: "Choose a new password", url: p.url },
      footer: "The link works for 1 hour and only once. If you didn't ask for this, you can ignore this email; your password stays the same.",
    }),
    text: text([`Hi ${p.name},`, "Reset your IFlow password here (valid for 1 hour, once):", p.url, "If you didn't ask for this, ignore this email."]),
  };
}

export function inviteMessage(p: { to: string; inviterName: string; orgName: string; url: string; logoUrl?: string | null }): EmailMessage {
  return {
    kind: "invite",
    to: p.to,
    subject: `${p.inviterName} invited you to ${p.orgName} on IFlow`,
    html: layout({
      preheader: `Join ${p.orgName} on IFlow.`,
      heading: `Join ${p.orgName} on IFlow`,
      body: [`${p.inviterName} invited you to the ${p.orgName} workspace: boards, page tracking, meetings and the team wiki in one place.`],
      cta: { label: "Accept invite", url: p.url },
      footer: "The invite works for 7 days. If you weren't expecting it, you can ignore this email.",
      brand: { name: p.orgName, logoUrl: p.logoUrl },
    }),
    text: text([`${p.inviterName} invited you to ${p.orgName} on IFlow.`, "Accept the invite (valid for 7 days):", p.url]),
  };
}

export function salesLeadMessage(p: { to: string; name: string; email: string; company: string; teamSize?: string; message?: string }): EmailMessage {
  const lines = [`Name: ${p.name}`, `Email: ${p.email}`, `Company: ${p.company}`, `Team size: ${p.teamSize ?? "-"}`, `Message: ${p.message ?? "-"}`];
  return {
    kind: "sales_lead",
    to: p.to,
    subject: `New IFlow sales lead: ${p.company}`,
    html: layout({ preheader: `${p.company} wants to talk.`, heading: "New sales lead", body: lines, footer: "Sent from the IFlow website contact form." }),
    text: text(lines),
    replyTo: p.email,
  };
}

/** To a workspace's admins when IFlow staff schedule it for deletion (30 days' notice). */
export function workspaceDeletionMessage(p: { to: string; name: string; orgName: string; deleteOn: string; contactUrl: string }): EmailMessage {
  return {
    kind: "workspace_deletion",
    to: p.to,
    subject: `${p.orgName} on IFlow will be deleted on ${p.deleteOn}`,
    html: layout({
      preheader: `Your workspace and its data will be deleted on ${p.deleteOn}.`,
      heading: "Your workspace is scheduled for deletion",
      body: [
        `Hi ${p.name},`,
        `IFlow staff closed ${p.orgName} and scheduled it for deletion on ${p.deleteOn}. Until then nobody can sign in, and nothing has been deleted yet.`,
        "On that date all of the workspace's projects, boards, issues, wiki pages, chat and files are deleted for good. To keep the workspace, or to get a copy of your data first, contact us before then.",
      ],
      cta: { label: "Contact IFlow", url: p.contactUrl },
      brand: { name: p.orgName },
      footer: "You're getting this because you're an admin of this workspace.",
    }),
    text: text([
      `Hi ${p.name},`,
      `IFlow staff closed ${p.orgName} and scheduled it for deletion on ${p.deleteOn}. Until then nobody can sign in, and nothing has been deleted yet.`,
      "On that date all of its data is deleted for good. To keep it, or to get a copy first, contact us before then:",
      p.contactUrl,
    ]),
  };
}
