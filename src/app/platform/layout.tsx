import type { Metadata } from "next";
import Link from "next/link";
import { ThemeProvider } from "@/components/shared/ThemeProvider";
import { requirePlatformAdmin } from "@/server/platform/guard";

export const metadata: Metadata = { title: "IFlow staff console", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const session = await requirePlatformAdmin();
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      <div className="min-h-[100dvh] bg-background text-foreground">
        <header className="border-b border-surface-border bg-surface-base">
          <div className="max-w-6xl mx-auto px-5 h-14 flex items-center gap-6">
            <Link href="/platform" className="flex items-center gap-2">
              <img src="/logo-large.png" alt="" className="h-5 w-auto" />
              <span className="text-[14px] font-semibold">IFlow</span>
              <span className="text-[11px] font-medium px-1.5 h-5 inline-flex items-center rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400">
                Staff
              </span>
            </Link>
            <nav className="flex items-center gap-4 text-[13px] text-muted-foreground">
              <Link href="/platform" className="hover:text-foreground">
                Workspaces
              </Link>
              <Link href="/platform/leads" className="hover:text-foreground">
                Sales leads
              </Link>
            </nav>
            <div className="ml-auto flex items-center gap-4 text-[12.5px] text-muted-foreground">
              <span className="hidden sm:inline">{session.user.displayName}</span>
              <Link href="/overview" className="hover:text-foreground">
                Back to app
              </Link>
            </div>
          </div>
        </header>
        <main className="max-w-6xl mx-auto px-5 py-8">{children}</main>
      </div>
    </ThemeProvider>
  );
}
