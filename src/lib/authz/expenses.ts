/**
 * Who sees which expenses: Admins and Managers see all of them (they add them and mark shares as
 * paid); a Member sees the ones they paid for or have a share in. Pure: no database.
 */
import type { Prisma, Role } from "@prisma/client";

export const seesAllExpenses = (role: Role): boolean => role === "ADMIN" || role === "MANAGER";

export function expenseAccessWhere(viewer: { id: string; role: Role }): Prisma.ExpenseWhereInput {
  return seesAllExpenses(viewer.role) ? {} : { OR: [{ payerId: viewer.id }, { splits: { some: { userId: viewer.id } } }] };
}
