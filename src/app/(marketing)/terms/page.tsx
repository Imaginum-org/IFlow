import type { Metadata } from "next";
import { CONTACT_EMAIL } from "@/lib/marketing/content";

export const metadata: Metadata = { title: "Terms of Service · IFlow" };
export const dynamic = "force-static";

const UPDATED = "December 7, 2026";

// NOTE FOR THE BUSINESS: a starting point written in plain language. Have it reviewed by a lawyer before launch.
const SECTIONS: { h: string; p: string[] }[] = [
  {
    h: "1. Who we are",
    p: ["IFlow is a work management service operated by Imaginum (\"we\", \"us\"). These terms apply to your use of IFlow by your organisation (the \"Customer\") and its members."],
  },
  {
    h: "2. Your workspace and your data",
    p: [
      "The Customer owns the content its members put into IFlow (\"Customer Data\"). We process Customer Data only to provide and improve the service, as described in our Privacy Policy.",
      "Workspace admins control who has access. You are responsible for the accounts you create and for keeping passwords private.",
    ],
  },
  {
    h: "3. Acceptable use",
    p: ["Don't use IFlow to break the law, to store content you have no right to share, to send spam, or to attempt to access other customers' data or disrupt the service."],
  },
  {
    h: "4. Plans, trials and payment",
    p: [
      "Paid plans are charged per active member as shown on our pricing page or in your order. Before a trial ends, we will contact the Customer about continuing on a paid plan. Nothing is deleted when a trial ends.",
      "We may suspend a workspace for non-payment after notice. Suspended workspaces keep their data for at least 30 days.",
    ],
  },
  {
    h: "5. Availability and support",
    p: ["We work to keep IFlow available and secure, and back up data daily. Planned maintenance is announced in advance where possible."],
  },
  {
    h: "6. Ending the service",
    p: ["You can stop using IFlow at any time. On request, we will export your Customer Data and then delete it from our systems within 30 days, except where the law requires us to keep it."],
  },
  {
    h: "7. Liability",
    p: ["IFlow is provided \"as is\" to the extent permitted by law. Our total liability for any claim is limited to the fees the Customer paid in the 12 months before the claim."],
  },
  {
    h: "8. Changes",
    p: ["We may update these terms. We will tell workspace admins about material changes at least 30 days before they take effect."],
  },
];

export default function TermsPage() {
  return (
    <div className="max-w-3xl mx-auto px-5 py-16 sm:py-20">
      <p className="text-[13px] text-muted-foreground">Last updated {UPDATED}</p>
      <h1 className="text-display text-[44px] sm:text-[52px] mt-2">Terms of Service</h1>
      <div className="mt-10 space-y-9">
        {SECTIONS.map((s) => (
          <section key={s.h}>
            <h2 className="text-[18px] font-semibold">{s.h}</h2>
            {s.p.map((p) => (
              <p key={p.slice(0, 24)} className="text-[15px] text-muted-foreground mt-3 leading-relaxed">
                {p}
              </p>
            ))}
          </section>
        ))}
        <section>
          <h2 className="text-[18px] font-semibold">9. Contact</h2>
          <p className="text-[15px] text-muted-foreground mt-3 leading-relaxed">
            Questions about these terms: <a className="underline text-foreground" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </p>
        </section>
      </div>
    </div>
  );
}
