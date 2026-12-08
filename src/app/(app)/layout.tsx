import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { Sidebar } from "@/components/shared/Sidebar";
import { TopNav } from "@/components/shared/TopNav";
import {
  getCachedSession,
  getCachedActiveProject,
  getCachedUsers,
  getCachedProjects,
  getCachedBoards,
} from "@/lib/queries";
import { getPendingReviewCount } from "@/lib/page-tracker/queries";
import { AccountBanner } from "@/components/shared/AccountBanner";

import { ThemeProvider } from "@/components/shared/ThemeProvider";
import { TopLoader } from "@/components/shared/TopLoader";
import { MobileTabBar } from "@/components/shared/MobileTabBar";
import { AppBootLoader, BOOT_SCRIPT } from "@/components/shared/AppBootLoader";



export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Session (JWT verify) and active project (cookie read) are independent —
  // run together instead of waterfalling.
  const [session, activeProject] = await Promise.all([
    getCachedSession(),
    getCachedActiveProject(),
  ]);

  if (!session?.user) {
    redirect("/login");
  }

  if (session.user.mustChangePassword) {
    redirect("/change-password");
  }

  if (!activeProject) {
    return (
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
        <div className="min-h-screen flex items-center justify-center p-10 bg-background text-foreground">
          <div className="max-w-md text-center">
            <h1 className="text-[20px] font-semibold">{session.user.orgName} has no projects yet</h1>
            <p className="mt-2 text-[14px] text-muted-foreground">
              {session.user.role === "ADMIN"
                ? "Create your first project from the Admin page to get boards, the page tracker and the wiki."
                : "Ask an admin of your workspace to create the first project."}
            </p>
            {session.user.role === "ADMIN" && (
              <a
                href="/admin"
                className="inline-flex mt-6 h-9 items-center rounded-lg bg-primary px-4 text-[13px] font-medium text-primary-foreground"
              >
                Open Admin
              </a>
            )}
          </div>
        </div>
      </ThemeProvider>
    );
  }

  // Reference data comes from the per-organization data cache (memory-fast);
  // only the personal counts hit the DB per render.
  const [projects, allBoards, users] = await Promise.all([getCachedProjects(), getCachedBoards(), getCachedUsers()]);
  const boards = allBoards
    .filter((b) => b.projectId === activeProject.id)
    .map(({ id, name, slug }) => ({ id, name, slug }));

  // Same semantics as the My Tasks page: primary OR extra assignee, in any
  // column whose category isn't "done" (renaming a column can't break it).
  const [myTasksCount, pendingReviews] = await Promise.all([
    prisma.ticket.count({
      where: {
        OR: [{ assigneeId: session.user.id }, { extraAssignees: { some: { userId: session.user.id } } }],
        column: { category: { not: "DONE" } },
      },
    }),
    getPendingReviewCount(session.user.id),
  ]);

  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange themes={['light', 'dark', 'ocean', 'dracula', 'monokai', 'onedark', 'forest', 'sunset']}>
      <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      <AppBootLoader />
      <TopLoader />
      <div className="flex h-[100dvh] overflow-hidden bg-surface-base">
        <Sidebar
          isAdmin={session.user.role === "ADMIN"}
          isManager={session.user.role === "MANAGER"}
          projects={projects}
          activeProject={activeProject}
          boards={boards}
          users={users}
          myTasksCount={myTasksCount}
          pendingReviews={pendingReviews}
        />
        <main className="flex-1 flex flex-col min-w-0 bg-background h-[100dvh] overflow-hidden lg:h-[calc(100dvh-1rem)] lg:my-2 lg:mr-2 lg:rounded-xl lg:border lg:border-surface-border lg:shadow-card">
          <TopNav 
            displayName={session.user.displayName}
            avatarColor={session.user.avatarColor}
            isAdmin={session.user.role === "ADMIN"}
            projects={projects}
            activeProject={activeProject}
            teamMembersCount={users.length}
            boards={boards.map(({ id, name }) => ({ id, name }))}
          />
          {!session.user.hasVerifiedEmail && <AccountBanner userId={session.user.id} />}
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain relative flex flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
            {children}
          </div>
        </main>
        <MobileTabBar myTasksCount={myTasksCount} pendingReviews={pendingReviews} />
      </div>
    </ThemeProvider>
  );
}
