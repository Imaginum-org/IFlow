import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCachedSession } from "@/lib/queries";
import { accessibleBoardIds, ticketAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import { parseIssueKey } from "@/lib/board/keys";

/**
 * Permanent issue links: /browse/DEV-42 (as in Jira). Opens the issue on its board, or in
 * My Tasks for an assignee who can't open the board. A key the board had before (renamed
 * DEV → WEB) still works. Anything the viewer can't see is a plain 404, the same as a key
 * that doesn't exist, so a link never confirms that a hidden issue exists.
 */
export default async function BrowseIssuePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const parsed = parseIssueKey(decodeURIComponent(key ?? ""));
  if (!parsed) notFound();

  const session = await getCachedSession();
  if (!session?.user?.id) redirect(`/login?callbackUrl=${encodeURIComponent(`/browse/${key}`)}`);
  const viewer = viewerOf(session.user);

  // A current key wins over an old one, should both ever match.
  const matches = await prisma.ticket.findMany({
    where: {
      AND: [
        ticketAccessWhere(viewer),
        { number: parsed.number },
        { board: { OR: [{ key: parsed.boardKey }, { previousKeys: { has: parsed.boardKey } }] } },
      ],
    },
    select: { id: true, boardId: true, board: { select: { key: true } } },
    take: 2,
  });
  const ticket = matches.find((t) => t.board.key === parsed.boardKey) ?? matches[0];
  if (!ticket) notFound();

  redirect(ticketHref(ticket, await accessibleBoardIds(viewer.id, viewer.role)));
}
