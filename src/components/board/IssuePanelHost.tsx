"use client";

/**
 * Opens the issue panel for whatever issue the UI store says is open, on any page that lists
 * issues (board, list, backlog, all issues). Keeps ?ticket= in the address so the link can be
 * shared and a reload reopens it, loads the issue from /api/tickets/[id] (race-safe), and shows
 * loading and "not found" states. Extracted from the board page (W3).
 */
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { AnimatePresence } from "framer-motion";
import type { Column, Label, User } from "@prisma/client";
import { useUIStore } from "@/stores/ui.store";
import { PanelSkeleton } from "@/components/shared/Skeletons";
import { Button } from "@/components/ui";
import type { TicketFull } from "./TicketPanel";
import { forgetIssue, rememberIssue } from "@/lib/shortcuts/recent-issues";
import { issueKey } from "@/lib/board/keys";

// Ticket panel (tiptap-free but form-heavy) loads on first open, not with the page.
const TicketPanel = dynamic(() => import("./TicketPanel").then((m) => m.TicketPanel), { ssr: false, loading: () => <PanelSkeleton /> });

export type PanelUser = Pick<User, "id" | "displayName" | "avatarColor" | "isActive" | "role" | "lastSeenAt">;

export function IssuePanelHost({
  scopeKey,
  allUsers,
  allLabels,
  allColumns = [],
  currentUserId,
  currentUserRole,
  boardMemberIds,
  onCommentCountChange,
  onClose,
}: {
  /** Closing key: the open issue is dropped when it changes (another board, another page). */
  scopeKey: string;
  allUsers: PanelUser[];
  allLabels: Pick<Label, "id" | "name" | "color">[];
  /** The page's board columns; the issue's own board columns win when the API sends them. */
  allColumns?: Pick<Column, "id" | "name" | "order">[];
  currentUserId: string;
  currentUserRole: "ADMIN" | "MANAGER" | "MEMBER";
  boardMemberIds?: string[];
  onCommentCountChange?: (ticketId: string, delta: number) => void;
  /** Replaces the default close (clear the open issue and refresh the page). */
  onClose?: () => void;
}) {
  const openTicketId = useUIStore((s) => s.openTicketId);
  const setOpenTicketId = useUIStore((s) => s.setOpenTicketId);
  const closeTicketPanel = useUIStore((s) => s.closeTicketPanel);
  const [data, setData] = useState<TicketFull | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const searchParams = useSearchParams();

  // An issue left open elsewhere must never leak into this page.
  useEffect(() => {
    closeTicketPanel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey]);

  // Deep link: ?ticket=<id> (calendar, my tasks, notifications, shared links).
  useEffect(() => {
    const param = searchParams.get("ticket");
    if (param && param !== useUIStore.getState().openTicketId) setOpenTicketId(param);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Keep ?ticket= in the address while an issue is open (replaceState: no server round-trip).
  const prevOpenRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevOpenRef.current;
    prevOpenRef.current = openTicketId;
    const url = new URL(window.location.href);
    const current = url.searchParams.get("ticket");
    if (openTicketId) {
      if (current === openTicketId) return;
      url.searchParams.set("ticket", openTicketId);
    } else {
      if (!prev || !current) return;
      url.searchParams.delete("ticket");
    }
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [openTicketId]);

  // Load the issue (only the latest request may write state; error payloads never reach the panel).
  useEffect(() => {
    if (!openTicketId) {
      setData(null);
      setError(null);
      return;
    }
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    fetch(`/api/tickets/${openTicketId}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 404 ? "Issue not found" : "Couldn't load issue");
        return (await r.json()) as TicketFull;
      })
      .then((t) => {
        if (requestIdRef.current !== requestId) return;
        setData(t);
        setLoading(false);
        // For ⌘K's "Recent issues" (this browser only).
        if (t.board?.key) rememberIssue(currentUserId, { id: t.id, key: issueKey(t.board.key, t.number), title: t.title });
      })
      .catch((err) => {
        if (requestIdRef.current !== requestId) return;
        forgetIssue(currentUserId, openTicketId);
        setData(null);
        setError(err instanceof Error ? err.message : "Couldn't load issue");
        setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openTicketId]);

  const columns = data?.boardColumns?.length ? data.boardColumns : allColumns;

  return (
    <>
      <AnimatePresence>
        {openTicketId && data && !loading && (
          <TicketPanel
            key={data.id}
            ticket={data}
            allUsers={allUsers}
            allLabels={allLabels}
            allColumns={columns}
            currentUserId={currentUserId}
            currentUserRole={currentUserRole}
            boardMemberIds={boardMemberIds}
            onCommentCountChange={onCommentCountChange}
            onClose={onClose}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {openTicketId && loading && (
          <div className="fixed inset-y-0 right-0 w-full sm:w-[min(880px,100vw)] bg-surface-elevated border-l border-surface-border flex items-center justify-center z-40">
            <div className="flex flex-col items-center gap-3 text-muted-foreground">
              <div className="w-5 h-5 border-2 border-muted-foreground/25 border-t-muted-foreground rounded-full animate-spin" />
              <p className="text-sm">Loading issue…</p>
            </div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {openTicketId && error && !loading && (
          <div className="fixed inset-y-0 right-0 w-full sm:w-[min(880px,100vw)] bg-surface-elevated border-l border-surface-border flex items-center justify-center z-40 p-6">
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="text-sm font-semibold text-foreground">{error}</p>
              <p className="text-xs text-muted-foreground">It may have been deleted or you may not have access.</p>
              <Button onClick={closeTicketPanel} className="mt-1">
                Close
              </Button>
            </div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
