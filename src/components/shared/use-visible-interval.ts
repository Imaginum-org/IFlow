"use client";

import { useEffect, useRef } from "react";
import { isDesktopApp } from "@/lib/desktop/bridge";

/**
 * Calls `fn` now, then every `ms` while the tab is visible. Hidden tabs don't poll;
 * coming back to the tab refreshes once straight away. Pass `enabled: false` to stop.
 * `desktopHiddenMs`: in IFlow for Windows, keep calling this often while the window is closed or
 * minimised, for what turns into a Windows notification.
 */
export function useVisibleInterval(fn: () => void, ms: number, { enabled = true, desktopHiddenMs }: { enabled?: boolean; desktopHiddenMs?: number } = {}) {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!enabled) return;
    const run = () => {
      if (document.visibilityState === "visible") fnRef.current();
    };
    run();
    const id = setInterval(run, ms);
    const hidden =
      desktopHiddenMs && isDesktopApp()
        ? setInterval(() => document.visibilityState !== "visible" && fnRef.current(), desktopHiddenMs)
        : undefined;
    if (hidden && document.visibilityState !== "visible") fnRef.current(); // started with Windows, no window yet
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(id);
      clearInterval(hidden);
      document.removeEventListener("visibilitychange", run);
    };
  }, [ms, enabled, desktopHiddenMs]);
}
