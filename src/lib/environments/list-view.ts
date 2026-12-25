/**
 * Which environments someone sees on /environments, and what about them. People only learn about
 * the environments they were given (view or edit); Admins see all of them. environmentListItem
 * still blanks the details for anyone without access, so a wrong query can't leak them.
 * Pure (no database) so the rules are unit tested.
 */
import type { Prisma } from "@prisma/client";

export function environmentAccessWhere(viewer: { id: string; isAdmin: boolean }): Prisma.EnvironmentWhereInput {
  return viewer.isAdmin ? {} : { OR: [{ allowedUsers: { some: { id: viewer.id } } }, { writeUsers: { some: { id: viewer.id } } }] };
}

type UserBasic = { id: string; displayName: string; avatarColor: string };

export type EnvironmentRow = {
  id: string;
  name: string;
  createdAt: Date;
  project: { name: string };
  createdBy: UserBasic;
  allowedUsers: UserBasic[];
  writeUsers: UserBasic[];
  _count: { variables: number };
};

export type EnvironmentListItem = {
  id: string;
  name: string;
  createdAt: string;
  project: { name: string };
  hasAccess: boolean;
  hasWriteAccess: boolean;
  /** null when the viewer has no access. */
  createdBy: UserBasic | null;
  /** Empty when the viewer has no access. */
  allowedUsers: UserBasic[];
  /** Empty when the viewer has no access. */
  writeUsers: UserBasic[];
  /** null when the viewer has no access. */
  _count: { variables: number } | null;
};

export function environmentListItem(env: EnvironmentRow, viewer: { id: string; isAdmin: boolean }): EnvironmentListItem {
  const hasWriteAccess = viewer.isAdmin || env.writeUsers.some((u) => u.id === viewer.id);
  // Write access implies viewing (you can't edit what you can't open).
  const hasAccess = hasWriteAccess || env.allowedUsers.some((u) => u.id === viewer.id);
  const base = { id: env.id, name: env.name, createdAt: env.createdAt.toISOString(), project: { name: env.project.name } };
  if (!hasAccess) {
    return { ...base, hasAccess: false, hasWriteAccess: false, createdBy: null, allowedUsers: [], writeUsers: [], _count: null };
  }
  return {
    ...base,
    hasAccess: true,
    hasWriteAccess,
    createdBy: env.createdBy,
    allowedUsers: env.allowedUsers,
    writeUsers: env.writeUsers,
    _count: { variables: env._count.variables },
  };
}
