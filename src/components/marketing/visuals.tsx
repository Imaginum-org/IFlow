import { Panel } from "./blocks";

/** Decorative product vignettes for the website. Static, theme-token driven. */

const Avatar = ({ c, label }: { c: string; label: string }) => (
  <span className="w-6 h-6 rounded-full text-[9.5px] font-semibold text-white flex items-center justify-center shrink-0" style={{ background: c }}>
    {label}
  </span>
);

export function PageTrackerVisual() {
  const stages = [
    { name: "Design", who: ["#EC6A52", "AK"], state: "Approved", tone: "text-emerald-600 dark:text-emerald-400", done: true },
    { name: "Development", who: ["#5B5FEF", "RS"], state: "In review", tone: "text-primary", done: false },
    { name: "Testing", who: ["#1EAE7C", "MJ"], state: "Up next", tone: "text-muted-foreground", done: false },
  ] as const;
  return (
    <Panel className="p-0 overflow-hidden">
      <div className="flex items-center justify-between px-5 h-12 border-b border-surface-border">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-[11.5px] font-mono text-muted-foreground">PG-214</span>
          <span className="text-[13.5px] font-semibold truncate">Checkout · payment step</span>
        </div>
        <span className="text-[11px] font-medium px-1.5 h-5 inline-flex items-center rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400">In progress</span>
      </div>
      <div className="grid grid-cols-3 divide-x divide-surface-border">
        {stages.map((s) => (
          <div key={s.name} className="px-4 py-4">
            <div className="text-[12.5px] font-medium">{s.name}</div>
            <div className="flex items-center gap-2 mt-3">
              <Avatar c={s.who[0]} label={s.who[1]} />
              <span className={`text-[12px] ${s.tone}`}>{s.state}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-surface-border px-5 py-3 space-y-2 text-[12px]">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Test cases</span>
          <span className="font-medium tabular-nums">18 / 24 passed</span>
        </div>
        <div className="h-1.5 rounded-full bg-foreground/10 overflow-hidden">
          <div className="h-full w-3/4 bg-emerald-500 rounded-full" />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Open bugs</span>
          <span className="font-medium text-red-500">2 blocking</span>
        </div>
      </div>
    </Panel>
  );
}

export function UpdatesVisual() {
  return (
    <Panel className="space-y-4">
      <div className="flex items-start gap-3">
        <Avatar c="#5B5FEF" label="RS" />
        <div className="min-w-0">
          <div className="text-[12.5px]">
            <b className="font-semibold">Rahul</b> <span className="text-muted-foreground">commented on WEB-38 · 2m</span>
          </div>
          <p className="text-[13px] mt-1 leading-relaxed">
            Payment step is ready. <span className="text-primary font-medium">@Meera</span> can you run the card tests before Thursday&apos;s release?
          </p>
        </div>
      </div>
      <div className="flex items-start gap-3 pl-9">
        <Avatar c="#1EAE7C" label="MJ" />
        <div className="text-[13px] leading-relaxed">
          <b className="font-semibold text-[12.5px]">Meera</b>
          <p className="mt-0.5">On it. Moved to <span className="px-1.5 rounded bg-primary/10 text-primary text-[12px] font-medium">In Review</span></p>
        </div>
      </div>
      <div className="rounded-xl border border-surface-border bg-surface-base px-3.5 py-2.5 flex items-center gap-3 text-[12.5px]">
        <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
        <span className="min-w-0 truncate">
          <b className="font-semibold">You were mentioned</b> <span className="text-muted-foreground">· WEB-38 Checkout · payment step</span>
        </span>
      </div>
    </Panel>
  );
}

export function MeetingsVisual() {
  const people = [
    { c: "#5B5FEF", l: "RS", n: "Rahul", s: "Joined 10:01", ok: true },
    { c: "#1EAE7C", l: "MJ", n: "Meera", s: "Joined 10:03", ok: true },
    { c: "#EC6A52", l: "AK", n: "Anika", s: "Missed", ok: false },
  ];
  return (
    <Panel className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[14px] font-semibold">Sprint planning</div>
          <div className="text-[12px] text-muted-foreground mt-0.5">Tue · 10:00–10:30 · Google Meet</div>
        </div>
        <span className="text-[11px] font-medium px-1.5 h-5 inline-flex items-center rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">Synced</span>
      </div>
      <ul className="divide-y divide-surface-border rounded-xl border border-surface-border">
        {people.map((p) => (
          <li key={p.n} className="flex items-center gap-3 px-3 py-2 text-[12.5px]">
            <Avatar c={p.c} label={p.l} />
            <span className="font-medium flex-1">{p.n}</span>
            <span className={p.ok ? "text-muted-foreground" : "text-red-500 font-medium"}>{p.s}</span>
          </li>
        ))}
      </ul>
      <div className="text-[12px] text-muted-foreground">Weekly · next on Tue 14 · attendance kept for every occurrence</div>
    </Panel>
  );
}

export function WikiVisual() {
  return (
    <Panel className="relative">
      <div className="text-[11.5px] text-muted-foreground">Wiki / Engineering</div>
      <div className="text-[18px] font-semibold mt-1">How we release</div>
      <div className="mt-4 space-y-2.5">
        <div className="h-2.5 rounded bg-foreground/10 w-11/12" />
        <div className="h-2.5 rounded bg-foreground/10 w-4/5" />
        <div className="relative h-2.5 rounded bg-foreground/10 w-3/5">
          <span className="absolute -right-1 -top-1.5 w-0.5 h-5 bg-[#EC6A52]" />
          <span className="absolute left-full -top-6 ml-0.5 text-[10px] font-medium text-white px-1.5 rounded bg-[#EC6A52]">Anika</span>
        </div>
        <div className="h-2.5 rounded bg-foreground/10 w-10/12" />
        <div className="relative h-2.5 rounded bg-primary/25 w-2/3">
          <span className="absolute left-1/2 -top-1.5 w-0.5 h-5 bg-primary" />
          <span className="absolute left-1/2 top-4 ml-0.5 text-[10px] font-medium text-primary-foreground px-1.5 rounded bg-primary">Rahul</span>
        </div>
      </div>
      <div className="mt-8 flex items-center gap-2 text-[12px] text-muted-foreground">
        <span className="w-2 h-2 rounded-full bg-emerald-500" /> 2 people editing · saved
      </div>
    </Panel>
  );
}

export function WorkloadVisual() {
  const rows = [
    { n: "Rahul", c: "#5B5FEF", open: 7, done: 12 },
    { n: "Meera", c: "#1EAE7C", open: 4, done: 15 },
    { n: "Anika", c: "#EC6A52", open: 9, done: 6 },
    { n: "Dev", c: "#D9713C", open: 3, done: 9 },
  ];
  const max = 16;
  return (
    <Panel className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-[14px] font-semibold">Team workload</div>
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-primary" /> Open</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-emerald-500" /> Done this month</span>
        </div>
      </div>
      {rows.map((r) => (
        <div key={r.n} className="flex items-center gap-3 text-[12.5px]">
          <span className="w-14 shrink-0">{r.n}</span>
          <div className="flex-1 flex flex-col gap-1">
            <div className="h-2 rounded-full bg-primary" style={{ width: `${(r.open / max) * 100}%` }} />
            <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${(r.done / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </Panel>
  );
}
