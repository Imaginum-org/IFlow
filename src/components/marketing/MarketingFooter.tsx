import Link from "next/link";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/features#boards", label: "Boards" },
      { href: "/features#page-tracker", label: "Page Tracker" },
      { href: "/features#meetings", label: "Meetings" },
      { href: "/features#wiki", label: "Wiki" },
      { href: "/pricing", label: "Pricing" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/contact", label: "Contact sales" },
      { href: "/security", label: "Security" },
      { href: "/signup", label: "Create a workspace" },
      { href: "/login", label: "Sign in" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/terms", label: "Terms" },
      { href: "/privacy", label: "Privacy" },
    ],
  },
];

export function MarketingFooter() {
  return (
    <footer className="border-t border-surface-border bg-surface-base">
      <div className="max-w-6xl mx-auto px-5 py-14 grid gap-10 sm:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Link href="/" className="flex items-center gap-2">
            <img src="/logo-large.png" alt="" className="h-6 w-auto" />
            <span className="text-[16px] font-semibold">IFlow</span>
          </Link>
          <p className="text-[13px] text-muted-foreground mt-3 max-w-[260px] leading-relaxed">
            Plan the work, track every page to done, and keep the team on the same page.
          </p>
        </div>
        {COLUMNS.map((c) => (
          <div key={c.title}>
            <p className="text-[12.5px] font-semibold">{c.title}</p>
            <ul className="mt-3 space-y-2 text-[13px] text-muted-foreground">
              {c.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="hover:text-foreground transition-colors">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-surface-border">
        <div className="max-w-6xl mx-auto px-5 h-14 flex items-center justify-between text-[12px] text-muted-foreground">
          <span>© {new Date().getFullYear()} Imaginum. All rights reserved.</span>
          <span>IFlow by Imaginum</span>
        </div>
      </div>
    </footer>
  );
}
