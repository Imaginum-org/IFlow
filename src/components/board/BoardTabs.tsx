"use client";

/**
 * The views of one board, in Jira's order. Plain links, so each view has its own address and
 * opens in a new tab.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function BoardTabs({ boardId, scrum }: { boardId: string; scrum: boolean }) {
  const pathname = usePathname();
  const base = `/board/${boardId}`;
  const tabs = [
    { href: `${base}/summary`, label: "Summary" },
    { href: `${base}/timeline`, label: "Timeline" },
    { href: `${base}/backlog`, label: "Backlog" },
    { href: base, label: "Board" },
    { href: `${base}/list`, label: "List" },
    { href: `${base}/calendar`, label: "Calendar" },
    { href: `${base}/docs`, label: "Docs" },
    { href: `${base}/releases`, label: "Releases" },
    ...(scrum ? [{ href: `${base}/reports`, label: "Reports" }] : []),
  ];
  return (
    <nav aria-label="Board views" className="mt-3 flex items-center gap-5 border-b border-surface-border overflow-x-auto no-scrollbar">
      {tabs.map((t) => {
        const active = t.href === base ? pathname === base : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative pb-2.5 pt-1 text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-t-md",
              active ? "text-primary font-medium" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t.label}
            <span
              aria-hidden="true"
              className={cn(
                "absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-primary transition-transform duration-200 origin-center",
                active ? "scale-x-100" : "scale-x-0"
              )}
            />
          </Link>
        );
      })}
    </nav>
  );
}
