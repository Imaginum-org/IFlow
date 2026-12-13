"use client";

/** The top of a board's List, Backlog and Reports views: the board's name and key, and the tabs. */
import { BoardTabs } from "./BoardTabs";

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
    <header className="flex-shrink-0 border-b border-surface-border px-4 sm:px-6 pt-5 pb-3 space-y-3.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
        <h2 className="page-title truncate">{board.name}</h2>
        <span className="text-sm text-muted-foreground tabular-nums">
          <span className="font-medium text-foreground/80">{board.key}</span>
          {meta && (
            <>
              <span aria-hidden="true"> / </span>
              {meta}
            </>
          )}
        </span>
        {children && <span className="ml-auto flex items-center gap-1.5 self-center">{children}</span>}
        {board.description && <p className="basis-full text-sm text-muted-foreground truncate max-w-[560px]">{board.description}</p>}
      </div>
      <BoardTabs boardId={board.id} scrum={board.type === "SCRUM"} />
    </header>
  );
}
