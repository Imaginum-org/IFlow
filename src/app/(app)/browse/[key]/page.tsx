import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCachedSession } from "@/lib/queries";
import { accessibleBoardIds, ticketAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import { parseIssueKey } from "@/lib/board/keys";
import { bestKeyMatch, issueKeyWhere, KEY_MATCH_SELECT } from "@/lib/board/key-lookup";

/**
 * Permanent issue links: /browse/DEV-42 (as in Jira). Opens the issue on its board, or in
 * My Tasks for an assignee who can't open the board. A key the board had before (renamed
 * DEV → WEB) still works, and so does a key the issue had on a board it moved away from.
 * Anything the viewer can't see is a plain 404, the same as a key that doesn't exist, so a
 * link never confirms that a hidden issue exists.
 */
export default async function BrowseIssuePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const parsed = parseIssueKey(decodeURIComponent(key ?? ""));
  if (!parsed) notFound();

  const session = await getCachedSession();
  if (!session?.user?.id) redirect(`/login?callbackUrl=${encodeURIComponent(`/browse/${key}`)}`);
  const viewer = viewerOf(session.user);

  const matches = await prisma.ticket.findMany({
    where: { AND: [ticketAccessWhere(viewer), issueKeyWhere(parsed)] },
    select: { id: true, boardId: true, ...KEY_MATCH_SELECT },
    take: 3,
  });
  // A current key wins over an old one, should both ever match.
  const ticket = bestKeyMatch(matches, parsed);
  if (!ticket) notFound();

  redirect(ticketHref(ticket, await accessibleBoardIds(viewer.id, viewer.role)));
}
