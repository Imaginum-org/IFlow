import type { Metadata } from "next";
import { CalendarCheck2, MessagesSquare, Rocket } from "lucide-react";
import { SectionHeading } from "@/components/marketing/blocks";
import { CONTACT_EMAIL } from "@/lib/marketing/content";
import { ContactForm } from "./ContactForm";

export const metadata: Metadata = {
  title: "Contact sales · IFlow",
  description: "Talk to the IFlow team about a demo, onboarding or pricing for your company.",
};

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan } = await searchParams;
  const preset = plan === "business" || plan === "enterprise" ? plan : undefined;
  return (
    <section className="max-w-6xl mx-auto px-5 py-20 grid gap-14 lg:grid-cols-[1fr_1.1fr]">
      <div>
        <SectionHeading
          eyebrow="Contact sales"
          title="Let's get your team set up."
          intro="Tell us a little about your team. We'll show you IFlow on your own workflow and help you move your boards over."
        />
        <ul className="mt-10 space-y-6">
          {[
            { icon: CalendarCheck2, t: "A 30-minute demo", d: "On your projects and your process, not a generic slideshow." },
            { icon: Rocket, t: "Hands-on onboarding", d: "We set up your workspace, boards and invites with you." },
            { icon: MessagesSquare, t: "A real person to ask", d: `Or email us any time at ${CONTACT_EMAIL}.` },
          ].map((x) => (
            <li key={x.t} className="flex gap-4">
              <x.icon size={20} className="text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-[15px] font-semibold">{x.t}</p>
                <p className="text-[14px] text-muted-foreground mt-1">{x.d}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <ContactForm preset={preset} />
    </section>
  );
}
