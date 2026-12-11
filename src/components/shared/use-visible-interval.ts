"use client";

import { useEffect, useRef } from "react";

/**
 * Calls `fn` now, then every `ms` while the tab is visible. Hidden tabs don't poll;
 * coming back to the tab refreshes once straight away. Pass `enabled: false` to stop.
 */
export function useVisibleInterval(fn: () => void, ms: number, enabled = true) {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!enabled) return;
    const run = () => {
      if (document.visibilityState === "visible") fnRef.current();
    };
    run();
    const id = setInterval(run, ms);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", run);
    };
  }, [ms, enabled]);
}
