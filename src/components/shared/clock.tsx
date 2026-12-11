"use client";

import { createContext, useContext, useSyncExternalStore } from "react";

/**
 * A hydration-safe clock for time-dependent text ("5m ago", overdue colours,
 * "3 online").
 *
 * Why: anything computed from `Date.now()` during render is evaluated twice,
 * once on the server and once in the browser while hydrating, a second or two
 * later. When a minute (or the 5-minute "online" window) rolls over in between,
 * the text differs and React throws "Hydration failed because the server
 * rendered text didn't match the client". Locale and time-zone formatting has
 * the same problem when the server and the browser disagree on them.
 *
 * How: the (app) layout passes the server's render time and time zone down
 * through <ServerClockProvider>. While hydrating, `useClock()` returns exactly
 * those values, so the browser reproduces the server's HTML byte for byte.
 * Right after hydration it switches to the real clock and the browser's time
 * zone, and from then on ticks once a minute. Components that mount later
 * (client navigation, opening a panel) read the real clock straight away.
 * Outside the provider (website, auth pages) the hydration value is `null`:
 * callers render a neutral placeholder until the browser takes over.
 */

type ServerClock = { now: number; timeZone: string };

const ServerClockContext = createContext<ServerClock | null>(null);

export function ServerClockProvider({ now, timeZone, children }: ServerClock & { children: React.ReactNode }) {
  return <ServerClockContext.Provider value={{ now, timeZone }}>{children}</ServerClockContext.Provider>;
}

const TICK_MS = 60_000;
let current = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  if (!timer) {
    timer = setInterval(() => {
      current = Date.now();
      listeners.forEach((l) => l());
    }, TICK_MS);
  }
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

// Refreshed lazily when stale, so a component mounting after a quiet spell
// doesn't read an old time; consecutive calls return the same value, as
// useSyncExternalStore requires.
function getSnapshot() {
  const t = Date.now();
  if (t - current >= TICK_MS) current = t;
  return current;
}

const getServerSnapshot = () => null;

export type Clock = {
  now: number;
  /** Fixed while hydrating (the server's zone); undefined afterwards = the browser's own zone. */
  timeZone: string | undefined;
};

/** `null` only while hydrating outside <ServerClockProvider>: render something time-independent. */
export function useClock(): Clock | null {
  const server = useContext(ServerClockContext);
  const live = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (live !== null) return { now: live, timeZone: undefined };
  return server ? { now: server.now, timeZone: server.timeZone } : null;
}

/** "Dec 9" in a fixed locale, so the server and browser agree. */
export function formatShortDate(d: Date, timeZone: string | undefined) {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone });
}

/** Compact relative label: "just now", "12m ago", "3h ago", "yesterday", "4d ago", then "Dec 9, 2026". */
export function relativeLabel(d: Date, now: number, timeZone: string | undefined) {
  const diffSecs = Math.floor((now - d.getTime()) / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffSecs < 60) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone });
}
