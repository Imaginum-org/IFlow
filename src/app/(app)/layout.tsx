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
  getCachedBranding,
} from "@/lib/queries";
import { unreadChannelIds } from "@/lib/chat/service";
import { ChatProvider } from "@/components/chat/ChatProvider";
import { DesktopBridge } from "@/components/shared/DesktopBridge";
import { getPendingReviewCount } from "@/lib/page-tracker/queries";
import { AccountBanner } from "@/components/shared/AccountBanner";
import { TopLoader } from "@/components/shared/TopLoader";
import { MobileTabBar } from "@/components/shared/MobileTabBar";
import { Sketch } from "@/components/sketch";
import { CreateFirstProjectForm } from "@/components/shared/CreateFirstProjectForm";
import { ViewerProvider } from "@/components/shared/ViewerContext";
import { cookies } from "next/headers";
import { NAV_COOKIE, parseNavPrefs } from "@/lib/nav-prefs";
import { StarredBoardsProvider } from "@/components/shared/StarredBoards";
import { ServerClockProvider } from "@/components/shared/clock";
import { hasTool } from "@/lib/tools";

// Theme and toasts come from the single root <Providers> (src/components/Providers.tsx).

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

  const isAdmin = session.user.role === "ADMIN";
  const viewer = {
    id: session.user.id,
    displayName: session.user.displayName,
    avatarColor: session.user.avatarColor,
    role: session.user.role,
    isPlatformAdmin: !!session.user.isPlatformAdmin,
    toolsOff: session.user.toolsOff,
  };
  const chatOn = hasTool(session.user, "chat");

  if (!activeProject) {
    // Every part of the app lives inside a project, so this is the only way forward.
    return (
      <main id="main-content" className="min-h-[100dvh] flex items-center justify-center p-3 sm:p-10 bg-[hsl(var(--chrome))] text-foreground">
        <div className="sheet w-full max-w-lg rounded-2xl bg-surface-elevated p-6 sm:p-10 shadow-sheet">
          <Sketch name="board" draw className="w-48 -ml-2 mb-5 text-foreground" />
          <h1 className="page-title">
            {isAdmin ? "Create your first project" : `${session.user.orgName} has no projects yet`}
          </h1>
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            {isAdmin
              ? `Boards, the page tracker and docs all live inside a project. Start one for ${session.user.orgName}; you can add more later.`
              : "Boards, the page tracker and docs all live inside a project. Ask an admin of your workspace to create the first one, then reload this page."}
          </p>
          {isAdmin && <CreateFirstProjectForm />}
        </div>
      </main>
    );
  }

  // Reference data comes from the per-organization data cache (memory-fast);
  // only the personal counts hit the DB per render.
  const [projects, allBoards, users, branding] = await Promise.all([getCachedProjects(), getCachedBoards(), getCachedUsers(), getCachedBranding()]);
  const boards = allBoards
    .filter((b) => b.projectId === activeProject.id)
    .map(({ id, name, slug }) => ({ id, name, slug }));

  // Same semantics as the My Tasks page: primary OR extra assignee, in any
  // column whose category isn't "done" (renaming a column can't break it).
  const [myTasksCount, pendingReviews, chatUnread, stars] = await Promise.all([
    prisma.ticket.count({
      where: {
        OR: [{ assigneeId: session.user.id }, { extraAssignees: { some: { userId: session.user.id } } }],
        column: { category: { not: "DONE" } },
      },
    }),
    hasTool(session.user, "tracker") ? getPendingReviewCount(session.user.id) : 0,
    chatOn ? unreadChannelIds(session.user.id) : [],
    prisma.boardStar.findMany({ where: { userId: session.user.id }, orderBy: { createdAt: "asc" }, select: { boardId: true } }),
  ]);

  return (
    <ViewerProvider value={viewer}>
      <StarredBoardsProvider initial={stars.map((s) => s.boardId)}>
      <ChatProvider userId={session.user.id} initialUnread={chatUnread} enabled={chatOn}>
      {/* The render time and zone, replayed by the browser while hydrating so
          relative times and due-date colours match the server's HTML. */}
      <ServerClockProvider now={Date.now()} timeZone={Intl.DateTimeFormat().resolvedOptions().timeZone}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-skip focus:rounded-lg focus:bg-popover focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-pop focus:outline-none focus-visible:shadow-focus"
      >
        Skip to main content
      </a>
      <TopLoader />
      <DesktopBridge />
      <div className="flex h-[100dvh] overflow-hidden bg-chrome">
        <Sidebar
          isAdmin={isAdmin}
          isManager={session.user.role === "MANAGER"}
          projects={projects}
          activeProject={activeProject}
          boards={boards}
          users={users}
          myTasksCount={myTasksCount}
          pendingReviews={pendingReviews}
          branding={branding}
          prefs={parseNavPrefs((await cookies()).get(NAV_COOKIE)?.value)}
        />
        <main className="flex-1 flex flex-col min-w-0 h-[100dvh] overflow-hidden">
          <TopNav
            displayName={session.user.displayName}
            avatarColor={session.user.avatarColor}
            isAdmin={isAdmin}
            role={session.user.role}
            projects={projects}
            activeProject={activeProject}
            teamMembersCount={users.length}
            workspace={branding.name}
            boards={boards.map(({ id, name }) => ({ id, name }))}
            createBoards={allBoards.flatMap((b) => {
              const project = projects.find((p) => p.id === b.projectId);
              return project ? [{ id: b.id, name: b.name, key: b.key, projectId: b.projectId, projectName: project.name }] : [];
            })}
          />
          {/* The work: one white sheet lying on the petrol frame. */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-background rounded-t-2xl lg:rounded-2xl lg:mr-2 lg:mb-2 shadow-sheet">
          {!session.user.hasVerifiedEmail && <AccountBanner userId={session.user.id} />}
          <div
            id="main-content"
            tabIndex={-1}
            className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain relative flex flex-col focus:outline-none pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
            {children}
          </div>
          </div>
        </main>
        <MobileTabBar myTasksCount={myTasksCount} pendingReviews={pendingReviews} />
      </div>
      </ServerClockProvider>
      </ChatProvider>
      </StarredBoardsProvider>
    </ViewerProvider>
  );
}
