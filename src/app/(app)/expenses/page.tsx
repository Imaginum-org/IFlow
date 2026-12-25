import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { expenseAccessWhere, seesAllExpenses } from "@/lib/authz/expenses";
import { ExpensesClient } from "./ExpensesClient";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

export const metadata = {
  title: "Project Expenses - IFlow",
};

export default async function ExpensesPage() {
  if (await toolIsClosed("expenses")) return <ToolClosed tool="expenses" />;
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  // Fetch all active users for the dropdown and columns
  const allUsers = await prisma.user.findMany({
    where: { isActive: true },
    select: { id: true, displayName: true, avatarColor: true, role: true },
    orderBy: { displayName: "asc" },
  });

  // With splits. Members only get the expenses they paid for or have a share in.
  const expenses = await prisma.expense.findMany({
    where: expenseAccessWhere(session.user),
    orderBy: { createdAt: "desc" },
    include: {
      payer: { select: { displayName: true } },
      splits: true,
    },
  });

  // The table has a column per person: a Member only gets the people in their own expenses.
  const involved = new Set(expenses.flatMap((e) => e.splits.map((s) => s.userId)));
  const people = seesAllExpenses(session.user.role) ? allUsers : allUsers.filter((u) => involved.has(u.id));

  return (
    <div className="w-full h-full px-4 sm:px-6 lg:px-10 py-6 overflow-y-auto custom-scrollbar">
      <ExpensesClient
        expenses={expenses}
        allUsers={people}
        currentUserId={session.user.id}
        currentUserRole={session.user.role}
      />
    </div>
  );
}
