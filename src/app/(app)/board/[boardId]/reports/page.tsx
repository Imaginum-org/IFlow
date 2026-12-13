import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { getCachedBoardMeta, getCachedSession } from "@/lib/queries";
import { prisma } from "@/lib/prisma";
import { companyTimeZone } from "@/lib/dashboard/queries";
import { burndown, velocity } from "@/lib/sprints/charts";
import { countsInSprint } from "@/lib/sprints/events";
import { BoardViewHeader } from "@/components/board/BoardViewHeader";
import { SprintReports } from "@/components/sprints/SprintReports";

type Props = { params: Promise<{ boardId: string }>; searchParams: Promise<{ sprint?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { boardId } = await params;
  const board = await getCachedBoardMeta(boardId);
  return { title: board ? `${board.name} reports — IFlow` : "Reports — IFlow" };
}

/** A Scrum board's Reports tab (W4): a sprint's burndown and summary, and the team's velocity. */
export default async function SprintReportsPage({ params, searchParams }: Props) {
  const [{ boardId }, sp, session] = await Promise.all([params, searchParams, getCachedSession()]);
  if (!session?.user) return null;
  const board = await getCachedBoardMeta(boardId);
  if (!board) notFound();

  if (board.type !== "SCRUM") {
    return (
      <div className="flex flex-col h-full overflow-hidden flex-1">
        <BoardViewHeader board={board} />
        <p className="p-8 text-sm text-muted-foreground">
          Sprint reports are for Scrum boards. A board manager can switch this board to Scrum in Board settings, on the{" "}
          <Link href={`/board/${board.id}`} className="font-medium text-primary hover:underline">
            Board tab
          </Link>
          .
        </p>
      </div>
    );
  }

  const [timeZone, closed] = await Promise.all([
    companyTimeZone(),
    prisma.sprint.findMany({
      where: { boardId: board.id, state: "CLOSED" },
      orderBy: { completedAt: "desc" },
      take: 12,
      select: { id: true, name: true, startDate: true, endDate: true, completedAt: true, committedPoints: true, completedPoints: true, committedIssues: true, completedIssues: true },
    }),
  ]);
  const active = board.sprints.find((s) => s.state === "ACTIVE") ?? null;
  const choices = [...(active ? [{ id: active.id, name: active.name, active: true }] : []), ...closed.map((s) => ({ id: s.id, name: s.name, active: false }))];
  const selectedId = choices.some((c) => c.id === sp.sprint) ? sp.sprint! : choices[0]?.id;

  let report: React.ComponentProps<typeof SprintReports>["report"] = null;
  if (selectedId) {
    const sprint = await prisma.sprint.findUnique({
      where: { id: selectedId },
      select: {
        id: true, name: true, goal: true, state: true, startDate: true, endDate: true, completedAt: true,
        committedPoints: true, committedIssues: true, completedPoints: true, completedIssues: true,
        events: { orderBy: { at: "asc" }, select: { at: true, kind: true, points: true, issues: true } },
        tickets: { select: { type: true, storyPoints: true, column: { select: { category: true } } } },
      },
    });
    if (sprint?.startDate && sprint.endDate) {
      const now = sprint.completedAt ?? new Date();
      const series = (unit: "points" | "issues") =>
        burndown({
          start: sprint.startDate!,
          end: sprint.endDate!,
          now,
          committed: (unit === "points" ? sprint.committedPoints : sprint.committedIssues) ?? 0,
          events: sprint.events.map((e) => ({ at: e.at, delta: unit === "points" ? e.points : e.issues })),
          timeZone,
        });
      const sum = (kind: string, unit: "points" | "issues") =>
        sprint.events.filter((e) => e.kind === kind).reduce((n, e) => n + Math.abs(unit === "points" ? e.points : e.issues), 0);
      const counted = sprint.tickets.filter((t) => countsInSprint(t.type));
      const doneNow = counted.filter((t) => t.column.category === "DONE");
      const summary = (unit: "points" | "issues") => ({
        committed: (unit === "points" ? sprint.committedPoints : sprint.committedIssues) ?? 0,
        completed:
          sprint.state === "CLOSED"
            ? ((unit === "points" ? sprint.completedPoints : sprint.completedIssues) ?? 0)
            : unit === "points"
              ? doneNow.reduce((n, t) => n + (t.storyPoints ?? 0), 0)
              : doneNow.length,
        added: sum("ADDED", unit),
        removed: sum("REMOVED", unit),
      });
      report = {
        sprint: { id: sprint.id, name: sprint.name, goal: sprint.goal, state: sprint.state, startDate: sprint.startDate.toISOString(), endDate: sprint.endDate.toISOString(), completedAt: sprint.completedAt?.toISOString() ?? null },
        points: { burndown: series("points"), summary: summary("points") },
        issues: { burndown: series("issues"), summary: summary("issues") },
        estimated: (sprint.committedPoints ?? 0) > 0 || counted.some((t) => (t.storyPoints ?? 0) > 0),
      };
    }
  }

  const v = velocity([...closed].slice(0, 7).reverse());
  return (
    <div className="flex flex-col h-full overflow-hidden flex-1">
      <BoardViewHeader board={board} meta="Sprint reports" />
      <SprintReports boardId={board.id} choices={choices} selectedId={selectedId ?? null} report={report} velocity={v} timeZone={timeZone} />
    </div>
  );
}
