import { Sketch } from "@/components/sketch";
import Link from "next/link";
import { House, Layers, Search, Tag, User, type LucideIcon } from "lucide-react";
import { PLANS } from "@/lib/marketing/content";

const SUGGESTIONS: { href: string; label: string; hint: string; icon: LucideIcon }[] = [
  { href: "/", label: "Home", hint: "The IFlow homepage", icon: House },
  { href: "/features", label: "Product", hint: "Boards, Page Tracker, Meetings and Wiki", icon: Layers },
  { href: "/pricing", label: "Pricing", hint: `Free for up to ${PLANS[0].maxPeople} people`, icon: Tag },
  { href: "/login", label: "Sign in", hint: "Go to your workspace", icon: User },
];

/** 404 inside the website: keeps the site header and footer, points back into the site. */
export default function MarketingNotFound() {
  return (
    <section className="site-404 site-slab site-on-petrol" aria-labelledby="not-found-title">
      <div className="site-wrap">
        <Sketch name="tangle" draw className="site-404-art" />
        <h1 className="site-d2" id="not-found-title">
          We lost the thread.
        </h1>
        <p className="site-lead">That page isn’t on our site. The link may be old or mistyped; here is where most people are headed.</p>
        <div className="site-404-pal">
          <div className="site-404-input" aria-hidden="true">
            <Search size={16} />
            Search issues, people, wiki, pages…
          </div>
          <nav className="site-404-list" aria-label="Suggested pages">
            <p className="site-pal-group" aria-hidden="true">
              Go to
            </p>
            <ul>
              {SUGGESTIONS.map((s) => (
                <li key={s.href}>
                  <Link href={s.href}>
                    <s.icon size={16} aria-hidden="true" />
                    {s.label}
                    <span className="site-404-hint">{s.hint}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </section>
  );
}
