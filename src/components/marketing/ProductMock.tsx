/**
 * Static, CSS-only picture of the IFlow app for the website: a board with a
 * sidebar, in the product's own theme tokens (so it follows light/dark).
 * Decorative: hidden from screen readers.
 */
const COLS = [
  {
    name: "To Do",
    fill: 0,
    cards: [
      { id: "WEB-41", title: "Pricing page copy", tag: "Content", tagTone: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400", who: "#EC6A52" },
      { id: "WEB-44", title: "Invite flow emails", tag: "Feature", tagTone: "bg-primary/12 text-primary", who: "#5B5FEF" },
    ],
  },
  {
    name: "In Progress",
    fill: 0.5,
    cards: [
      { id: "WEB-38", title: "Checkout · payment step", tag: "Feature", tagTone: "bg-primary/12 text-primary", who: "#1EAE7C", progress: 0.6 },
      { id: "WEB-36", title: "Fix Safari date picker", tag: "Bug", tagTone: "bg-red-500/12 text-red-500", who: "#D9713C" },
    ],
  },
  {
    name: "In Review",
    fill: 0.75,
    cards: [{ id: "WEB-33", title: "Onboarding checklist", tag: "Design", tagTone: "bg-purple-500/12 text-purple-500", who: "#9B59B6", progress: 0.9 }],
  },
  {
    name: "Done",
    fill: 1,
    cards: [
      { id: "WEB-29", title: "Team wiki templates", tag: "Content", tagTone: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400", who: "#5B5FEF" },
      { id: "WEB-27", title: "Audit log export", tag: "Feature", tagTone: "bg-primary/12 text-primary", who: "#EC6A52" },
    ],
  },
];

function Ring({ fill }: { fill: number }) {
  const r = 5;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 14 14" className="w-3.5 h-3.5 shrink-0">
      <circle cx="7" cy="7" r={r} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth="1.5" strokeDasharray={fill === 0 ? "2 2" : undefined} />
      {fill > 0 && (
        <circle cx="7" cy="7" r={r} fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={`${c * fill} ${c}`} transform="rotate(-90 7 7)" />
      )}
    </svg>
  );
}

export function ProductMock() {
  return (
    <div aria-hidden="true" className="rounded-2xl border border-surface-border bg-surface-elevated shadow-2xl overflow-hidden select-none">
      {/* Window bar */}
      <div className="h-9 flex items-center gap-1.5 px-4 border-b border-surface-border bg-surface-base">
        <span className="w-2.5 h-2.5 rounded-full bg-red-400/70" />
        <span className="w-2.5 h-2.5 rounded-full bg-amber-400/70" />
        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/70" />
        <span className="ml-4 text-[11px] text-muted-foreground font-mono">app · Website relaunch / Engineering</span>
      </div>
      <div className="flex min-h-[340px]">
        {/* Sidebar */}
        <div className="hidden sm:flex w-44 shrink-0 flex-col gap-0.5 border-r border-surface-border bg-surface-base p-3 text-[12px]">
          <div className="flex items-center gap-2 px-2 h-7 mb-2">
            <span className="w-5 h-5 rounded-md bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">A</span>
            <span className="font-semibold">Acme</span>
          </div>
          {["Overview", "My Tasks", "Page Tracker", "Meetings", "Wiki", "People"].map((n, i) => (
            <div key={n} className={`px-2 h-7 flex items-center rounded-md ${i === 1 ? "" : "text-muted-foreground"}`}>
              {n}
            </div>
          ))}
          <div className="mt-3 px-2 text-[10.5px] uppercase tracking-wide text-muted-foreground/70">Boards</div>
          {["Engineering", "Design", "Marketing"].map((n, i) => (
            <div key={n} className={`px-2 h-7 flex items-center rounded-md ${i === 0 ? "bg-surface-hover font-medium" : "text-muted-foreground"}`}>
              {n}
            </div>
          ))}
        </div>
        {/* Board */}
        <div className="flex-1 min-w-0 p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="text-[14px] font-semibold">Engineering</div>
              <div className="text-[11px] text-muted-foreground">Sprint 14 · 38% done</div>
            </div>
            <div className="flex -space-x-1.5">
              {["#5B5FEF", "#EC6A52", "#1EAE7C", "#D9713C"].map((c) => (
                <span key={c} className="w-6 h-6 rounded-full border-2 border-surface-elevated" style={{ background: c }} />
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {COLS.map((col) => (
              <div key={col.name} className="rounded-xl bg-foreground/[0.03] p-2 min-w-0">
                <div className="flex items-center gap-1.5 px-1 h-6 text-[11.5px] font-medium">
                  <span className={col.fill === 1 ? "text-emerald-500" : col.fill > 0.6 ? "text-primary" : col.fill > 0 ? "text-amber-500" : "text-muted-foreground"}>
                    <Ring fill={col.fill} />
                  </span>
                  {col.name}
                  <span className="text-muted-foreground font-normal">{col.cards.length}</span>
                </div>
                <div className="mt-1.5 space-y-1.5">
                  {col.cards.map((card) => (
                    <div key={card.id} className="rounded-lg border border-surface-border bg-surface-elevated p-2.5 shadow-sm">
                      <div className="text-[10px] font-mono text-muted-foreground">{card.id}</div>
                      <div className="text-[11.5px] font-medium leading-snug mt-0.5 truncate">{card.title}</div>
                      {"progress" in card && card.progress !== undefined && (
                        <div className="mt-2 h-1 rounded-full bg-foreground/10 overflow-hidden">
                          <div className="h-full bg-primary rounded-full" style={{ width: `${card.progress * 100}%` }} />
                        </div>
                      )}
                      <div className="flex items-center justify-between mt-2">
                        <span className={`text-[9.5px] font-medium px-1.5 h-4 inline-flex items-center rounded ${card.tagTone}`}>{card.tag}</span>
                        <span className="w-4 h-4 rounded-full" style={{ background: card.who }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
