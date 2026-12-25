import { Metadata } from "next";
import { GithubTrackerLoader } from "./GithubTrackerLoader";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getCachedActiveProject } from "@/lib/queries";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

export const metadata: Metadata = {
  title: "GitHub Tracker — IFlow",
  description: "Track GitHub repository statistics in real-time.",
};

export default async function GithubPage() {
  if (await toolIsClosed("github")) return <ToolClosed tool="github" />;
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const project = await getCachedActiveProject();
  if (!project) return null;

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <GithubTrackerLoader
        projectId={project.id} 
        initialRepo={project.githubRepo || ""} 
        isAdmin={session.user.role === "ADMIN"}
      />
    </div>
  );
}
