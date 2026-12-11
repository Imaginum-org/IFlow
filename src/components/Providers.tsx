"use client";

import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { ThemeProvider, useTheme } from "next-themes";

const Toaster = dynamic(() => import("sonner").then((m) => m.Toaster), { ssr: false });

/** Every theme the app can show. forest/sunset are legacy aliases kept for stored preferences. */
export const THEMES = ["light", "dark", "ocean", "dracula", "monokai", "onedark", "forest", "sunset"];

/** Public website routes: shown in the brand theme, not the visitor's in-app theme. */
const MARKETING_PATHS = new Set(["/", "/features", "/pricing", "/security", "/contact", "/terms", "/privacy"]);
const MARKETING_THEME = "dark";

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
  const forcedTheme = MARKETING_PATHS.has(pathname) ? MARKETING_THEME : undefined;

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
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
