import { create } from "zustand";

export type BoardGroupBy = "none" | "assignee" | "epic";

interface UIState {
  // Board view
  activeBoardId: string | null;
  setActiveBoardId: (id: string | null) => void;

  // Ticket panel
  openTicketId: string | null;
  setOpenTicketId: (id: string | null) => void;
  closeTicketPanel: () => void;

  // Filters on dashboard
  filterDepartment: string;
  filterAssigneeId: string;
  filterPriority: string;
  filterLabel: string;
  /** Free-text board filter (title / description). */
  boardQuery: string;
  setBoardQuery: (q: string) => void;
  /** The board toolbar's other filters (see BoardFilters in components/board/board-dnd.ts). */
  boardPriorities: string[];
  boardTypes: string[];
  boardLabelIds: string[];
  boardEpicIds: string[];
  /** "Only my issues" and "Recently updated" (the last 24 hours). */
  boardMine: boolean;
  boardRecent: boolean;
  setBoardFilter: (patch: Partial<Pick<UIState, "boardPriorities" | "boardTypes" | "boardLabelIds" | "boardEpicIds" | "boardMine" | "boardRecent">>) => void;
  /** Swimlanes: one row per assignee or epic, or none. */
  boardGroupBy: BoardGroupBy;
  setBoardGroupBy: (g: BoardGroupBy) => void;
  setFilter: (key: keyof Pick<UIState, "filterDepartment" | "filterAssigneeId" | "filterPriority" | "filterLabel">, value: string) => void;
  clearFilters: () => void;

  /** Board settings dialog: open (optionally scrolled to one column) or null. */
  boardSettings: { columnId?: string } | null;
  setBoardSettings: (v: { columnId?: string } | null) => void;

  // Create board dialog
  createBoardOpen: boolean;
  setCreateBoardOpen: (open: boolean) => void;

  // Create user dialog
  createUserOpen: boolean;
  setCreateUserOpen: (open: boolean) => void;
}

export const useUIStore = create<UIState>((set) => ({
  activeBoardId: null,
  setActiveBoardId: (id) => set({ activeBoardId: id }),

  openTicketId: null,
  setOpenTicketId: (id) => set({ openTicketId: id }),
  closeTicketPanel: () => set({ openTicketId: null }),

  filterDepartment: "all",
  filterAssigneeId: "all",
  filterPriority: "all",
  filterLabel: "all",
  boardQuery: "",
  setBoardQuery: (q) => set({ boardQuery: q }),
  boardPriorities: [],
  boardTypes: [],
  boardLabelIds: [],
  boardEpicIds: [],
  boardMine: false,
  boardRecent: false,
  setBoardFilter: (patch) => set(patch),
  boardGroupBy: "none",
  setBoardGroupBy: (g) => set({ boardGroupBy: g }),
  setFilter: (key, value) => set({ [key]: value }),
  clearFilters: () =>
    set({
      filterDepartment: "all",
      filterAssigneeId: "all",
      filterPriority: "all",
      filterLabel: "all",
      boardQuery: "",
      boardPriorities: [],
      boardTypes: [],
      boardLabelIds: [],
      boardEpicIds: [],
      boardMine: false,
      boardRecent: false,
    }),

  boardSettings: null,
  setBoardSettings: (v) => set({ boardSettings: v }),

  createBoardOpen: false,
  setCreateBoardOpen: (open) => set({ createBoardOpen: open }),

  createUserOpen: false,
  setCreateUserOpen: (open) => set({ createUserOpen: open }),
}));
