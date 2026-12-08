import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import WikiEditorWrapper from "./WikiEditorWrapper";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { NOTEBOOK_PUBLIC_SELECT } from "@/lib/wiki";

export async function generateMetadata({ params }: { params: Promise<{ notebookId: string }> }) {
  const { notebookId } = await params;
  const nb = await prisma.notebook.findUnique({ where: { id: notebookId }, select: { title: true } });
  return { title: nb ? `${nb.title} | Wiki` : "Notebook | Wiki" };
}

export default async function NotebookPage({ params }: { params: Promise<{ notebookId: string }> }) {
  const { notebookId } = await params;

  const notebook = await prisma.notebook.findUnique({
    where: { id: notebookId },
    select: NOTEBOOK_PUBLIC_SELECT,
  });

  if (!notebook) {
    return <div className="p-8 text-muted-foreground">Notebook not found.</div>;
  }

  // Live collaboration runs through services/realtime; without it the wiki still works for one editor at a time.
  const realtimeUrl = process.env.NEXT_PUBLIC_REALTIME_URL || null;

  const session = await auth();
  const userName = session?.user?.displayName || session?.user?.username || "Anonymous";
  const userId = session?.user?.id || "anon";
  
  // Generate a distinct cursor color based on username
  const colors = ["#5B5FEF", "#EC6A52", "#1EAE7C", "#D1495B", "#C79A3D", "#D9713C", "#7C3AED", "#059669"];
  const colorIndex = userName.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0) % colors.length;
  const userColor = colors[colorIndex];

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden relative">
      {/* Top Nav */}
      <div className="h-14 border-b border-surface-border bg-surface-elevated flex items-center justify-between px-6 flex-shrink-0 z-10 relative">
        <div className="flex items-center gap-4">
          <Link href={`/wiki`} className="text-muted-foreground hover:text-foreground transition-colors p-1 rounded-md hover:bg-surface-hover">
            <ArrowLeft size={18} />
          </Link>
          <div className="flex items-center gap-2 text-sm font-medium">
            <span className="text-foreground">{notebook.title}</span>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden">
        <WikiEditorWrapper 
          notebookId={notebook.id} 
          initialContent={notebook.content || ""} 
          currentUser={{ id: userId, name: userName, color: userColor }}
          realtimeUrl={realtimeUrl}
        />
      </div>
    </div>
  );
}
