import type { Prisma } from "@prisma/client";

/**
 * What lists and the page tree need. Never `content` (large) or `ydoc` (the binary live-editing
 * state, which only the realtime service reads).
 */
export const DOC_LIST_SELECT = {
  id: true,
  kind: true,
  title: true,
  icon: true,
  parentId: true,
  url: true,
  bytes: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { displayName: true } },
  updatedBy: { select: { displayName: true } },
} satisfies Prisma.NotebookSelect;

export type DocRow = Prisma.NotebookGetPayload<{ select: typeof DOC_LIST_SELECT }>;
