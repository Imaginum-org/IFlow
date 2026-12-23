"use client";

/** The top of every board view (Board, List, Backlog…): the board's name and key, actions, and the tabs. */
import { Kanban } from "lucide-react";
import { boardTile } from "@/components/shared/board-tile";
import { BoardTabs } from "./BoardTabs";
import { StarBoardButton } from "@/components/shared/StarredBoards";

export function BoardViewHeader({
  board,
  meta,
  children,
}: {
  board: { id: string; name: string; key: string; type: string; description: string | null };
  /** A short line after the key, e.g. "48 issues". */
  meta?: React.ReactNode;
  /** Actions on the right. */
  children?: React.ReactNode;
}) {
  return (
    <header className="flex-shrink-0 px-4 sm:px-6 pt-4">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-1 min-w-0">
        <span aria-hidden="true" className={`self-center flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-marker-ink ${boardTile(board.id)}`}>
          <Kanban size={19} strokeWidth={2.25} />
        </span>
        <h2 className="page-title truncate">{board.name}</h2>
        <StarBoardButton boardId={board.id} boardName={board.name} className="self-center -ml-1.5" />
        <span className="pb-1 text-sm text-muted-foreground tabular-nums">
          <span className="font-medium text-foreground/80" title={`Issues on this board are numbered ${board.key}-1, ${board.key}-2…`}>
            {board.key}
          </span>
          {meta && (
            <>
              <span aria-hidden="true"> · </span>
              {meta}
            </>
          )}
        </span>
        {children && <span className="ml-auto flex items-center gap-1.5 self-center">{children}</span>}
        {board.description && <p className="basis-full text-sm text-muted-foreground truncate max-w-[640px]">{board.description}</p>}
      </div>
      <BoardTabs boardId={board.id} scrum={board.type === "SCRUM"} />
    </header>
  );
}
