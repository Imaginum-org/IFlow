import type { Metadata } from "next";
import { Database, KeyRound, Lock, ScrollText, ShieldCheck, UserCheck } from "lucide-react";
import { CtaBand, SectionHeading } from "@/components/marketing/blocks";
import { CONTACT_EMAIL } from "@/lib/marketing/content";

export const metadata: Metadata = {
  title: "Security · IFlow",
  description: "How IFlow keeps each company's data separate and secure.",
};

const LAYERS = [
  {
    title: "1. Every query is scoped to your workspace",
    body: "The app's database layer adds your workspace to every read and write automatically. Code can't forget the filter, and asking for another company's record returns nothing.",
  },
  {
    title: "2. New records always land in your workspace",
    body: "Whatever a request contains, new records are stamped with the signed-in workspace. Changing a record's workspace is not possible from the app.",
  },
  {
    title: "3. The database itself refuses cross-company links",
    body: "Triggers inside PostgreSQL reject any record that points at another company's data, such as assigning your ticket to someone outside your workspace, even if application code had a bug.",
  },
];

const PRACTICES = [
  { icon: Lock, title: "Encrypted in transit", body: "All traffic uses HTTPS (TLS). Database connections are encrypted." },
  { icon: KeyRound, title: "Passwords and secrets", body: "Passwords are hashed with bcrypt. Environment variables and Google tokens are encrypted at rest with AES-256-GCM." },
  { icon: UserCheck, title: "Account protection", body: "Sign-in rate limits, one-time links for invites and password resets, and sign-out on every device when a password changes." },
  { icon: ScrollText, title: "Audit log", body: "Invites, joins, role changes, deactivations and workspace changes are recorded with who did them and when." },
  { icon: Database, title: "Backups", body: "Data lives in managed PostgreSQL with automated daily backups." },
  { icon: ShieldCheck, title: "Least access", body: "Admins, managers and members have different permissions, and board access can be limited per person." },
];

export default function SecurityPage() {
  return (
    <>
      <section className="max-w-6xl mx-auto px-5 pt-20 pb-12">
        <SectionHeading
          eyebrow="Security"
          title="Your company's data stays your company's."
          intro="IFlow runs many companies on shared infrastructure, so separation between workspaces is designed in at three independent layers."
        />
      </section>
      <section className="max-w-6xl mx-auto px-5 grid gap-5 md:grid-cols-3">
        {LAYERS.map((l) => (
          <div key={l.title} className="rounded-2xl border border-surface-border bg-surface-elevated p-6">
            <h3 className="text-[15.5px] font-semibold">{l.title}</h3>
            <p className="text-[14px] text-muted-foreground mt-2.5 leading-relaxed">{l.body}</p>
          </div>
        ))}
      </section>
      <section className="max-w-6xl mx-auto px-5 py-24">
        <SectionHeading title="How we protect accounts and data" />
        <div className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {PRACTICES.map((p) => (
            <div key={p.title}>
              <p.icon size={20} className="text-primary" />
              <h3 className="text-[16px] font-semibold mt-3">{p.title}</h3>
              <p className="text-[14px] text-muted-foreground mt-1.5 leading-relaxed">{p.body}</p>
            </div>
          ))}
        </div>
        <div className="mt-16 rounded-2xl border border-surface-border bg-surface-base p-6 text-[14px] text-muted-foreground leading-relaxed">
          Found a security issue? Email <a className="text-foreground underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. We reply within two
          working days and credit researchers who report responsibly. Need a security questionnaire or a dedicated database for
          your company? Talk to us.
        </div>
      </section>
      <CtaBand title="Questions about security?" sub="We'll walk your IT team through how IFlow handles your data." />
    </>
  );
}
