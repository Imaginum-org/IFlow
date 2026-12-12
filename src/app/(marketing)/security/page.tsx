import type { Metadata } from "next";
import { Database, KeyRound, Lock, ScrollText, ShieldCheck, UserCheck } from "lucide-react";
import { CtaSlab } from "@/components/site/CtaSlab";
import { LayersDiagram } from "@/components/site/LayersDiagram";
import { CONTACT_EMAIL } from "@/lib/marketing/content";

export const metadata: Metadata = {
  title: "Security · IFlow",
  description: "How IFlow keeps each company's data separate and secure.",
};

const LAYERS = [
  {
    title: "1. Every query is scoped to your workspace",
    body: "The app’s database layer adds your workspace to every read and write automatically. Code can’t forget the filter, and asking for another company’s record returns nothing.",
  },
  {
    title: "2. New records always land in your workspace",
    body: "Whatever a request contains, new records are stamped with the signed-in workspace. Changing a record’s workspace is not possible from the app.",
  },
  {
    title: "3. The database itself refuses cross-company links",
    body: "Triggers inside PostgreSQL reject any record that points at another company’s data, such as assigning your ticket to someone outside your workspace, even if application code had a bug.",
  },
];

const PRACTICES = [
  { icon: Lock, title: "Encrypted in transit", body: "All traffic uses HTTPS (TLS). Database connections are encrypted." },
  { icon: KeyRound, title: "Passwords and secrets", body: "Passwords are hashed with bcrypt. Environment variables and Google tokens are encrypted at rest with AES-256-GCM." },
  { icon: UserCheck, title: "Account protection", body: "Sign-in rate limits, one-time links for invites and password resets, and sign-out on every device when a password changes." },
  { icon: ScrollText, title: "Audit log", body: "Invites, joins, role changes, deactivations and workspace changes are recorded with who did them and when. A log you can open in the app is on the roadmap." },
  { icon: Database, title: "Backups", body: "Data lives in managed PostgreSQL with automated daily backups." },
  { icon: ShieldCheck, title: "Least access", body: "Admins, managers and members have different permissions, and board access can be limited per person." },
];

export default function SecurityPage() {
  return (
    <>
      <section className="site-page-head" aria-labelledby="security-title">
        <div className="site-wrap">
          <h1 className="site-d1 site-page-title" id="security-title">
            Your company’s data stays your company’s.
          </h1>
          <p className="site-lead">
            IFlow runs many companies on shared infrastructure, so separation between workspaces is designed in at three
            independent layers.
          </p>
        </div>
      </section>

      <section className="site-band site-mid site-on-midnight" aria-labelledby="security-layers-cap">
        <div className="site-wrap">
          <LayersDiagram captionId="security-layers-cap" layers={LAYERS} numbered={false} />
        </div>
      </section>

      <section className="site-band" aria-labelledby="practices-title">
        <div className="site-wrap">
          <h2 className="site-d2" id="practices-title">
            How we protect accounts and data
          </h2>
          <ul className="site-hair-grid">
            {PRACTICES.map((p) => (
              <li key={p.title}>
                <p.icon size={20} aria-hidden="true" />
                <h3>{p.title}</h3>
                <p>{p.body}</p>
              </li>
            ))}
          </ul>
          <div className="site-callout">
            <ShieldCheck size={20} aria-hidden="true" />
            <p>
              Found a security issue? Email{" "}
              <a className="site-link" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
              . We reply within two working days and credit researchers who report responsibly. Need a security
              questionnaire or a dedicated database for your company? Talk to us.
            </p>
          </div>
        </div>
      </section>

      <CtaSlab
        title="Questions about security?"
        sub="We’ll walk your IT team through how IFlow handles your data."
        primary={{ label: "Talk to us", href: "/contact" }}
        secondary={{ label: "Get started free", href: "/signup" }}
      />
    </>
  );
}
