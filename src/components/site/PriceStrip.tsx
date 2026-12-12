import { PLANS, formatPrice } from "@/lib/marketing/content";
import { TRIAL_DAYS } from "@/lib/signup-mode";

/** The homepage's four-plan summary (DESIGN §5.11). Every value comes from PLANS. */
export function PriceStrip() {
  return (
    <>
      <ul className="site-prices">
        {PLANS.map((p) => (
          <li key={p.id} className={p.highlighted ? "is-rec" : undefined}>
            <h3>
              {p.name}
              {p.highlighted && <span className="site-rec">Recommended</span>}
            </h3>
            <p className="site-prices-amt">{p.price === null ? "Custom" : p.price === 0 ? "Free" : formatPrice(p.price)}</p>
            <p className="site-prices-per">{p.price ? "per person / month" : p.blurb}</p>
            <p className="site-prices-seats">{p.seats}</p>
          </li>
        ))}
      </ul>
      <p className="site-tax">
        Every paid plan begins with a {TRIAL_DAYS}-day trial, no card needed. Prices are per active person per month and
        exclude applicable taxes.
      </p>
    </>
  );
}
