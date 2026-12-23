import Link from "next/link";
import { PLANS, formatPrice } from "@/lib/marketing/content";
import { PlanEstimate } from "./TeamSizeEstimator";
import { siteButton } from "./button";

/**
 * The four plan cards (DESIGN §5.11). Each card is a subgrid spanning seven shared rows
 * (name, blurb, price, seats, estimate, button, features), so prices, buttons and lists line
 * up across a row of cards whatever the copy length. Must sit inside PricingSizeProvider.
 */
export function PlanCards() {
  return (
    <div className="site-plans">
      {PLANS.map((p) => (
        <article
          key={p.id}
          className={p.highlighted ? "site-plan site-plan-rec site-on-petrol" : "site-plan"}
          aria-labelledby={`site-plan-${p.id}`}
        >
          <header className="site-plan-name">
            <h2 id={`site-plan-${p.id}`}>{p.name}</h2>
            {p.highlighted && <span className="site-rec-badge">Recommended</span>}
          </header>
          <p className="site-plan-blurb">{p.blurb}</p>
          <div className="site-plan-price">
            <span className="site-plan-amt">{p.price === null ? "Custom" : p.price === 0 ? "Free" : formatPrice(p.price)}</span>
            {!!p.price && <span className="site-plan-per">per person / month</span>}
          </div>
          <p className="site-plan-seats">{p.seats}</p>
          <PlanEstimate id={p.id} />
          <Link className={siteButton(p.highlighted ? "marker" : "secondary", "md", "site-plan-cta")} href={p.cta.href}>
            {p.cta.label}
          </Link>
          <ul className="site-plan-feats">
            {p.features.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}
