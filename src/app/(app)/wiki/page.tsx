import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { getCachedActiveProject, getCachedSession } from "@/lib/queries";
import { NOTEBOOK_LIST_SELECT } from "@/lib/wiki";
import WikiClient from "./WikiClient";

export const metadata = {
  title: "Wiki | IFlow",
};

export default async function WikiPage() {
  const [session, project] = await Promise.all([getCachedSession(), getCachedActiveProject()]);
  if (!session?.user) redirect("/login");

  const projectId = project?.id;
  if (!projectId) {
    return <div className="p-8 text-muted-foreground">No active project found.</div>;
  }

  const notebooks = await prisma.notebook.findMany({
    where: { projectId },
    select: NOTEBOOK_LIST_SELECT,
    orderBy: { updatedAt: "desc" },
  });

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden">
      <WikiClient initialNotebooks={notebooks} projectId={projectId} />
    </div>
  );
}
