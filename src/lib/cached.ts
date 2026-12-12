import { unstable_cache, revalidateTag } from "next/cache";
import { currentOrgId, prismaFor } from "@/lib/prisma";

/**
 * Cross-request cache for quasi-static reference data, kept PER ORGANIZATION.
 *
 * The app layout needs users/labels/projects/boards on every navigation. These
 * tables change rarely, so they are served from Next's data cache and dropped
 * by tag whenever a server action changes them.
 *
 * Every entry is keyed and tagged with the organization id, and the query runs
 * on a client fixed to that organization (cached functions cannot read the
 * session cookie), so one company's cached data can never be served to another.
 *
 * Rule: every server action that mutates one of these tables MUST await the
 * matching revalidate*() helper below, otherwise the UI shows stale data.
 */

type Kind = "users" | "labels" | "projects" | "boards";
const tagFor = (kind: Kind, orgId: string) => `org:${orgId}:ref:${kind}`;

async function dropForCurrentOrg(kind: Kind) {
  revalidateTag(tagFor(kind, await currentOrgId()));
}

export const revalidateUsersCache = () => dropForCurrentOrg("users");
export const revalidateLabelsCache = () => dropForCurrentOrg("labels");
export const revalidateProjectsCache = () => dropForCurrentOrg("projects");
export const revalidateBoardsCache = () => dropForCurrentOrg("boards");

/** Drop every reference cache of one organization (platform actions, imports). */
export function revalidateOrgCaches(orgId: string) {
  for (const kind of ["users", "labels", "projects", "boards"] as const) revalidateTag(tagFor(kind, orgId));
}

function cachedForOrg<T>(kind: Kind, revalidate: number, load: (orgId: string) => Promise<T>) {
  return (orgId: string): Promise<T> =>
    unstable_cache(() => load(orgId), ["ref", kind, orgId], { tags: [tagFor(kind, orgId)], revalidate })();
}

export const getHeavyCachedUsers = cachedForOrg("users", 60, (orgId) =>
  prismaFor(orgId).user.findMany({
    where: { isActive: true },
    select: {
      id: true,
      username: true,
      displayName: true,
      avatarColor: true,
      role: true,
      lastSeenAt: true,
      isActive: true,
      createdAt: true,
    },
    orderBy: { displayName: "asc" },
  }),
);

export const getHeavyCachedLabels = cachedForOrg("labels", 120, (orgId) =>
  prismaFor(orgId).label.findMany({ orderBy: { name: "asc" } }),
);

export const getHeavyCachedProjects = cachedForOrg("projects", 120, (orgId) =>
  prismaFor(orgId).project.findMany({ orderBy: { name: "asc" } }),
);

export const getHeavyCachedBoards = cachedForOrg("boards", 60, (orgId) =>
  prismaFor(orgId).board.findMany({
    select: { id: true, name: true, slug: true, key: true, projectId: true },
    orderBy: { createdAt: "asc" },
  }),
);
