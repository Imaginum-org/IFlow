import { PageHeader } from "@/components/ui/PageHeader";
import { Suspense } from "react";
import type { Metadata } from "next";
import { getCachedBoards, getCachedLabels, getCachedSession, getCachedUsers } from "@/lib/queries";
import { viewerOf } from "@/lib/authz/boards";
import { parseFilters } from "@/lib/issues/filters";
import { listIssues } from "@/lib/issues/query";
import { IssueList } from "@/components/issues/IssueList";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

export const metadata: Metadata = { title: "All issues — IFlow" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Every issue the person can open, across all boards and projects (W3): their boards' issues
 * and anything assigned to them elsewhere. Same filters, bulk edit and export as a board's list.
 */
export default async function AllIssuesPage({ searchParams }: Props) {
  if (await toolIsClosed("issues")) return <ToolClosed tool="issues" />;
  const [sp, session] = await Promise.all([searchParams, getCachedSession()]);
  if (!session?.user) return null;
  const filters = parseFilters(sp);
  const [list, users, labels, boards] = await Promise.all([
    listIssues({ viewer: viewerOf(session.user), filters, scope: {}, withTotal: true }),
    getCachedUsers(),
    getCachedLabels(),
    getCachedBoards(),
  ]);
  return (
    <div className="flex flex-col h-full overflow-hidden flex-1">
      <header className="flex-shrink-0 border-b border-surface-border px-4 sm:px-6 pt-5 pb-4">
        <PageHeader sketch="search" title="All issues" description={`${list.total ?? list.rows.length} issue${list.total === 1 ? "" : "s"} across ${boards.length} board${boards.length === 1 ? "" : "s"}`} />
      </header>
      <Suspense>
        <IssueList
          rows={list.rows}
          total={list.total}
          hasMore={list.hasMore}
          board={null}
          boards={boards.map((b) => ({ id: b.id, name: b.name, key: b.key }))}
          users={users}
          labels={labels}
          currentUserId={session.user.id}
          currentUserRole={session.user.role}
        />
      </Suspense>
    </div>
  );
}
