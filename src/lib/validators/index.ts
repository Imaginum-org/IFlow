import { z } from "zod";
import { Priority, Department, Role } from "@prisma/client";
import { BOARD_KEY_PATTERN, BOARD_KEY_RULES, normalizeBoardKey } from "@/lib/board/keys";
import { STANDALONE_TICKET_TYPES } from "@/lib/board/issue-types";
import { LINK_KINDS } from "@/lib/board/links";

/**
 * A record id (Prisma cuid). Server actions accept any JSON from the browser, so every
 * id an action receives is checked: a crafted object like {"not": ""} must never reach
 * a `where` and widen a one-row filter.
 */
export const idSchema = z.string().cuid("Invalid id");
export const isId = (v: unknown): v is string => idSchema.safeParse(v).success;

export const usernameSchema = z
  .string()
  .min(3, "Username must be at least 3 characters")
  .max(20, "Username must be at most 20 characters")
  .regex(/^[a-z0-9_]+$/, "Username can only contain lowercase letters, numbers, and underscores");

export const displayNameSchema = z
  .string()
  .min(1, "Display name is required")
  .max(50, "Display name must be at most 50 characters");

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be at most 72 characters");

export const ticketTitleSchema = z
  .string()
  .min(1, "Title is required")
  .max(200, "Title must be at most 200 characters");

export const ticketDescriptionSchema = z
  .string()
  .max(5000, "Description must be at most 5000 characters")
  .optional();

export const commentBodySchema = z
  .string()
  .min(1, "Comment cannot be empty")
  .max(2000, "Comment must be at most 2000 characters");

// --- User schemas ---

export const createUserSchema = z.object({
  username: usernameSchema,
  tempPassword: passwordSchema,
  displayName: displayNameSchema,
  department: z.nativeEnum(Department),
  role: z.nativeEnum(Role),
});

export const updateUserDetailsSchema = z.object({
  userId: z.string().cuid(),
  displayName: z.string().trim().pipe(displayNameSchema),
  department: z.nativeEnum(Department),
});

export const updateOwnPasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: passwordSchema,
});

export const resetPasswordSchema = z.object({
  userId: z.string().cuid(),
  newTempPassword: passwordSchema,
});

export const deactivateUserSchema = z.object({
  userId: z.string().cuid(),
});

// --- Ticket schemas ---

/** Types an issue can be changed to (a sub-task is only made under a parent). */
export { STANDALONE_TICKET_TYPES };

export const createTicketSchema = z
  .object({
    boardId: z.string().cuid(),
    /** Left out: the board's default column (defaultCreateColumn in src/lib/columns.ts). */
    columnId: z.string().cuid().optional(),
    title: z.string().trim().pipe(ticketTitleSchema),
    type: z.enum([...STANDALONE_TICKET_TYPES, "SUBTASK"]).optional(),
    /** An epic for a story/task/bug, or the story/task/bug a sub-task belongs to (src/lib/board/hierarchy.ts). */
    parentId: z.string().cuid().optional().nullable(),
    description: ticketDescriptionSchema,
    priority: z.nativeEnum(Priority).optional(),
    assigneeIds: z.array(z.string().cuid()).max(10, "Max 10 assignees").optional(),
    labelIds: z.array(z.string().cuid()).max(20, "Max 20 labels").optional(),
    dueDate: z.string().datetime().optional().nullable(),
    /** A sprint id, "active" (the board's running sprint, if any) or null for the backlog. */
    sprintId: z.union([z.literal("active"), z.string().cuid()]).optional().nullable(),
  })
  .refine((v) => v.type !== "SUBTASK" || !!v.parentId, { message: "A sub-task needs a parent issue", path: ["parentId"] });

export const setTicketParentSchema = z.object({
  ticketId: z.string().cuid(),
  /** null removes the parent. */
  parentId: z.string().cuid().nullable(),
});

export const addTicketLinkSchema = z.object({
  ticketId: z.string().cuid(),
  kind: z.enum(LINK_KINDS),
  /** The other issue, by key ("DEV-12"): what people type and paste. */
  otherKey: z.string().trim().min(3).max(24),
});

export const removeTicketLinkSchema = z.object({
  ticketId: z.string().cuid(),
  linkId: z.string().cuid(),
});

export const watchTicketSchema = z.object({
  ticketId: z.string().cuid(),
  watching: z.boolean(),
});

export const setTicketTypeSchema = z.object({
  ticketId: z.string().cuid(),
  type: z.enum(STANDALONE_TICKET_TYPES),
});

export const updateTicketSchema = z.object({
  ticketId: z.string().cuid(),
  changes: z.object({
    title: ticketTitleSchema.optional(),
    description: ticketDescriptionSchema,
    priority: z.nativeEnum(Priority).optional(),
    dueDate: z.string().datetime().optional().nullable(),
    department: z.nativeEnum(Department).optional(),
  }),
});

export const moveTicketSchema = z.object({
  ticketId: z.string().cuid(),
  toColumnId: z.string().cuid(),
  toOrder: z.number().int().min(0).max(1_000_000),
});

export const assignTicketSchema = z.object({
  ticketId: z.string().cuid(),
  assigneeId: z.string().cuid().nullable(),
});

export const labelTicketSchema = z.object({
  ticketId: z.string().cuid(),
  labelId: z.string().cuid(),
});

export const deleteTicketSchema = z.object({
  ticketId: z.string().cuid(),
});

// --- Board schemas ---

/** A board key as typed: spaces and symbols dropped, upper-cased, then checked. */
export const boardKeySchema = z
  .string()
  .transform(normalizeBoardKey)
  .pipe(z.string().regex(BOARD_KEY_PATTERN, `The key must be ${BOARD_KEY_RULES}`));

export const createBoardSchema = z.object({
  projectId: z.string().cuid("Invalid project"),
  name: z.string().trim().min(1, "Name is required").max(50),
  /** Left out or empty: the database picks one from the name. */
  key: z.union([z.literal(""), boardKeySchema]).optional(),
  department: z.enum(["DEV", "DESIGN", "MARKETING", "GENERAL"]),
  description: z.string().max(500).optional(),
  memberIds: z.array(z.string().cuid()).max(50).optional(),
});

export const createColumnSchema = z.object({
  boardId: z.string().cuid(),
  name: z.string().min(1, "Column name is required").max(50),
  wipLimit: z.number().int().min(1).optional(),
  category: z.enum(["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]).optional(),
});

export const updateColumnSchema = z.object({
  columnId: z.string().cuid(),
  name: z.string().trim().min(1, "Column name is required").max(50),
  category: z.enum(["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]),
  wipLimit: z.number().int().min(1).max(999).nullable(),
});

export const updateBoardSchema = z.object({
  boardId: z.string().cuid(),
  name: z.string().trim().min(1, "Name is required").max(50),
  key: boardKeySchema,
  description: z.string().trim().max(500).optional(),
  /** Kanban or Scrum (W4) and the default sprint length; left out = unchanged. */
  type: z.enum(["KANBAN", "SCRUM"]).optional(),
  sprintLengthDays: z.number().int().min(1).max(60).optional(),
  /** Move issues to Done when a GitHub pull request that mentions them is merged; left out = unchanged. */
  githubMoveOnMerge: z.boolean().optional(),
});

export const deleteColumnSchema = z.object({
  columnId: z.string().cuid(),
  /** Where the column's issues go. Needed only when it holds any. */
  moveToColumnId: z.string().cuid().optional(),
});

export const updateProjectSchema = z.object({
  projectId: z.string().cuid(),
  name: z.string().trim().min(1, "Project name is required").max(80),
  description: z.string().trim().max(500).optional(),
});

export const reorderColumnSchema = z.object({
  columnId: z.string().cuid(),
  toOrder: z.number().int().min(0).max(1_000_000),
});

// --- Comment schemas ---

export const addCommentSchema = z.object({
  ticketId: z.string().cuid(),
  body: commentBodySchema,
});

// --- Login schema ---

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Enter your work email or username").max(254),
  password: z.string().min(1, "Password is required").max(200),
});

// --- Account schemas (sign-up, invites, password reset, contact) ---
// Passwords reuse `passwordSchema` above (8–72 chars: bcrypt ignores bytes past 72).

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);

export const signupSchema = z.object({
  companyName: z.string().trim().min(2, "Company name is too short").max(80),
  displayName: z.string().trim().min(2, "Your name is too short").max(60),
  email: emailSchema,
  password: passwordSchema,
});

export const inviteSchema = z.object({
  emails: z.array(emailSchema).min(1, "Add at least one email").max(50, "Invite up to 50 people at a time"),
  role: z.enum(["ADMIN", "MANAGER", "MEMBER"]),
  department: z.enum(["DEV", "DESIGN", "MARKETING", "GENERAL"]),
});

export const acceptInviteSchema = z.object({
  token: z.string().min(20).max(200),
  displayName: z.string().trim().min(2, "Your name is too short").max(60),
  password: passwordSchema,
});

/** "Forgot password" link → choose a new password. (Admin resets use `resetPasswordSchema`.) */
export const resetPasswordWithTokenSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Your name is too short").max(80),
  email: emailSchema,
  company: z.string().trim().min(2, "Company name is too short").max(120),
  teamSize: z.enum(["1-10", "11-50", "51-100", "101-250", "251-500", "500+"]).optional(),
  message: z.string().trim().max(2000).optional(),
});
