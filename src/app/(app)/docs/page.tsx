import { redirect } from "next/navigation";
import { DocsHome } from "@/components/docs/DocsHome";
import { DocsProvider } from "@/components/docs/DocActions";
import { DocTree } from "@/components/docs/DocTree";
import { DOC_LIST_SELECT } from "@/lib/docs/select";
import { prisma } from "@/lib/prisma";
import { getCachedActiveProject, getCachedSession } from "@/lib/queries";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

export const metadata = { title: "Docs | IFlow" };

export default async function DocsPage() {
  if (await toolIsClosed("docs")) return <ToolClosed tool="docs" />;
  const [session, project] = await Promise.all([getCachedSession(), getCachedActiveProject()]);
  if (!session?.user) redirect("/login");
  if (!project) return <div className="p-8 text-muted-foreground">No active project found.</div>;
  const docs = await prisma.notebook.findMany({ where: { projectId: project.id }, select: DOC_LIST_SELECT, orderBy: { updatedAt: "desc" } });
  return (
    <DocsProvider docs={docs} projectId={project.id} me={{ id: session.user.id, role: session.user.role }}>
      <div className="flex-1 flex h-full overflow-hidden">
        <DocTree />
        <DocsHome projectName={project.name} />
      </div>
    </DocsProvider>
  );
}
