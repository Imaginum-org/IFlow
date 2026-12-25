import Link from "next/link";
import { APP_VERSION } from "@/lib/version";
import { SiteBrand } from "./Brand";

const COLUMNS: { id: string; title: string; links: { label: string; href: string }[] }[] = [
  {
    id: "site-foot-product",
    title: "Product",
    links: [
      { label: "Boards", href: "/features#boards" },
      { label: "Page Tracker", href: "/features#page-tracker" },
      { label: "Meetings", href: "/features#meetings" },
      { label: "Wiki", href: "/features#wiki" },
      { label: "IFlow for Windows", href: "/download" },
      { label: "Docs", href: "/help" },
      { label: "What’s new", href: "/whats-new" },
      { label: "Pricing", href: "/pricing" },
    ],
  },
  {
    id: "site-foot-company",
    title: "Company",
    links: [
      { label: "Contact sales", href: "/contact" },
      { label: "Security", href: "/security" },
      { label: "Create a workspace", href: "/signup" },
      { label: "Sign in", href: "/login" },
    ],
  },
  {
    id: "site-foot-legal",
    title: "Legal",
    links: [
      { label: "Terms", href: "/terms" },
      { label: "Privacy", href: "/privacy" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="site-footer site-on-midnight">
      <div className="site-wrap">
        <div className="site-foot">
          <div>
            <SiteBrand />
            <p className="site-foot-tag">Plan the work, track every page to done, and keep the team on the same page.</p>
          </div>
          {COLUMNS.map((c) => (
            <nav key={c.id} aria-labelledby={c.id}>
              <h2 id={c.id}>{c.title}</h2>
              <ul>
                {c.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href}>{l.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="site-foot-base">
          <span>© {new Date().getFullYear()} Imaginum. All rights reserved.</span>
          <span>IFlow {APP_VERSION} by Imaginum</span>
        </div>
      </div>
    </footer>
  );
}
