"use client";

import { useMemo } from "react";
import { useUIStore } from "@/stores/ui.store";
import type { BoardFilters } from "./board-dnd";

/** "Recently updated" on the board toolbar means changed in the last 24 hours (as in Jira). */
export const RECENT_MS = 24 * 3600 * 1000;

/** The board toolbar's filters, read from the UI store, as one BoardFilters value. */
export function useBoardFilters(currentUserId: string): BoardFilters {
  const query = useUIStore((s) => s.boardQuery);
  const assigneeId = useUIStore((s) => s.filterAssigneeId);
  const priorities = useUIStore((s) => s.boardPriorities);
  const types = useUIStore((s) => s.boardTypes);
  const labelIds = useUIStore((s) => s.boardLabelIds);
  const epicIds = useUIStore((s) => s.boardEpicIds);
  const mine = useUIStore((s) => s.boardMine);
  const recent = useUIStore((s) => s.boardRecent);
  return useMemo(
    () => ({
      query,
      assigneeId,
      priorities,
      types,
      labelIds,
      epicIds,
      mineOf: mine ? currentUserId : null,
      // Taken when the filter is switched on; the board re-reads it each time it changes.
      updatedSince: recent ? Date.now() - RECENT_MS : null,
    }),
    [query, assigneeId, priorities, types, labelIds, epicIds, mine, recent, currentUserId]
  );
}
