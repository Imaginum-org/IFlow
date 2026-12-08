import type { Prisma } from "@prisma/client";

/**
 * Notebook fields that may reach the browser. Never select `ydoc` (the binary
 * collaborative-editing state) for client components: it is large and only the
 * realtime service reads it.
 */
export const NOTEBOOK_PUBLIC_SELECT = {
  id: true,
  title: true,
  content: true,
  projectId: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.NotebookSelect;

export const NOTEBOOK_LIST_SELECT = {
  ...NOTEBOOK_PUBLIC_SELECT,
  createdBy: { select: { displayName: true } },
} satisfies Prisma.NotebookSelect;
