import type { Metadata } from "next";
import { CalendarCheck2, MessagesSquare, Rocket } from "lucide-react";
import { CONTACT_EMAIL, PLANS } from "@/lib/marketing/content";
import { ContactForm } from "./ContactForm";

export const metadata: Metadata = {
  title: "Contact sales · IFlow",
  description: "Talk to the IFlow team about a demo, onboarding or pricing for your company.",
};

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan } = await searchParams;
  const preset = plan === "business" || plan === "enterprise" ? plan : undefined;
  const presetPlan = preset && PLANS.find((p) => p.id === preset.toUpperCase());
  return (
    <section className="site-contact site-slab site-on-petrol" aria-labelledby="contact-title">
      <div className="site-wrap site-contact-grid">
        <div>
          <h1 className="site-d1 site-contact-title" id="contact-title">
            Let’s get your team set up.
          </h1>
          <p className="site-lead">
            Tell us a little about your team. We’ll show you IFlow on your own workflow and help you move your boards
            over.
          </p>
          <ul className="site-contact-list">
            <li>
              <CalendarCheck2 size={20} aria-hidden="true" />
              <div>
                <h2>A 30-minute demo</h2>
                <p>On your projects and your process, not a generic slideshow.</p>
              </div>
            </li>
            <li>
              <Rocket size={20} aria-hidden="true" />
              <div>
                <h2>Hands-on onboarding</h2>
                <p>We set up your workspace, boards and invites with you.</p>
              </div>
            </li>
            <li>
              <MessagesSquare size={20} aria-hidden="true" />
              <div>
                <h2>A real person to ask</h2>
                <p>
                  Or email us any time at{" "}
                  <a className="site-link" href={`mailto:${CONTACT_EMAIL}`}>
                    {CONTACT_EMAIL}
                  </a>
                  .
                </p>
              </div>
            </li>
          </ul>
        </div>
        <ContactForm preset={preset} presetLabel={presetPlan ? `${presetPlan.name} plan` : undefined} />
      </div>
    </section>
  );
}
