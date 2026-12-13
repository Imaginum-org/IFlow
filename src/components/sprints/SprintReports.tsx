"use client";

/**
 * Sprint reports (W4): the chosen sprint's burndown (remaining work per day against a straight
 * guideline) and what happened to its scope, and the team's velocity over recent sprints.
 * Charts follow the Reports page: app series colours, one axis, hover tooltips, a table view.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, Segmented, Select, StatCard } from "@/components/ui";
import { ChartTable } from "@/components/ui/ChartTable";
import { SERIES_COLORS, SERIES_OTHER } from "@/components/ui/chart-colors";
import { dayLabels } from "@/lib/dashboard/series";
import type { BurndownPoint } from "@/lib/sprints/charts";

const REMAINING = SERIES_COLORS[0];
const GUIDE = SERIES_OTHER;
const AXIS_TICK = { fontSize: 12, fill: "hsl(var(--muted-foreground))" };

type Summary = { committed: number; completed: number; added: number; removed: number };
type Unit = "points" | "issues";

export type SprintReport = {
  sprint: { id: string; name: string; goal: string | null; state: string; startDate: string; endDate: string; completedAt: string | null };
  points: { burndown: BurndownPoint[]; summary: Summary };
  issues: { burndown: BurndownPoint[]; summary: Summary };
  /** The team estimated this sprint (else issue counts are the default). */
  estimated: boolean;
};

function unitWord(unit: Unit, n: number) {
  return unit === "points" ? (n === 1 ? "point" : "points") : n === 1 ? "issue" : "issues";
}

function ChartCard({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  );
}

function BurndownTooltip({ active, payload, label, unit }: { active?: boolean; payload?: { dataKey: string; value: number | null }[]; label?: string; unit: Unit }) {
  if (!active || !payload?.length) return null;
  const remaining = payload.find((p) => p.dataKey === "remaining")?.value;
  const ideal = payload.find((p) => p.dataKey === "ideal")?.value;
  return (
    <div className="bg-popover rounded-lg shadow-pop px-3 py-2 text-xs space-y-0.5">
      <p className="font-medium text-foreground">{label}</p>
      {remaining !== null && remaining !== undefined && (
        <p className="text-muted-foreground tabular-nums">
          <span className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle" style={{ background: REMAINING }} />
          <span className="text-foreground font-medium">{remaining}</span> {unitWord(unit, remaining)} left
        </p>
      )}
      {ideal !== undefined && (
        <p className="text-muted-foreground tabular-nums">
          <span className="inline-block w-2 h-0.5 mr-1.5 align-middle" style={{ background: GUIDE }} />
          Guideline {ideal}
        </p>
      )}
    </div>
  );
}

function VelocityTooltip({ active, payload, label, unit }: { active?: boolean; payload?: { dataKey: string; value: number }[]; label?: string; unit: Unit }) {
  if (!active || !payload?.length) return null;
  const get = (k: string) => payload.find((p) => p.dataKey === k)?.value ?? 0;
  return (
    <div className="bg-popover rounded-lg shadow-pop px-3 py-2 text-xs space-y-0.5">
      <p className="font-medium text-foreground">{label}</p>
      <p className="text-muted-foreground tabular-nums">
        Committed <span className="text-foreground font-medium">{get("committed")}</span> {unitWord(unit, get("committed"))}
      </p>
      <p className="text-muted-foreground tabular-nums">
        Completed <span className="text-foreground font-medium">{get("completed")}</span> {unitWord(unit, get("completed"))}
      </p>
    </div>
  );
}

export function SprintReports({
  boardId,
  choices,
  selectedId,
  report,
  velocity,
  timeZone,
}: {
  boardId: string;
  choices: { id: string; name: string; active: boolean }[];
  selectedId: string | null;
  report: SprintReport | null;
  velocity: { unit: Unit; bars: { name: string; committed: number; completed: number }[]; average: number | null };
  timeZone: string;
}) {
  const router = useRouter();
  const [unit, setUnit] = useState<Unit>(report?.estimated === false ? "issues" : "points");
  const data = report ? report[unit] : null;
  const fmt = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone }).format(new Date(iso));
  // Markers on the remaining line where it changes, at the start and at the latest day, so a
  // step that lands on zero (the axis) still shows.
  const lastKnown = (data?.burndown ?? []).reduce((n, p, i) => (p.remaining !== null ? i : n), -1);
  const rows =
    data?.burndown.map((p, i, all) => {
      const d = dayLabels(p.day, "date");
      return {
        ...p,
        label: p.start ? "Start" : d.label,
        full: p.start ? `Start (${d.fullLabel})` : d.fullLabel,
        marker: p.remaining !== null && (p.start || i === lastKnown || p.remaining !== all[i - 1]?.remaining),
      };
    }) ?? [];
  const remainingNow = [...(data?.burndown ?? [])].reverse().find((p) => p.remaining !== null)?.remaining ?? null;

  if (choices.length === 0) {
    return (
      <div className="flex-1 overflow-auto">
        <p className="max-w-6xl mx-auto px-4 sm:px-6 py-8 text-sm text-muted-foreground">
          Reports appear once a sprint starts. Plan and start one in the{" "}
          <a href={`/board/${boardId}/backlog`} className="font-medium text-primary hover:underline">
            backlog
          </a>
          .
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="report-sprint" className="sr-only">
            Sprint
          </label>
          <Select
            id="report-sprint"
            value={selectedId ?? ""}
            onChange={(e) => router.replace(`/board/${boardId}/reports?sprint=${e.target.value}`, { scroll: false })}
            className="!w-auto min-w-[200px]"
          >
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.active ? " (active)" : ""}
              </option>
            ))}
          </Select>
          {report && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {fmt(report.sprint.startDate)} to {fmt(report.sprint.endDate)}
              {report.sprint.completedAt && `, completed ${fmt(report.sprint.completedAt)}`}
            </span>
          )}
          <Segmented
            className="ml-auto"
            aria-label="Measure work in"
            value={unit}
            onChange={setUnit}
            options={[
              { value: "points", label: "Story points" },
              { value: "issues", label: "Issues" },
            ]}
          />
        </div>

        {report && data ? (
          <>
            {report.sprint.goal && <p className="text-sm text-foreground">Goal: {report.sprint.goal}</p>}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatCard label="Committed at start" value={data.summary.committed} hint={unitWord(unit, data.summary.committed)} />
              <StatCard label="Completed" value={data.summary.completed} hint={unitWord(unit, data.summary.completed)} />
              <StatCard
                label="Scope change"
                value={`${data.summary.added - data.summary.removed >= 0 ? "+" : ""}${data.summary.added - data.summary.removed}`}
                hint={`${data.summary.added} added, ${data.summary.removed} removed`}
              />
              <StatCard label={report.sprint.state === "CLOSED" ? "Left at the end" : "Left now"} value={remainingNow ?? "-"} hint={remainingNow === null ? undefined : unitWord(unit, remainingNow)} />
            </div>

            <ChartCard title="Burndown" hint={`${unit === "points" ? "Story points" : "Issues"} left to do from the start and at the end of each day, against a steady guideline to zero`}>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rows} margin={{ top: 10, right: 12, left: -12, bottom: 0 }} accessibilityLayer>
                    <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="label" tick={AXIS_TICK} axisLine={{ stroke: "var(--chart-axis)" }} tickLine={false} tickMargin={10} minTickGap={16} />
                    <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} tickMargin={8} />
                    <Tooltip cursor={{ stroke: "var(--chart-axis)", strokeWidth: 1 }} content={<BurndownTooltip unit={unit} />} />
                    <Legend verticalAlign="top" align="right" height={28} iconSize={10} wrapperStyle={{ fontSize: 12, color: "hsl(var(--muted-foreground))" }} />
                    <Line name="Guideline" type="linear" dataKey="ideal" stroke={GUIDE} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} activeDot={false} />
                    <Line
                      name="Remaining"
                      type="stepAfter"
                      dataKey="remaining"
                      stroke={REMAINING}
                      strokeWidth={2}
                      dot={(props: { cx?: number; cy?: number | null; index?: number; payload?: { marker?: boolean } }) =>
                        props.payload?.marker && props.cx != null && props.cy != null ? (
                          <circle key={`m-${props.index}`} cx={props.cx} cy={props.cy} r={4} fill={REMAINING} stroke="hsl(var(--background))" strokeWidth={2} />
                        ) : (
                          <g key={`m-${props.index}`} />
                        )
                      }
                      connectNulls={false}
                      isAnimationActive={false}
                      activeDot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--background))" }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <ChartTable
                caption={`${report.sprint.name} burndown`}
                columns={["Day", "Remaining", "Guideline"]}
                rows={rows.map((r) => [r.full, r.remaining ?? "-", r.ideal])}
              />
            </ChartCard>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">This sprint has no dates yet.</p>
        )}

        <ChartCard
          title="Velocity"
          hint={
            velocity.bars.length
              ? `${velocity.unit === "points" ? "Story points" : "Issues"} committed and completed in the last ${velocity.bars.length} completed sprint${velocity.bars.length === 1 ? "" : "s"}${
                  velocity.average !== null ? `. Recent average: ${velocity.average} ${unitWord(velocity.unit, velocity.average)} a sprint` : ""
                }`
              : undefined
          }
        >
          {velocity.bars.length === 0 ? (
            <p className="text-sm text-muted-foreground">Velocity shows after the first sprint is completed.</p>
          ) : (
            <>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={velocity.bars} margin={{ top: 10, right: 8, left: -12, bottom: 0 }} barGap={2} barCategoryGap="28%" accessibilityLayer>
                    <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="name" tick={AXIS_TICK} axisLine={{ stroke: "var(--chart-axis)" }} tickLine={false} tickMargin={10} interval={0} />
                    <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} tickMargin={8} />
                    <Tooltip cursor={{ fill: "hsl(var(--foreground) / 0.04)" }} content={<VelocityTooltip unit={velocity.unit} />} />
                    <Legend verticalAlign="top" align="right" height={28} iconSize={10} wrapperStyle={{ fontSize: 12, color: "hsl(var(--muted-foreground))" }} />
                    <Bar name="Committed" dataKey="committed" fill={GUIDE} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                    <Bar name="Completed" dataKey="completed" fill={REMAINING} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <ChartTable caption="Velocity by sprint" columns={["Sprint", "Committed", "Completed"]} rows={velocity.bars.map((b) => [b.name, b.committed, b.completed])} />
            </>
          )}
        </ChartCard>
      </div>
    </div>
  );
}
