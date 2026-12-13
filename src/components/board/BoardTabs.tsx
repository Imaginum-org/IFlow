"use client";

/**
 * The views of one board (W3/W4): Board | List | Backlog, plus Reports on Scrum boards.
 * Plain links, so each view has its own address and opens in a new tab.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";

export function BoardTabs({ boardId, scrum }: { boardId: string; scrum: boolean }) {
  const pathname = usePathname();
  const base = `/board/${boardId}`;
  const tabs = [
    { href: base, label: "Board" },
    { href: `${base}/list`, label: "List" },
    { href: `${base}/backlog`, label: "Backlog" },
    ...(scrum ? [{ href: `${base}/reports`, label: "Reports" }] : []),
  ];
  return (
    <nav aria-label="Board views" className="flex items-center gap-1 -mb-3 overflow-x-auto">
      {tabs.map((t) => {
        const active = t.href === base ? pathname === base : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`relative px-2.5 pb-2.5 pt-1 text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-t-md ${
              active ? "text-foreground font-medium" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
            {active && <span aria-hidden="true" className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary" />}
          </Link>
        );
      })}
    </nav>
  );
}
