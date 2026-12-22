"use client";

import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { ThemeProvider, useTheme } from "next-themes";

const Toaster = dynamic(() => import("sonner").then((m) => m.Toaster), { ssr: false });

/** Every theme the app can show. forest/sunset are legacy aliases kept for stored preferences. */
export const THEMES = ["light", "dark", "ocean", "dracula", "monokai", "onedark", "forest", "sunset"];

/**
 * Public website and auth routes: always shown light, whatever theme the visitor picked in the
 * app. forcedTheme doesn't overwrite the saved preference, so the app keeps its own theme.
 * Every other route (the product, the staff console) follows the user's preference.
 */
const MARKETING_PATHS = new Set(["/", "/welcome-back", "/features", "/pricing", "/security", "/contact", "/terms", "/privacy"]);
/** Exact paths, plus prefixes that end in "/" (the invite link carries a token). */
const AUTH_PATHS = ["/login", "/signup", "/forgot-password", "/reset-password", "/verify-email", "/change-password", "/invite/"];
const SITE_THEME = "light";

const isSitePath = (p: string) =>
  MARKETING_PATHS.has(p) || AUTH_PATHS.some((a) => (a.endsWith("/") ? p.startsWith(a) : p === a));

/** Toasts follow the app: light theme → light toasts, every other theme → dark toasts. */
function ThemedToaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      theme={resolvedTheme === "light" ? "light" : "dark"}
      position="bottom-right"
      richColors
      closeButton
      mobileOffset={{ bottom: "calc(4.25rem + env(safe-area-inset-bottom))" }}
    />
  );
}

/**
 * The one provider tree for the whole app (website, auth, product, staff console).
 * Nested next-themes providers are no-ops, so layouts must not add their own.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const forcedTheme = isSitePath(pathname) ? SITE_THEME : undefined;

  return (
    <ThemeProvider
      attribute="class"
      // Light (IFlow Paper) matches the website, so signing in doesn't feel like a different
      // product. Anyone who picked a theme keeps it: the choice is stored in the browser.
      defaultTheme="light"
      themes={THEMES}
      forcedTheme={forcedTheme}
      disableTransitionOnChange
      // color-scheme is set per theme class in globals.css (next-themes only knows light/dark).
      enableColorScheme={false}
    >
      {children}
      <ThemedToaster />
    </ThemeProvider>
  );
}
