import type { Prisma } from "@prisma/client";
import { basePrisma } from "@/lib/db/base";
import { DEFAULT_COLUMNS } from "@/lib/columns";
import { suggestBoardKey } from "@/lib/board/keys";
import { RESERVED_SLUGS, randomSuffix, slugify } from "@/lib/slug";

/**
 * Helpers for creating organizations and their members. They run before any
 * organization is signed in (sign-up, invite acceptance, platform console), so
 * they use the unscoped client and always set organizationId explicitly.
 */

export const AVATAR_COLORS = ["#5B5FEF", "#EC6A52", "#1EAE7C", "#D1495B", "#C79A3D", "#D9713C", "#7C3AED", "#059669"];
export const pickAvatarColor = () => AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]!;

export async function uniqueOrgSlug(name: string): Promise<string> {
  let base = slugify(name) || "workspace";
  if (base.length < 3 || RESERVED_SLUGS.has(base)) base = `${base}-team`;
  for (let i = 0; i < 6; i++) {
    const candidate = i === 0 ? base : `${base}-${randomSuffix(4)}`;
    const hit = await basePrisma.organization.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!hit) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** Usernames are global (sign-in handles), so check across all organizations. */
export async function uniqueUsername(base: string): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const candidate = i === 0 ? base : `${base}${randomSuffix(3)}`;
    const hit = await basePrisma.user.findUnique({ where: { username: candidate }, select: { id: true } });
    if (!hit) return candidate;
  }
  return `${base}${Date.now().toString(36)}`;
}

/**
 * A new workspace's starting content: one project, one board with the
 * standard columns and three labels; plus three getting-started tickets when
 * there is already an owner (sign-up), not when IFlow staff create it.
 */
export async function seedWorkspace(tx: Prisma.TransactionClient, organizationId: string, ownerId: string | null) {
  const project = await tx.project.create({
    data: {
      organizationId,
      name: "First project",
      slug: "first-project",
      description: "A starting project. Rename it or create more from the Admin page.",
    },
  });
  // The first board's key comes from the company's name (Acme → ACM-1), not "Team board".
  const org = await tx.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
  const board = await tx.board.create({
    data: {
      organizationId,
      name: "Team board",
      slug: "team-board",
      key: suggestBoardKey(org?.name ?? "Team"),
      department: "GENERAL",
      projectId: project.id,
      columns: { create: DEFAULT_COLUMNS.map((c) => ({ ...c, organizationId })) },
      ...(ownerId ? { members: { connect: { id: ownerId } } } : {}),
    },
    include: { columns: true },
  });
  await tx.label.createMany({
    data: [
      { organizationId, name: "Bug", color: "#EF4444" },
      { organizationId, name: "Feature", color: "#5B5FEF" },
      { organizationId, name: "Improvement", color: "#10B981" },
    ],
  });
  if (!ownerId) return { projectId: project.id, boardId: board.id };
  const todo = board.columns.find((c) => c.category === "TODO") ?? board.columns[0]!;
  const starters = [
    { title: "Invite your teammates", description: "Open People → Invite people. Each person gets an email link to join." },
    { title: "Create your first tracked page", description: "Page Tracker follows a page through design, development and testing with a review at each step." },
    { title: "Write a team page in Docs", description: "Pages are edited together in real time. Start with how your team works." },
  ];
  for (const [i, s] of starters.entries()) {
    await tx.ticket.create({
      data: {
        organizationId,
        boardId: board.id,
        columnId: todo.id,
        title: s.title,
        description: s.description,
        department: "GENERAL",
        order: i,
        createdById: ownerId,
        assigneeId: ownerId,
      },
    });
  }
  return { projectId: project.id, boardId: board.id };
}
