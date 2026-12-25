import Link from "next/link";
import { Mark } from "@/components/sketch";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "home", href: "/admin", label: "Workspace and people" },
  { key: "tools", href: "/admin/tools", label: "Tools and access" },
  { key: "audit", href: "/admin/audit", label: "Audit log" },
] as const;

/** Title, actions and tabs shared by the Admin pages. */
export function AdminHeader({ active, children }: { active: (typeof TABS)[number]["key"]; children?: React.ReactNode }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 min-h-9">
        <h1 className="page-title mr-auto">Admin</h1>
        {children}
      </div>
      <nav aria-label="Admin sections" className="mt-3 flex items-center gap-5 border-b border-surface-border overflow-x-auto overflow-y-hidden no-scrollbar">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            aria-current={t.key === active ? "page" : undefined}
            className={cn(
              "relative pb-2.5 pt-1 text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-t-md",
              t.key === active ? "text-foreground font-semibold" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {t.key === active && <Mark name="underline" draw stretch className="sk-tab" />}
          </Link>
        ))}
      </nav>
    </div>
  );
}
