"use client";

/**
 * "What's new" inside IFlow: every release with what is new, better and fixed, and the guide that
 * explains it. Opened from the Help menu, the version in the sidebar, or OPEN_WHATS_NEW_EVENT.
 * Loaded only when someone opens it (HelpMenu.tsx).
 */
import { useState } from "react";
import { BookOpen, ChevronDown } from "lucide-react";
import { Dialog } from "@/components/ui";
import { findArticle, helpHref } from "@/lib/help/articles";
import { RELEASES, releaseParts, type Release } from "@/lib/releases";
import { APP_VERSION } from "@/lib/version";
import { cn } from "@/lib/utils";

const TONE = {
  new: "bg-marker text-marker-ink",
  better: "bg-primary/10 text-primary",
  fixed: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
} as const;

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function ReleaseNotes({ release }: { release: Release }) {
  return (
    <dl className="space-y-4">
      {releaseParts(release).map((part) => (
        <div key={part.kind} className="grid sm:grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-2">
          <dt className={cn("justify-self-start self-start rounded-md px-2 py-0.5 text-xs font-semibold", TONE[part.kind])}>{part.label}</dt>
          <dd>
            <ul className="space-y-3">
              {part.changes.map((c) => {
                const doc = c.doc && findArticle(c.doc);
                return (
                  <li key={c.text} className="text-sm leading-relaxed text-foreground">
                    {c.text}
                    {doc && (
                      <a href={helpHref(doc.slug)} target="_blank" rel="noopener" className="mt-0.5 flex w-fit items-center gap-1.5 font-medium text-primary hover:underline underline-offset-4 rounded focus-visible:outline-none focus-visible:shadow-focus">
                        <BookOpen size={13} className="shrink-0" aria-hidden="true" />
                        {doc.title}
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function WhatsNew({ onClose }: { onClose: () => void }) {
  const [newest, ...older] = RELEASES;
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Dialog
      size="lg"
      title="What’s new in IFlow"
      description={`You’re using version ${APP_VERSION}. New versions arrive by themselves.`}
      onClose={onClose}
      footer={
        <a href="/whats-new" target="_blank" rel="noopener" className="mr-auto text-sm font-medium text-primary hover:underline underline-offset-4 rounded focus-visible:outline-none focus-visible:shadow-focus">
          See all releases on one page
        </a>
      }
    >
      <section aria-labelledby="release-newest">
        <p className="text-xs text-muted-foreground tabular-nums">
          {newest!.version}, {day.format(new Date(newest!.date))}
        </p>
        <h3 id="release-newest" className="text-display text-[20px] !leading-snug text-foreground mt-0.5 mb-4">
          {newest!.title}
        </h3>
        <ReleaseNotes release={newest!} />
      </section>
      <h3 className="mt-7 mb-1 text-sm font-semibold text-foreground">Earlier releases</h3>
      <ul className="divide-y divide-surface-border border-y border-surface-border">
        {older.map((r) => {
          const isOpen = open === r.version;
          return (
            <li key={r.version}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : r.version)}
                className="flex w-full items-center gap-3 py-2.5 text-left text-sm rounded-md hover:bg-surface-hover/60 focus-visible:outline-none focus-visible:shadow-focus"
              >
                <span className="w-11 shrink-0 tabular-nums text-muted-foreground">{r.version}</span>
                <span className="min-w-0 flex-1 font-medium text-foreground">{r.title}</span>
                <time dateTime={r.date} className="hidden sm:block shrink-0 text-xs text-muted-foreground">
                  {day.format(new Date(r.date))}
                </time>
                <ChevronDown size={15} className={cn("shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
              </button>
              {isOpen && (
                <div className="pt-1 pb-5 sm:pl-14">
                  <ReleaseNotes release={r} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
