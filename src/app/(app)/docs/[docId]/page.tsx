import Link from "next/link";
import { redirect } from "next/navigation";

import { DocsProvider } from "@/components/docs/DocActions";
import { DocTree } from "@/components/docs/DocTree";
import { DocView } from "@/components/docs/DocView";
import { EmptyState } from "@/components/ui";
import { DOC_LIST_SELECT } from "@/lib/docs/select";
import { prisma } from "@/lib/prisma";
import { getCachedSession } from "@/lib/queries";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

type Params = { params: Promise<{ docId: string }> };

export async function generateMetadata({ params }: Params) {
  const { docId } = await params;
  if (await toolIsClosed("docs")) return { title: "Docs | IFlow" };
  const doc = await prisma.notebook.findUnique({ where: { id: docId }, select: { title: true } });
  return { title: `${doc?.title ?? "Document"} | Docs` };
}

const CURSOR_COLORS = ["#0B6A80", "#EC6A52", "#1EAE7C", "#D1495B", "#C79A3D", "#D9713C", "#7C3AED", "#059669"];

export default async function DocPage({ params }: Params) {
  if (await toolIsClosed("docs")) return <ToolClosed tool="docs" />;
  const { docId } = await params;
  const session = await getCachedSession();
  if (!session?.user) redirect("/login");
  const doc = await prisma.notebook.findUnique({ where: { id: docId }, select: { ...DOC_LIST_SELECT, content: true, projectId: true } });
  if (!doc) {
    return (
      <div className="flex-1 p-8">
        <EmptyState sketch="search" title="This document isn't here any more" description="It may have been deleted, or the link is wrong." action={<Link href="/docs" className="text-sm font-medium text-primary hover:underline">All docs</Link>} />
      </div>
    );
  }
  const { content, projectId, ...row } = doc;
  // The tree shows the document's own project, which may not be the one that's active.
  const docs = await prisma.notebook.findMany({ where: { projectId }, select: DOC_LIST_SELECT });
  const name = session.user.displayName || session.user.username;
  const color = CURSOR_COLORS[[...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % CURSOR_COLORS.length]!;

  return (
    <DocsProvider docs={docs} projectId={projectId} me={{ id: session.user.id, role: session.user.role }}>
      <div className="flex-1 flex h-full overflow-hidden">
        <DocTree currentId={doc.id} />
        {/* Live editing runs through services/realtime; without it a page still works for one editor at a time. */}
        <DocView key={doc.id} doc={row} projectId={projectId} content={content ?? ""} currentUser={{ id: session.user.id, name, color }} realtimeUrl={process.env.NEXT_PUBLIC_REALTIME_URL || null} />
      </div>
    </DocsProvider>
  );
}
