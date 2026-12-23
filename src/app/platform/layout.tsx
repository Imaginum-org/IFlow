import type { Metadata } from "next";
import Link from "next/link";
import { LogoMark } from "@/components/shared/LogoMark";
import { requirePlatformAdmin } from "@/server/platform/guard";

export const metadata: Metadata = { title: "IFlow staff console", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const session = await requirePlatformAdmin();
  return (
    <div className="platform-surface min-h-[100dvh] bg-background text-foreground">
        <header className="chrome bg-[hsl(var(--chrome))] text-foreground">
          <div className="max-w-6xl mx-auto px-4 sm:px-5 h-14 flex items-center gap-4 sm:gap-6">
            <Link href="/platform" aria-label="IFlow staff console" className="flex items-center gap-2 shrink-0">
              <LogoMark className="h-5 w-auto" />
              <span className="hidden sm:inline text-base font-semibold">IFlow</span>
              <span className="text-2xs font-medium px-1.5 h-5 inline-flex items-center rounded-md bg-marker text-marker-ink">
                Staff
              </span>
            </Link>
            <nav className="flex items-center gap-3 sm:gap-4 min-w-0 overflow-x-auto no-scrollbar whitespace-nowrap text-sm text-muted-foreground">
              <Link href="/platform" className="hover:text-foreground">
                Workspaces
              </Link>
              <Link href="/platform/leads" className="hover:text-foreground">
                Sales leads
              </Link>
            </nav>
            <div className="ml-auto flex items-center gap-4 shrink-0 whitespace-nowrap text-sm text-muted-foreground">
              <span className="hidden sm:inline">{session.user.displayName}</span>
              <Link href="/overview" className="hover:text-foreground">
                <span className="sm:hidden">App</span>
                <span className="hidden sm:inline">Back to app</span>
              </Link>
            </div>
          </div>
        </header>
        <main className="max-w-6xl mx-auto px-5 py-8">{children}</main>
    </div>
  );
}
