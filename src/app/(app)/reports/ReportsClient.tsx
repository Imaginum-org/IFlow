"use client";

import { PageHeader } from "@/components/ui/PageHeader";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart, Bar, Cell as CellFill, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList } from "recharts";
import { PriorityChip, Avatar } from "@/components/shared";
import { Segmented } from "@/components/ui";
import { SERIES_COLORS, SERIES_OTHER } from "@/components/ui/chart-colors";
import { ChartTable } from "@/components/ui/ChartTable";
import { REPORT_TOP_N, type ReportData } from "@/lib/dashboard/report";
import { topNWithOther } from "@/lib/dashboard/series";
import type { Ticket, User } from "@prisma/client";
import { ChevronLeft, ChevronRight } from "lucide-react";

type Person = Pick<User, "id" | "displayName" | "avatarColor">;

interface ReportsClientProps {
  stats: {
    createdCount: number;
    completedInRange: number;
    overdueCount: number;
    avgCycleTime: string;
  };
  overdueTickets: (Ticket & {
    assignee: Pick<User, "id" | "displayName" | "avatarColor"> | null;
  })[];
  /** Server aggregates (BE-30). When present, the charts read only this. */
  report?: ReportData;
  /** Legacy shapes, used only until the page passes `report`. */
  velocityData?: Record<string, string | number>[];
  workloadData?: { name: string; value: number; fill?: string }[];
  /** null: the person may not see the company's spending. */
  budgetData: { name: string; spend: number }[] | null;
  users: Person[];
  currentRange: string;
}

/** Builds the report shape from the legacy props (top 8 + Other done here). */
function legacyReport(velocityData: Record<string, string | number>[], workloadData: { name: string; value: number }[], users: Person[]): ReportData {
  const buckets = velocityData.map((r) => ({ key: String(r.name), label: String(r.name) }));
  const all = users.map((u) => {
    const values = velocityData.map((r) => Number(r[u.displayName] ?? 0));
    return { ...u, values, total: values.reduce((a, b) => a + b, 0) };
  });
  const { top, other } = topNWithOther(all, REPORT_TOP_N);
  const byName = new Map(users.map((u) => [u.displayName, u]));
  const wlAll = workloadData
    .map((w) => {
      const u = byName.get(w.name);
      return { id: u?.id ?? w.name, displayName: w.name, avatarColor: u?.avatarColor ?? "", open: w.value, total: w.value };
    })
    .filter((w) => w.open > 0);
  const wl = topNWithOther(wlAll, REPORT_TOP_N);
  return {
    buckets,
    team: buckets.map((_, i) => all.reduce((s, p) => s + p.values[i], 0)),
    people: top,
    other,
    workload: wl.top.map(({ total: _t, ...w }) => w),
    workloadOther: wl.other ? { open: wl.other.total, count: wl.other.count } : null,
    table: all.map((p) => ({ ...p, completed: p.total, open: wlAll.find((w) => w.id === p.id)?.open ?? 0, onTimeRate: null, avgCycleDays: null })),
  };
}

const TEAM = SERIES_COLORS[0];
const AXIS_TICK = { fill: "hsl(var(--muted-foreground))", fontSize: 12 };
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** One soft colour per summary tile, the same four as on Overview. */
const TILE_TINT = ["tile-petrol", "tile-mint", "tile-coral", "tile-marker"];

export function ReportsClient({
  stats,
  overdueTickets,
  report: serverReport,
  velocityData = [],
  workloadData = [],
  budgetData,
  users,
  currentRange,
}: ReportsClientProps) {
  const router = useRouter();
  const report = useMemo(
    () => serverReport ?? legacyReport(velocityData, workloadData, users),
    [serverReport, velocityData, workloadData, users]
  );

  const updateParam = (key: string, value: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set(key, value);
    router.push(url.pathname + url.search);
  };

  const daysOverdue = (dueDate: Date | string | null) => {
    if (!dueDate) return 0;
    const diff = new Date().getTime() - new Date(dueDate).getTime();
    return Math.floor(diff / (1000 * 60 * 60 * 24));
  };

  // RSC serializes Dates to strings — never call .getTime() on props directly.
  // Paginate the (max 50) overdue rows instead of a fake static footer.
  const sortedOverdue = useMemo(
    () =>
      [...overdueTickets].sort(
        (a, b) => new Date(a.dueDate ?? 0).getTime() - new Date(b.dueDate ?? 0).getTime()
      ),
    [overdueTickets]
  );
  const OVERDUE_PER_PAGE = 10;
  const [overduePage, setOverduePage] = useState(1);
  const overdueTotalPages = Math.max(1, Math.ceil(sortedOverdue.length / OVERDUE_PER_PAGE));
  const safeOverduePage = Math.min(overduePage, overdueTotalPages);
  const pagedOverdue = sortedOverdue.slice(
    (safeOverduePage - 1) * OVERDUE_PER_PAGE,
    safeOverduePage * OVERDUE_PER_PAGE
  );

  const rangeLabel = currentRange === "week" ? "Last 7 days" : "Last 4 weeks";
  const teamData = report.buckets.map((b, i) => ({ name: b.label, Completed: report.team[i] ?? 0 }));
  const teamTotal = report.team.reduce((a, b) => a + b, 0);

  // Ranked bars: top 8 people, then everyone else as one "Other" bar (grey, labelled).
  const peopleBars = [
    ...report.people.map((p) => ({ name: p.displayName, value: p.total, other: false })),
    ...(report.other ? [{ name: `${report.other.count} other${report.other.count === 1 ? "" : "s"}`, value: report.other.total, other: true }] : []),
  ];
  const workloadBars = [
    ...report.workload.map((w) => ({ name: w.displayName, value: w.open, other: false })),
    ...(report.workloadOther ? [{ name: `${report.workloadOther.count} other${report.workloadOther.count === 1 ? "" : "s"}`, value: report.workloadOther.open, other: true }] : []),
  ];
  const hasSpend = !!budgetData && budgetData.length > 0 && budgetData[budgetData.length - 1].spend > 0;

  const tiles = [
    { label: "Created", value: stats.createdCount, sub: "Issues opened in this period" },
    { label: "Completed", value: stats.completedInRange, sub: "Issues finished in this period" },
    { label: "Overdue now", value: stats.overdueCount, sub: "Open issues past their due date", alert: stats.overdueCount > 0 },
    { label: "Average cycle time", value: stats.avgCycleTime, sub: "From created to finished" },
  ];

  const tableRows = [...report.table].sort((a, b) => b.completed - a.completed || b.open - a.open || a.displayName.localeCompare(b.displayName));

  return (
    <div className="w-full px-4 sm:px-6 lg:px-10 py-6 max-w-[1440px] mx-auto animate-fade-in pb-24">
      <PageHeader sketch="chart" title="Reports" description="Counts use each issue’s finish date in your company’s time zone." className="mb-6">
        <Segmented
          aria-label="Date range"
          value={currentRange as "week" | "30d"}
          onChange={(v) => updateParam("range", v)}
          options={[
            { value: "week", label: "Last 7 days" },
            { value: "30d", label: "Last 4 weeks" },
          ]}
        />
      </PageHeader>

      {/* Summary tiles: the number is the point, so no chart */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-8">
        {tiles.map((t, i) => (
          <div key={t.label} className={`rounded-2xl px-5 py-4 min-w-0 ${TILE_TINT[i % TILE_TINT.length]}`}>
            <p className="text-sm font-semibold text-foreground">{t.label}</p>
            <p className={`text-display text-[34px] !leading-none tabular-nums mt-3 ${t.alert ? "text-danger" : "text-foreground"}`}>{t.value}</p>
            <p className="text-xs text-muted-foreground mt-2 truncate">{t.sub}</p>
          </div>
        ))}
      </div>

      {/* 1. Team throughput: one series, the team total */}
      <ChartCard title="Team throughput" hint={`Issues completed per ${currentRange === "week" ? "day" : "week"} · ${rangeLabel}`}>
        {teamTotal === 0 ? (
          <Empty>Nothing was completed in this period.</Empty>
        ) : (
          <>
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={teamData} margin={{ top: 20, right: 8, left: -12, bottom: 0 }} accessibilityLayer>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="name" tick={AXIS_TICK} axisLine={{ stroke: "var(--chart-axis)" }} tickLine={false} tickMargin={10} />
                  <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} tickMargin={8} />
                  <Tooltip cursor={{ fill: "hsl(var(--foreground) / 0.04)" }} content={<ValueTooltip unit="completed" />} />
                  <Bar dataKey="Completed" fill={TEAM} radius={[4, 4, 0, 0]} maxBarSize={36}>
                    <LabelList dataKey="Completed" position="top" fontSize={12} fill="hsl(var(--muted-foreground))" formatter={(v: number) => (v ? v : "")} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <ChartTable caption="Issues completed per interval" columns={["Interval", "Completed"]} rows={teamData.map((d) => [d.name, d.Completed])} />
          </>
        )}
      </ChartCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {/* 2. Who finished work: ranked, top 8 + Other */}
        <ChartCard title="Completed by person" hint={`Top ${REPORT_TOP_N}, the rest grouped`} className="mb-0">
          {peopleBars.every((b) => b.value === 0) ? (
            <Empty>No one finished assigned work in this period.</Empty>
          ) : (
            <RankedBars data={peopleBars} unit="completed" />
          )}
        </ChartCard>

        {/* 3. Open work now: ranked, top 8 + Other */}
        <ChartCard title="Open work by person" hint="Assigned issues not yet done" className="mb-0">
          {workloadBars.length === 0 ? <Empty>No one has open assigned work.</Empty> : <RankedBars data={workloadBars} unit="open" />}
        </ChartCard>
      </div>

      {/* 4. Everyone, as a table: the readable view at 50-100 people */}
      <ChartCard title="Team table" hint={`${tableRows.length} people · ${rangeLabel}`}>
        <div className="max-h-[420px] overflow-auto rounded-lg border border-surface-border">
          <table className="w-full text-sm min-w-[560px]">
            <caption className="sr-only">Completed, open, on-time rate and average cycle time per person</caption>
            <thead className="sticky top-0 bg-surface-elevated text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">Person</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Completed</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Open</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">On time</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Avg. cycle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {tableRows.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Avatar displayName={r.displayName} avatarColor={r.avatarColor} size="sm" />
                      <span className="truncate text-foreground">{r.displayName}</span>
                    </span>
                  </th>
                  <td className="px-4 py-2 text-right tabular-nums text-foreground">{r.completed}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-foreground">{r.open}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{r.onTimeRate === null ? "—" : `${r.onTimeRate}%`}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{r.avgCycleDays === null ? "—" : `${r.avgCycleDays}d`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>

      {/* 5. Spend: cumulative, one line */}
      {budgetData && <ChartCard title="Spend to date" hint={`Cumulative expenses · ${rangeLabel}`}>
        {!hasSpend ? (
          <Empty>No expenses logged in this period.</Empty>
        ) : (
          <>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={budgetData} margin={{ top: 10, right: 12, left: 4, bottom: 0 }} accessibilityLayer>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="name" tick={AXIS_TICK} axisLine={{ stroke: "var(--chart-axis)" }} tickLine={false} tickMargin={10} />
                  <YAxis tickFormatter={inr} tick={AXIS_TICK} axisLine={false} tickLine={false} tickMargin={8} width={72} />
                  <Tooltip cursor={{ stroke: "var(--chart-axis)", strokeWidth: 1 }} content={<ValueTooltip unit="spent so far" format={inr} />} />
                  <Line type="monotone" dataKey="spend" stroke={TEAM} strokeWidth={2} dot={false} isAnimationActive={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--background))" }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <ChartTable caption="Cumulative spend per interval" columns={["Interval", "Spent so far"]} rows={budgetData.map((d) => [d.name, inr(d.spend)])} />
          </>
        )}
      </ChartCard>}

      {/* Overdue tickets */}
      <div className="rounded-xl border border-surface-border shadow-sm overflow-hidden flex flex-col bg-surface-elevated">
        <div className="px-6 py-5 border-b border-surface-border flex items-center gap-3">
          <h2 className="text-md font-semibold text-foreground tracking-tight">
            Overdue tickets
          </h2>
          {overdueTickets.length > 0 && (
            <span className="text-sm text-red-500 font-semibold">{overdueTickets.length}</span>
          )}
        </div>
        
        {overdueTickets.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm font-medium text-muted-foreground">
            No overdue tickets — the team is on track.
          </div>
        ) : (
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-surface-border bg-surface-elevated">
                  <th className="px-6 py-4 text-xs font-medium text-muted-foreground">Title</th>
                  <th className="px-6 py-4 text-xs font-medium text-muted-foreground hidden sm:table-cell">Assignee</th>
                  <th className="px-6 py-4 text-xs font-medium text-muted-foreground">Days overdue</th>
                  <th className="px-6 py-4 text-xs font-medium text-muted-foreground hidden md:table-cell">Priority</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {pagedOverdue
                  .map((ticket) => (
                    <tr key={ticket.id} className="hover:bg-surface-hover transition-colors group">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <span className="w-1.5 h-8 rounded-full bg-red-500/70 flex-shrink-0" aria-hidden="true" />
                          <p className="text-base text-foreground font-semibold line-clamp-1">{ticket.title}</p>
                        </div>
                      </td>
                      <td className="px-6 py-4 hidden sm:table-cell">
                        {ticket.assignee ? (
                          <div className="flex items-center gap-2">
                            <Avatar
                              displayName={ticket.assignee.displayName}
                              avatarColor={ticket.assignee.avatarColor}
                              size="sm"
                            />
                            <span className="text-sm font-medium text-muted-foreground">{ticket.assignee.displayName}</span>
                          </div>
                        ) : (
                          <span className="text-sm font-medium text-muted-foreground">Unassigned</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-semibold text-sm text-red-500">
                          {daysOverdue(ticket.dueDate)}d
                        </span>
                      </td>
                      <td className="px-6 py-4 hidden md:table-cell">
                        <PriorityChip priority={ticket.priority} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
        
        {/* Pagination Footer */}
        {sortedOverdue.length > 0 && (
          <div className="px-6 py-4 border-t border-surface-border flex items-center justify-between bg-surface-elevated">
            <span className="text-xs font-medium text-muted-foreground">
              Showing {(safeOverduePage - 1) * OVERDUE_PER_PAGE + 1} to {Math.min(safeOverduePage * OVERDUE_PER_PAGE, sortedOverdue.length)} of {sortedOverdue.length} results
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setOverduePage((p) => Math.max(1, p - 1))}
                disabled={safeOverduePage === 1}
                aria-label="Previous overdue page"
                className="w-8 h-8 rounded-lg flex items-center justify-center border border-surface-border text-muted-foreground hover:bg-surface-hover hover:text-foreground transition-colors disabled:opacity-40"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="w-8 h-8 rounded-lg flex items-center justify-center border border-surface-border bg-primary/10 text-primary text-xs font-semibold transition-colors">
                {safeOverduePage}
              </span>
              <button
                onClick={() => setOverduePage((p) => Math.min(overdueTotalPages, p + 1))}
                disabled={safeOverduePage === overdueTotalPages}
                aria-label="Next overdue page"
                className="w-8 h-8 rounded-lg flex items-center justify-center border border-surface-border text-muted-foreground hover:bg-surface-hover hover:text-foreground transition-colors disabled:opacity-40"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
      
    </div>
  );
}

/* ── Building blocks ─────────────────────────────────────────────────────── */

function ChartCard({ title, hint, children, className = "mb-6" }: { title: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl p-5 bg-surface-elevated border border-surface-border shadow-card ${className}`}>
      <div className="mb-4">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="flex items-center justify-center h-40 text-sm text-muted-foreground">{children}</p>;
}

/**
 * Horizontal ranked bars with the value printed at the end of each bar. One measure,
 * so one colour; the "Other" group is grey. Names are axis labels, so colour never
 * carries identity.
 */
function RankedBars({ data, unit }: { data: { name: string; value: number; other: boolean }[]; unit: string }) {
  const height = Math.max(120, data.length * 32 + 16);
  return (
    <>
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 40, left: 0, bottom: 0 }} barCategoryGap={8} accessibilityLayer>
            <XAxis type="number" hide allowDecimals={false} />
            <YAxis
              type="category"
              dataKey="name"
              width={132}
              tick={{ ...AXIS_TICK, fill: "hsl(var(--foreground))" }}
              tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 17)}…` : v)}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip cursor={{ fill: "hsl(var(--foreground) / 0.04)" }} content={<ValueTooltip unit={unit} />} />
            <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
              {data.map((d) => (
                <CellFill key={d.name} fill={d.other ? SERIES_OTHER : TEAM} />
              ))}
              <LabelList dataKey="value" position="right" fontSize={12} fill="hsl(var(--muted-foreground))" />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartTable caption={`${unit} per person`} columns={["Person", unit[0].toUpperCase() + unit.slice(1)]} rows={data.map((d) => [d.name, d.value])} />
    </>
  );
}

function ValueTooltip({ active, payload, label, unit, format }: { active?: boolean; payload?: { value: number; payload: { name?: string } }[]; label?: string; unit: string; format?: (n: number) => string }) {
  if (!active || !payload?.length) return null;
  const v = payload[0].value;
  return (
    <div className="bg-popover rounded-lg shadow-pop px-3 py-2 text-xs">
      <p className="font-medium text-foreground">{label ?? payload[0].payload.name}</p>
      <p className="text-muted-foreground mt-0.5 tabular-nums">
        <span className="text-foreground font-medium">{format ? format(v) : v}</span> {unit}
      </p>
    </div>
  );
}
