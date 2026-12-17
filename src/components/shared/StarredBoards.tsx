"use client";

/**
 * Starred boards (as in Jira): a star next to a board's name; starred boards come first in the
 * sidebar. The app layout loads the person's stars once; toggling is instant and saved after.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { setBoardStar } from "@/server/actions/star.actions";
import { cn } from "@/lib/utils";

type Starred = { starred: ReadonlySet<string>; toggle: (boardId: string, name?: string) => void };
const Ctx = createContext<Starred>({ starred: new Set(), toggle: () => {} });

export function StarredBoardsProvider({ initial, children }: { initial: string[]; children: React.ReactNode }) {
  const key = initial.join(",");
  const [starred, setStarred] = useState<ReadonlySet<string>>(() => new Set(initial));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setStarred(new Set(initial)), [key]);

  // Saving happens outside the state update: updaters must stay pure (React may run them twice).
  const toggle = useCallback(
    (boardId: string, name?: string) => {
      const on = !starred.has(boardId);
      const flip = (s: ReadonlySet<string>, add: boolean) => {
        const next = new Set(s);
        if (add) next.add(boardId);
        else next.delete(boardId);
        return next;
      };
      setStarred((s) => flip(s, on));
      if (name) toast.success(on ? `Starred ${name}` : `Removed ${name} from starred`);
      const undo = (message: string) => {
        toast.error(message);
        setStarred((s) => flip(s, !on));
      };
      setBoardStar({ boardId, starred: on })
        .then((res) => {
          if (!res.success) undo(res.error);
        })
        .catch(() => undo("Couldn't save that. Check your connection and try again."));
    },
    [starred]
  );

  const value = useMemo(() => ({ starred, toggle }), [starred, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStarredBoards(): Starred {
  return useContext(Ctx);
}

export function StarBoardButton({ boardId, boardName, className }: { boardId: string; boardName: string; className?: string }) {
  const { starred, toggle } = useStarredBoards();
  const on = starred.has(boardId);
  return (
    <button
      type="button"
      onClick={() => toggle(boardId, boardName)}
      aria-pressed={on}
      aria-label={on ? `Remove ${boardName} from starred` : `Star ${boardName}`}
      title={on ? "Starred" : "Star this board"}
      className={cn(
        "h-8 w-8 flex items-center justify-center rounded-lg transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:shadow-focus",
        on ? "text-amber-500" : "text-muted-foreground hover:text-foreground",
        className
      )}
    >
      <Star size={17} className={on ? "fill-current" : undefined} />
    </button>
  );
}
