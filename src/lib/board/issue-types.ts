/**
 * Issue types (Ticket.type). Plain constants, safe to import in the browser.
 * EPIC › STORY / TASK / BUG › SUBTASK; a sub-task needs a parent, which arrives in W2,
 * so until then issues are created as and changed between the four standalone types.
 */
export const STANDALONE_TICKET_TYPES = ["TASK", "BUG", "STORY", "EPIC"] as const;
export type StandaloneTicketType = (typeof STANDALONE_TICKET_TYPES)[number];
