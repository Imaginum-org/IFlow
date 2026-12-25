import { isMissingSchema } from "@/lib/page-tracker/server";
import { TrackerSetupNeeded } from "@/components/page-tracker/TrackerSetupNeeded";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { boardAccessWhere, viewerOf } from "@/lib/authz/boards";
import { getCachedSession, getCachedActiveProject, getCachedUsers } from "@/lib/queries";
import { getPageDetail } from "@/lib/page-tracker/queries";
import { PageDetailClient } from "@/components/page-tracker/PageDetailClient";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

export const dynamic = "force-dynamic";

export default async function PageDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ pageId: string }>;
  searchParams: Promise<{ item?: string; tab?: string }>;
}) {
  if (await toolIsClosed("tracker")) return <ToolClosed tool="tracker" />;
  const { pageId } = await params;
  const sp = await searchParams;
  const [session, project, users] = await Promise.all([
    getCachedSession(),
    getCachedActiveProject(),
    getCachedUsers(),
  ]);
  if (!session?.user || !project) return null;

  const viewer = viewerOf(session.user);
  let result;
  try {
    result = await Promise.all([
      getPageDetail(pageId, project.id, viewer),
      // Only boards the viewer may open can be picked for a new work item's ticket.
      prisma.board.findMany({
        where: { projectId: project.id, ...boardAccessWhere(viewer) },
        select: { id: true, name: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);
  } catch (e) {
    if (isMissingSchema(e)) return <TrackerSetupNeeded />;
    throw e;
  }
  const [detail, boards] = result;
  if (!detail) notFound();

  return (
    <PageDetailClient
      page={detail.page}
      activity={detail.activity}
      life={detail.life}
      boards={boards}
      viewer={{ id: session.user.id, role: session.user.role }}
      members={users.map((u) => ({ id: u.id, displayName: u.displayName, avatarColor: u.avatarColor, role: u.role }))}
      initialItemId={sp.item ?? null}
      initialTab={sp.tab === "bugs" ? "bugs" : "board"}
    />
  );
}
