import { PageHead } from "@/components/site/PageHead";
import type { Metadata } from "next";
import { ComparisonTable } from "@/components/site/ComparisonTable";
import { CtaSlab } from "@/components/site/CtaSlab";
import { Faq } from "@/components/site/Faq";
import { PlanCards } from "@/components/site/PlanCards";
import { PricingSizeProvider, TeamSizeEstimator } from "@/components/site/TeamSizeEstimator";
import { TRIAL_DAYS } from "@/lib/signup-mode";

export const metadata: Metadata = {
  title: "Pricing · IFlow",
  description: "Free for small teams. Simple per-person pricing as you grow.",
};

/**
 * Comparison table groups. Rows come from PLANS (see ComparisonTable); this map only decides
 * where each feature sits. A feature missing here still shows, under "More".
 */
const COMPARE_GROUPS = [
  { title: "People", features: ["Workspace size", "Price per person / month"] },
  { title: "Plan and track", features: ["Boards, My Tasks and Overview", "Unlimited projects and boards", "Reports and workload views"] },
  {
    title: "Deliver",
    features: [
      "Page Tracker and team wiki",
      "Page Tracker with reviews, bugs and test cases",
      "Meetings with Google Calendar and Meet attendance",
    ],
  },
  { title: "Work together", features: ["Comments, mentions and notifications", "Invite by email, roles and board access"] },
  { title: "Admin and security", features: ["Audit log", "Environments with access control", "Dedicated database option", "SSO"] },
  { title: "Support and billing", features: ["Email support", "Priority support and onboarding call", "Custom contract and invoicing"] },
];

export default function PricingPage() {
  return (
    <>
      <PricingSizeProvider>
        <PageHead
          id="pricing-title"
          title="Simple pricing that grows with your team."
          lead={`Start free. Every paid plan begins with a ${TRIAL_DAYS}-day trial, no card needed.`}
        >
          <TeamSizeEstimator />
        </PageHead>

        <div className="site-desk site-desk-plans">
        <section className="site-wrap site-plans-wrap" aria-label="Plans">
          <PlanCards />
          <p className="site-tax">Prices are per active person per month and exclude applicable taxes.</p>
        </section>
        </div>
      </PricingSizeProvider>

      <div className="site-paper">
      <section className="site-band" aria-labelledby="compare-title">
        <div className="site-wrap">
          <h2 className="site-d2" id="compare-title">
            Compare every plan
          </h2>
          <ComparisonTable groups={COMPARE_GROUPS} />
        </div>
      </section>

      <section className="site-band site-flush-top" aria-labelledby="faq-title">
        <Faq id="faq-title" title="Frequently asked questions" />
      </section>

      <CtaSlab />
      </div>
    </>
  );
}
