"use client";

import { relativeLabel, useClock } from "./clock";

interface RelativeTimeProps {
  date: Date | string;
  className?: string;
}

/**
 * "12m ago" that hydrates cleanly: the label is computed from useClock(), which
 * replays the server's render time while hydrating (see ./clock). The full
 * date tooltip depends on the browser's locale and zone, so it's added after
 * hydration only.
 */
export function RelativeTime({ date, className = "" }: RelativeTimeProps) {
  const clock = useClock();
  const d = typeof date === "string" ? new Date(date) : date;
  const valid = !Number.isNaN(d.getTime());
  const hydrated = clock !== null && clock.timeZone === undefined;

  return (
    <time
      dateTime={valid ? d.toISOString() : undefined}
      className={`tabular-nums text-xs text-muted-foreground ${className}`}
      title={valid && hydrated ? d.toLocaleString() : undefined}
    >
      {valid && clock ? relativeLabel(d, clock.now, clock.timeZone) : ""}
    </time>
  );
}
