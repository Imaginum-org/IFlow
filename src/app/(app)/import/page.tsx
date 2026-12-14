import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getCachedSession } from "@/lib/queries";
import { getImportOptions } from "@/server/actions/import.actions";
import { ImportClient } from "./ImportClient";

export const metadata: Metadata = { title: "Import issues — IFlow" };

/** Import from Jira (CSV) or Trello (JSON) into a board: admins, and managers of the board. */
export default async function ImportPage({ searchParams }: { searchParams: Promise<{ board?: string }> }) {
  const [sp, session] = await Promise.all([searchParams, getCachedSession()]);
  if (!session?.user) return null;
  if (session.user.role !== "ADMIN" && session.user.role !== "MANAGER") redirect("/overview");
  const options = await getImportOptions();
  if (!options.success) redirect("/overview");
  const initialBoard = typeof sp.board === "string" && options.data.boards.some((b) => b.id === sp.board) ? sp.board : null;
  return <ImportClient boards={options.data.boards} members={options.data.members} initialBoardId={initialBoard} />;
}
