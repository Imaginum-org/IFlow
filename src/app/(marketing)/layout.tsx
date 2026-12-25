import "@/styles/site.css";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader, type SiteNavItem } from "@/components/site/SiteHeader";
import { PLANS } from "@/lib/marketing/content";

const NAV: SiteNavItem[] = [
  { href: "/features", label: "Product", desc: "Boards, Page Tracker, Meetings and Wiki" },
  { href: "/pricing", label: "Pricing", desc: `Free for up to ${PLANS[0].maxPeople} people` },
  { href: "/security", label: "Security", desc: "How each company’s data stays separate" },
  { href: "/download", label: "Download", desc: "For Windows. Mac and Linux coming soon" },
  { href: "/help", label: "Docs", desc: "Short guides to every part of IFlow" },
  { href: "/whats-new", label: "What’s new", desc: "Every release and its new features", wide: true },
  { href: "/contact", label: "Contact", desc: "Book a demo or ask us anything" },
];

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="site site-root">
      <a className="site-skip" href="#main">
        Skip to content
      </a>
      <SiteHeader nav={NAV} />
      <main id="main" className="site-main">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
