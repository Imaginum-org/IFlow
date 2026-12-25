"use client";

/**
 * Global keyboard shortcuts (Jira style): "?" shows them all, "/" opens search, and "g" then a
 * letter goes to a page. "c" (create) lives with the create dialog; issue keys with the panel.
 * Nothing fires while someone types or while a dialog is open.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog, Kbd, hasOpenOverlay, overlayDepth } from "@/components/ui";
import { GO_TO, GO_WINDOW_MS, isPlainKey, isTyping, shortcutGroups } from "@/lib/shortcuts";
import { canSeeNavItem } from "./nav-config";
import { useViewer } from "./ViewerContext";

/** Dispatch on window to open the shortcut help from anywhere (e.g. a menu item). */
export const OPEN_SHORTCUTS_EVENT = "iflow:open-shortcuts";

export function KeyboardShortcuts({ onOpenSearch }: { onOpenSearch: () => void }) {
  const router = useRouter();
  const [helpOpen, setHelpOpen] = useState(false);
  const goPending = useRef<number | null>(null);
  const [goHint, setGoHint] = useState(false);
  const viewer = useViewer();
  // Only places this person can open.
  const goTo = useMemo(() => Object.fromEntries(Object.entries(GO_TO).filter(([, to]) => canSeeNavItem(to, viewer))), [viewer]);

  useEffect(() => {
    const clearGo = () => {
      if (goPending.current) window.clearTimeout(goPending.current);
      goPending.current = null;
      setGoHint(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isPlainKey(e) || isTyping(e.target)) return;
      // "?" works over the issue panel too; everything else waits for dialogs to close.
      // "?" is Shift + "/" on most layouts; some keyboards report it as "/" with Shift.
      if (e.key === "?" || (e.key === "/" && e.shiftKey)) {
        if (overlayDepth() > 1) return;
        e.preventDefault();
        setHelpOpen(true);
        return;
      }
      if (hasOpenOverlay()) return;
      if (goPending.current) {
        const target = goTo[e.key.toLowerCase()];
        clearGo();
        if (target) {
          e.preventDefault();
          router.push(target.href);
        }
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        onOpenSearch();
      } else if (e.key === "g" || e.key === "G") {
        goPending.current = window.setTimeout(clearGo, GO_WINDOW_MS);
        setGoHint(true);
      }
    };
    const onOpen = () => setHelpOpen(true);
    document.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SHORTCUTS_EVENT, onOpen);
    return () => {
      clearGo();
      document.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_SHORTCUTS_EVENT, onOpen);
    };
  }, [router, onOpenSearch, goTo]);

  return (
    <>
      {goHint && (
        <div role="status" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-palette px-3 py-2 rounded-lg bg-foreground text-background text-sm shadow-lg flex items-center gap-2 animate-fade-in">
          <span>Go to…</span>
          <span className="text-background/70 text-xs">
            {Object.entries(goTo)
              .map(([k, v]) => `${k.toUpperCase()} ${v.label}`)
              .join(" · ")}
          </span>
        </div>
      )}
      {helpOpen && (
        <Dialog title="Keyboard shortcuts" description="Single keys work when you're not typing in a field." size="lg" onClose={() => setHelpOpen(false)}>
          <div className="grid sm:grid-cols-2 gap-x-8 gap-y-6">
            {shortcutGroups(goTo).map((g) => (
              <section key={g.title}>
                <h3 className="text-sm font-semibold text-foreground mb-2">{g.title}</h3>
                <ul className="divide-y divide-surface-border/70">
                  {g.items.map((it) => (
                    <li key={it.label} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="text-foreground">{it.label}</span>
                      <span className="flex items-center gap-1 shrink-0">
                        {it.keys.map((k, i) => (
                          <span key={k + i} className="flex items-center gap-1">
                            {i > 0 && g.title === "Go to" && <span className="text-2xs text-muted-foreground">then</span>}
                            <Kbd>{k}</Kbd>
                          </span>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
}
