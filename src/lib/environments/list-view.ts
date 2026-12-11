/**
 * What the /environments list may show about one environment. Everyone sees
 * every environment's name and project (so they know what to ask an Admin
 * for), but only viewers with access get its details: variable count, creator
 * and access lists. Pure (no database) so the rule is unit tested.
 */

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
