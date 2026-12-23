import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { CalendarClock, CheckCircle2, PencilLine, PlusCircle } from "lucide-react";
import { getCachedBoardMeta, getCachedSession, getCachedUsers } from "@/lib/queries";
import { prisma } from "@/lib/prisma";
import { BoardViewHeader } from "@/components/board/BoardViewHeader";
import { Avatar } from "@/components/shared/Avatar";
import { RelativeTime } from "@/components/shared/RelativeTime";
import { PriorityIcon, PRIORITY_LABEL, StageIcon, stageOf, TYPE_LABEL, TypeIcon, STAGE_COLOR } from "@/components/shared/StatusGlyphs";
import { issueKey } from "@/lib/board/keys";
import { activityVerb, breakdown, epicProgress, weekCounts, workload } from "@/lib/board/summary";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ boardId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { boardId } = await params;
  const board = await getCachedBoardMeta(boardId);
  return { title: board ? `${board.name} summary — IFlow` : "Summary — IFlow" };
}

const CATEGORY_COLOR: Record<string, string> = {
  BACKLOG: STAGE_COLOR.backlog,
  TODO: STAGE_COLOR.todo,
  IN_PROGRESS: STAGE_COLOR.progress,
  IN_REVIEW: STAGE_COLOR.review,
  DONE: STAGE_COLOR.done,
};
const PRIORITY_COLOR: Record<string, string> = { URGENT: "#E5484D", HIGH: "#F97316", MEDIUM: "#EAB308", LOW: "hsl(var(--foreground) / 0.38)" };

function Panel({ title, hint, children, className }: { title: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl bg-surface-base/80 p-5", className)}>
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {hint && <p className="text-sm text-muted-foreground mt-0.5">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Bar({ pct, color }: { pct: number; color: string }) {
  return (
    <span className="relative block h-2 flex-1 rounded-full bg-foreground/[0.07] overflow-hidden" aria-hidden="true">
      <span className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500" style={{ width: `${Math.max(pct, pct > 0 ? 3 : 0)}%`, background: color }} />
    </span>
  );
}

/** A ring of coloured arcs, one per status, with the total in the middle. */
function Donut({ slices, total }: { slices: { label: string; count: number; color: string }[]; total: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg viewBox="0 0 140 140" className="w-36 h-36 shrink-0" role="img" aria-label={`${total} issues by status`}>
      <circle cx="70" cy="70" r={r} fill="none" stroke="hsl(var(--foreground) / 0.07)" strokeWidth="16" />
      {total > 0 &&
        slices
          .filter((s) => s.count > 0)
          .map((s) => {
            const len = (s.count / total) * c;
            const el = (
              <circle
                key={s.label}
                cx="70"
                cy="70"
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth="16"
                strokeDasharray={`${Math.max(len - 2, 0.5)} ${c}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 70 70)"
              >
                <title>{`${s.label}: ${s.count}`}</title>
              </circle>
            );
            offset += len;
            return el;
          })}
      <text x="70" y="68" textAnchor="middle" className="fill-foreground" style={{ fontSize: 26, fontWeight: 600 }}>
        {total}
      </text>
      <text x="70" y="88" textAnchor="middle" className="fill-muted-foreground" style={{ fontSize: 11 }}>
        {total === 1 ? "issue" : "issues"}
      </text>
    </svg>
  );
}

/** A board's Summary tab (as in Jira): the week at a glance, then how the work splits. */
export default async function BoardSummaryPage({ params }: Props) {
  const [{ boardId }, session] = await Promise.all([params, getCachedSession()]);
  if (!session?.user) return null;
  const board = await getCachedBoardMeta(boardId);
  if (!board) notFound();

  const [tickets, users, activity] = await Promise.all([
    prisma.ticket.findMany({
      where: { boardId: board.id },
      select: { id: true, number: true, title: true, type: true, priority: true, columnId: true, assigneeId: true, parentId: true, createdAt: true, updatedAt: true, completedAt: true, dueDate: true },
    }),
    getCachedUsers(),
    prisma.activityLog.findMany({
      where: { ticket: { boardId: board.id } },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        action: true,
        via: true,
        createdAt: true,
        user: { select: { displayName: true, avatarColor: true } },
        ticket: { select: { number: true, title: true, type: true } },
      },
    }),
  ]);

  const now = Date.now();
  const doneIds = new Set(board.columns.filter((c) => c.category === "DONE").map((c) => c.id));
  const week = weekCounts(tickets, doneIds, now);
  const columnOf = new Map(board.columns.map((c) => [c.id, c]));
  const status = breakdown(
    tickets.map((t) => t.columnId),
    board.columns.map((c) => ({ key: c.id, label: c.name }))
  );
  const priorities = breakdown(
    tickets.map((t) => t.priority),
    (["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => ({ key: p, label: PRIORITY_LABEL[p] }))
  );
  const types = breakdown(
    tickets.map((t) => t.type),
    (["EPIC", "STORY", "TASK", "BUG", "SUBTASK"] as const).map((k) => ({ key: k, label: TYPE_LABEL[k] }))
  ).filter((s) => s.count > 0);
  const names = new Map(users.map((u) => [u.id, u.displayName]));
  const people = new Map(users.map((u) => [u.id, u]));
  const load = workload(tickets, doneIds, names);
  const epics = tickets.filter((t) => t.type === "EPIC").sort((a, b) => a.number - b.number);
  const progress = epicProgress(epics.map((e) => e.id), tickets, (id) => columnOf.get(id)?.category);

  const tiles = [
    { icon: <CheckCircle2 size={18} />, tint: "tile-mint", tone: "text-emerald-700 dark:text-emerald-400", value: week.done, label: "done", hint: "in the last 7 days", href: `/board/${board.id}/list?status=DONE` },
    { icon: <PencilLine size={18} />, tint: "tile-petrol", tone: "text-primary", value: week.updated, label: "updated", hint: "in the last 7 days" },
    { icon: <PlusCircle size={18} />, tint: "tile-coral", tone: "text-foreground", value: week.created, label: "created", hint: "in the last 7 days" },
    { icon: <CalendarClock size={18} />, tint: "tile-marker", tone: "text-foreground", value: week.dueSoon, label: "due soon", hint: "in the next 7 days", href: `/board/${board.id}/list?due=week` },
  ];

  return (
    <div className="flex flex-col h-full overflow-hidden flex-1">
      <BoardViewHeader board={board} meta={`${tickets.length} issue${tickets.length === 1 ? "" : "s"}`} />
      <div className="flex-1 overflow-y-auto">
        <div className="px-4 sm:px-6 py-5 max-w-[1440px] space-y-5 animate-fade-in">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {tiles.map((tile) => {
              const body = (
                <>
                  <span className={cn("w-10 h-10 rounded-full bg-surface-elevated/80 flex items-center justify-center shrink-0", tile.tone)}>{tile.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-sm text-foreground">
                      <span className="text-display text-[24px] tabular-nums mr-1.5">{tile.value}</span>
                      {tile.label}
                    </span>
                    <span className="block text-xs text-muted-foreground">{tile.hint}</span>
                  </span>
                </>
              );
              return tile.href ? (
                <Link key={tile.label} href={tile.href} className={cn("rounded-2xl px-4 py-3.5 flex items-center gap-3 hover:brightness-[0.97] transition focus-visible:outline-none focus-visible:shadow-focus", tile.tint)}>
                  {body}
                </Link>
              ) : (
                <div key={tile.label} className={cn("rounded-2xl px-4 py-3.5 flex items-center gap-3", tile.tint)}>
                  {body}
                </div>
              );
            })}
          </div>

          <div className="grid xl:grid-cols-2 gap-5">
            <Panel title="Status overview" hint="Where this board's issues are right now">
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <Donut
                  total={tickets.length}
                  slices={status.map((s) => ({ label: s.label, count: s.count, color: CATEGORY_COLOR[columnOf.get(s.key)?.category ?? "TODO"] ?? STAGE_COLOR.todo }))}
                />
                <ul className="flex-1 w-full space-y-2">
                  {status.map((s) => {
                    const col = columnOf.get(s.key)!;
                    return (
                      <li key={s.key} className="flex items-center gap-2.5 text-sm">
                        <StageIcon stage={stageOf(col)} />
                        <span className="text-foreground flex-1 truncate">{s.label}</span>
                        <span className="tabular-nums text-foreground font-medium">{s.count}</span>
                        <span className="w-10 text-right tabular-nums text-xs text-muted-foreground">{s.pct}%</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </Panel>

            <Panel title="Recent activity" hint="The latest changes on this board">
              {activity.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing yet. Changes to issues show up here.</p>
              ) : (
                <ol className="space-y-3">
                  {activity.map((a) => (
                    <li key={a.id} className="flex items-start gap-2.5 text-sm">
                      {a.user ? (
                        <Avatar displayName={a.user.displayName} avatarColor={a.user.avatarColor} size="sm" />
                      ) : (
                        <span className="w-6 h-6 rounded-full bg-foreground/10 text-2xs font-semibold flex items-center justify-center">{a.via === "github" ? "GH" : "?"}</span>
                      )}
                      <p className="min-w-0 flex-1 leading-snug text-muted-foreground">
                        <span className="font-medium text-foreground">{a.user?.displayName ?? (a.via === "github" ? "GitHub" : "Someone")}</span> {activityVerb(a.action)}{" "}
                        <Link href={`/browse/${issueKey(board.key, a.ticket.number)}`} className="text-foreground hover:text-primary hover:underline underline-offset-2">
                          <span className="font-medium">{issueKey(board.key, a.ticket.number)}</span> {a.ticket.title}
                        </Link>
                      </p>
                      <RelativeTime date={a.createdAt} className="shrink-0 pt-0.5" />
                    </li>
                  ))}
                </ol>
              )}
            </Panel>

            <Panel title="Priority breakdown" hint="How urgent the work on this board is">
              <ul className="space-y-3">
                {priorities.map((p) => (
                  <li key={p.key} className="flex items-center gap-3 text-sm">
                    <span className="w-24 flex items-center gap-2 text-foreground">
                      <PriorityIcon priority={p.key as "URGENT"} size={14} />
                      {p.label}
                    </span>
                    <Bar pct={p.pct} color={PRIORITY_COLOR[p.key]!} />
                    <span className="w-8 text-right tabular-nums font-medium text-foreground">{p.count}</span>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Types of work" hint="What kinds of issues this board holds">
              {types.length === 0 ? (
                <p className="text-sm text-muted-foreground">No issues yet.</p>
              ) : (
                <ul className="space-y-3">
                  {types.map((t) => (
                    <li key={t.key} className="flex items-center gap-3 text-sm">
                      <span className="w-24 flex items-center gap-2 text-foreground">
                        <TypeIcon type={t.key as "TASK"} size={14} />
                        {t.label}
                      </span>
                      <Bar pct={t.pct} color="hsl(var(--primary))" />
                      <span className="w-10 text-right tabular-nums text-xs text-muted-foreground">{t.pct}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Team workload" hint="Open issues each person has">
              {load.length === 0 ? (
                <p className="text-sm text-muted-foreground">No open issues.</p>
              ) : (
                <ul className="space-y-3">
                  {load.map((p) => {
                    const u = p.key ? people.get(p.key) : undefined;
                    return (
                      <li key={p.key || "none"} className="flex items-center gap-3 text-sm">
                        <span className="w-40 flex items-center gap-2 min-w-0 text-foreground">
                          {u ? (
                            <Avatar displayName={u.displayName} avatarColor={u.avatarColor} size="sm" />
                          ) : (
                            <span className="w-6 h-6 rounded-full border border-dashed border-foreground/25 shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate">{p.label}</span>
                        </span>
                        <Bar pct={p.pct} color="hsl(var(--primary))" />
                        <span className="w-14 text-right tabular-nums text-xs text-muted-foreground">
                          <span className="font-medium text-foreground text-sm">{p.count}</span> · {p.pct}%
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            <Panel title="Epic progress" hint="How much of each epic's work is done">
              {epics.length === 0 ? (
                <p className="text-sm text-muted-foreground">No epics on this board. Create an issue of type Epic to group work.</p>
              ) : (
                <ul className="space-y-4">
                  {epics.map((e, i) => {
                    const p = progress[i]!;
                    const pct = (n: number) => (p.total ? (n * 100) / p.total : 0);
                    return (
                      <li key={e.id}>
                        <div className="flex items-center gap-2 text-sm">
                          <TypeIcon type="EPIC" size={14} />
                          <Link href={`/browse/${issueKey(board.key, e.number)}`} className="flex-1 truncate text-foreground hover:text-primary">
                            {e.title}
                          </Link>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {p.done} of {p.total} done
                          </span>
                        </div>
                        <div className="mt-1.5 flex h-2 rounded-full overflow-hidden bg-foreground/[0.07]" role="img" aria-label={`${p.done} done, ${p.inProgress} in progress, ${p.toDo} to do`}>
                          <span className="bg-emerald-500 transition-[width] duration-500" style={{ width: `${pct(p.done)}%` }} />
                          <span className="bg-amber-500 transition-[width] duration-500" style={{ width: `${pct(p.inProgress)}%` }} />
                        </div>
                      </li>
                    );
                  })}
                  <li className="flex items-center gap-4 pt-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500" />Done</span>
                    <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-500" />In progress</span>
                    <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-foreground/20" />To do</span>
                  </li>
                </ul>
              )}
            </Panel>
          </div>
        </div>
      </div>
    </div>
  );
}
