/**
 * Applies the default board access rules (src/lib/authz/default-access.ts) with the database.
 * Works with the scoped client (signed-in requests) and with a transaction on the base client
 * (accepting an invite, where nobody is signed in yet): pass the company id explicitly.
 */
import type { Department, Prisma } from "@prisma/client";
import { defaultBoardIds, defaultMemberIds, OPEN_DEFAULTS, type AccessDefaults, type Person } from "@/lib/authz/default-access";

/**
 * The scoped client, one of its transactions, or a base-client transaction (same API). Named only by
 * what is used here: having TypeScript compare the full client types exceeds its depth limit.
 */
type Db = { organization: object; board: object; user: object };
const plain = (db: Db) => db as unknown as Prisma.TransactionClient;

export async function loadAccessDefaults(db: Db, orgId: string): Promise<AccessDefaults> {
  const org = await plain(db).organization.findUnique({ where: { id: orgId }, select: { memberBoardAccess: true, managerBoardAccess: true } });
  return org ? { member: org.memberBoardAccess, manager: org.managerBoardAccess } : OPEN_DEFAULTS;
}

/** `{ id }` rows to connect as a new person's boards. */
export async function boardsForNewPerson(db: Db, orgId: string, person: Pick<Person, "role" | "department">): Promise<{ id: string }[]> {
  const [defaults, boards] = await Promise.all([
    loadAccessDefaults(db, orgId),
    plain(db).board.findMany({ where: { organizationId: orgId }, select: { id: true, department: true } }),
  ]);
  return defaultBoardIds(person, boards, defaults).map((id) => ({ id }));
}

/** `{ id }` rows to connect as a new board's people, when its creator picked nobody. */
export async function peopleForNewBoard(db: Db, orgId: string, department: Department): Promise<{ id: string }[]> {
  const [defaults, people] = await Promise.all([
    loadAccessDefaults(db, orgId),
    plain(db).user.findMany({ where: { organizationId: orgId, isActive: true }, select: { id: true, role: true, department: true } }),
  ]);
  return defaultMemberIds({ department }, people, defaults).map((id) => ({ id }));
}
