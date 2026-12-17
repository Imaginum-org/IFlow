"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { X, PanelLeftClose, PanelLeftOpen, Plus, Code2, PenTool, Megaphone, Kanban, Trash2, Star } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { OPEN_NAV_EVENT } from "./MobileTabBar";
import type { Board, Project, User } from "@prisma/client";
import { CreateBoardModal } from "../board/CreateBoardModal";
import { ProjectSwitcher } from "./ProjectSwitcher";
import { deleteBoard } from "@/server/actions/board.actions";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useConfirm, useModalOverlay } from "@/components/ui";
import { NAV_GROUPS, canSeeNavItem, type NavItem } from "./nav-config";
import { useViewer } from "./ViewerContext";
import { useOptionalChat } from "@/components/chat/ChatProvider";
import { CompanyMark } from "./CompanyMark";
import { useStarredBoards } from "./StarredBoards";
import type { Branding } from "@/lib/branding";

interface SidebarProps {
  isAdmin: boolean;
  isManager?: boolean;
  projects: Project[];
  activeProject: Project;
  boards: Pick<Board, "id" | "name" | "slug">[];
  users: Pick<User, "id" | "displayName">[];
  myTasksCount?: number;
  /** Page Tracker submissions waiting for the current user's review. */
  pendingReviews?: number;
  /** The company's name, logo and colour ("TCS on IFlow"). */
  branding?: Branding;
}

function getBoardIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.includes("dev")) return Code2;
  if (lower.includes("design")) return PenTool;
  if (lower.includes("marketing") || lower.includes("launch")) return Megaphone;
  return Kanban;
}

export function Sidebar({ isAdmin, isManager, projects, activeProject, boards, users, myTasksCount, pendingReviews, branding }: SidebarProps) {
  const chatUnread = useOptionalChat()?.unread.size ?? 0;
  const pathname = usePathname();
  const router = useRouter();
  const { isPlatformAdmin } = useViewer();
  // Starred boards first (in the order they were listed), as in Jira.
  const { starred } = useStarredBoards();
  const orderedBoards = useMemo(() => [...boards.filter((b) => starred.has(b.id)), ...boards.filter((b) => !starred.has(b.id))], [boards, starred]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsedPref, setCollapsed] = useState(false);
  // null until mounted (SSR): below lg the sidebar is an off-canvas drawer.
  const isDesktop = useIsDesktop();
  // Collapsing is a desktop-only state; the phone drawer is always full width.
  const collapsed = collapsedPref && isDesktop === true;
  const drawerRef = useRef<HTMLElement>(null);
  const [isCreatingBoard, setIsCreatingBoard] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const { confirm: ask, dialog: confirmDialog } = useConfirm();

  // Mobile drawer is opened from the bottom tab bar's "More" button.
  useEffect(() => {
    const open = () => setMobileOpen(true);
    window.addEventListener(OPEN_NAV_EVENT, open);
    return () => window.removeEventListener(OPEN_NAV_EVENT, open);
  }, []);
  // Close the drawer whenever the route changes.
  useEffect(() => setMobileOpen(false), [pathname]);
  // Growing past the breakpoint turns the drawer back into the docked sidebar.
  useEffect(() => {
    if (isDesktop) setMobileOpen(false);
  }, [isDesktop]);
  const drawerOpen = mobileOpen && isDesktop === false;

  const handleDeleteBoard = async (e: React.MouseEvent, boardId: string) => {
    e.preventDefault();
    if (!(await ask({ title: "Delete this board?", description: "All of its columns and issues will be permanently removed.", confirmLabel: "Delete board", danger: true }))) return;
    setIsDeleting(boardId);
    try {
      const res = await deleteBoard(boardId);
      if (res.success) {
        toast.success("Board deleted");
        if (pathname === `/board/${boardId}`) {
          router.push("/overview");
        } else {
          router.refresh();
        }
      } else {
        toast.error(res.error || "Failed to delete board");
      }
    } catch (error) {
      console.error("Delete board failed:", error);
      toast.error("Network error — couldn't delete board");
    }
    setIsDeleting(null);
  };

  const badgeFor = (item: NavItem): number | undefined => {
    if (item.label === "My Tasks") return myTasksCount || undefined;
    if (item.label === "Page Tracker") return pendingReviews || undefined;
    if (item.label === "Chat") return chatUnread || undefined;
    return item.badge;
  };

  const SidebarContent = (
    <nav className="flex flex-col h-full bg-surface-base" aria-label="Main navigation">
      {/* Header — same height as the top bar so the chrome lines up */}
      <div className={cn("h-14 shrink-0 flex items-center", collapsed ? "px-3 justify-center" : "pl-4 pr-2.5 justify-between")}>
        {!collapsed ? (
          <>
            {branding?.name ? (
              // The customer's workspace first, IFlow underneath: "TCS / on IFlow".
              <Link href="/overview" className="flex items-center gap-2.5 min-w-0" aria-label={`${branding.name} on IFlow, go to overview`}>
                <CompanyMark branding={branding} size={30} />
                <span className="min-w-0 leading-tight">
                  <span className="block text-[15px] font-semibold text-foreground tracking-[-0.01em] truncate">{branding.name}</span>
                  <span className="block text-2xs text-muted-foreground">
                    on <span className="font-medium text-foreground/80">IFlow</span>
                  </span>
                </span>
              </Link>
            ) : (
              <Link href="/overview" className="flex items-center gap-2 min-w-0">
                <div className="relative w-5 h-6 flex-shrink-0">
                  <img src="/logo-large.png" alt="IFlow Logo" className="w-full h-full object-contain" />
                </div>
                <span className="text-[17px] font-semibold text-foreground tracking-[-0.02em]">IFlow</span>
              </Link>
            )}
            <button
              onClick={() => setCollapsed(true)}
              className="hidden lg:flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose size={15} />
            </button>
          </>
        ) : (
          <button
            onClick={() => setCollapsed(false)}
            className="group/expand relative hidden lg:flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
            aria-label="Expand sidebar"
            title={branding?.name ? `${branding.name} — expand sidebar` : "Expand sidebar"}
          >
            {branding?.name ? (
              <>
                <span className="group-hover/expand:opacity-0 transition-opacity"><CompanyMark branding={branding} size={26} /></span>
                <PanelLeftOpen size={16} className="absolute opacity-0 group-hover/expand:opacity-100 transition-opacity" />
              </>
            ) : (
              <PanelLeftOpen size={16} />
            )}
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 pb-3 custom-scrollbar">
        {/* Workspace */}
        <div className="mb-3">
          <ProjectSwitcher projects={projects} activeProject={activeProject} collapsed={collapsed} isAdmin={isAdmin} />
        </div>

        {/* Grouped navigation */}
        <div className="space-y-5 mb-5">
          {NAV_GROUPS.map((group) => {
            const items = group.items.filter((i) => canSeeNavItem(i, { isAdmin, isPlatformAdmin }));
            if (items.length === 0) return null;
            return (
              <div key={group.label ?? "main"}>
                {group.label &&
                  (collapsed ? (
                    <div className="h-px bg-surface-border mx-2 mb-2" />
                  ) : (
                    <p className="px-2 mb-1 text-xs font-medium text-tertiary">{group.label}</p>
                  ))}
                <div className="space-y-px">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const isActive = pathname === item.href || (pathname?.startsWith(item.href + "/") ?? false);
                    const badge = badgeFor(item);
                    return (
                      <Link
                        key={item.label}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          "relative flex items-center justify-between h-10 lg:h-8 px-2 rounded-md text-base lg:text-sm transition-colors group",
                          isActive
                            ? "bg-primary/[0.09] text-primary font-medium before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r-full before:bg-primary"
                            : "text-foreground/75 hover:text-foreground hover:bg-foreground/[0.05]",
                          collapsed && "justify-center px-0"
                        )}
                        title={collapsed ? item.label : undefined}
                        aria-current={isActive ? "page" : undefined}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon size={16} className={cn("flex-shrink-0", isActive && "text-primary")} strokeWidth={isActive ? 2 : 1.75} />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </div>
                        {!collapsed && badge ? (
                          <span className="min-w-5 h-[18px] px-1 inline-flex items-center justify-center text-2xs font-medium rounded tabular-nums text-muted-foreground">
                            {badge}
                          </span>
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Boards */}
        <div className="mb-4">
          {!collapsed ? (
            <div className="flex items-center justify-between pl-2 pr-1 mb-1">
              <p className="text-xs font-medium text-tertiary">Boards</p>
              {(isAdmin || isManager) && (
                <button
                  onClick={() => setIsCreatingBoard(true)}
                  className="h-5 w-5 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
                  title="Create new board"
                  aria-label="Create new board"
                >
                  <Plus size={14} />
                </button>
              )}
            </div>
          ) : (
            <div className="h-px bg-surface-border mx-2 mb-2" />
          )}
          <div className="space-y-px">
            {orderedBoards.map((board) => {
              const isStarred = starred.has(board.id);
              const isActive = pathname === `/board/${board.id}` || (pathname?.startsWith(`/board/${board.id}/`) ?? false);
              const BoardIcon = getBoardIcon(board.name);
              return (
                <div key={board.id} className="group relative">
                  <Link
                    href={`/board/${board.id}`}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "relative flex items-center h-10 lg:h-8 px-2 rounded-md text-base lg:text-sm transition-colors",
                      isActive
                        ? "bg-primary/[0.09] text-primary font-medium before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r-full before:bg-primary"
                        : "text-foreground/75 hover:text-foreground hover:bg-foreground/[0.05]",
                      collapsed ? "justify-center px-0" : isAdmin && "pr-8"
                    )}
                    title={collapsed ? board.name : undefined}
                    aria-current={isActive ? "page" : undefined}
                  >
                    <span className="flex items-center gap-2.5 overflow-hidden">
                      <BoardIcon size={15} className={cn("flex-shrink-0", isActive && "text-primary")} strokeWidth={isActive ? 2 : 1.75} />
                      {!collapsed && <span className="truncate">{board.name}</span>}
                      {!collapsed && isStarred && <Star size={11} className="shrink-0 text-amber-500 fill-current" aria-label="Starred" />}
                    </span>
                  </Link>
                  {!collapsed && isAdmin && (
                    <button
                      onClick={(e) => handleDeleteBoard(e, board.id)}
                      disabled={isDeleting === board.id}
                      className={cn(
                        "absolute right-1.5 top-1/2 -translate-y-1/2 h-6 w-6 flex items-center justify-center rounded transition-opacity focus-visible:outline-none focus-visible:shadow-focus",
                        isDeleting === board.id
                          ? "opacity-100 animate-pulse text-red-500"
                          : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 text-muted-foreground hover:text-red-500"
                      )}
                      title="Delete board"
                      aria-label={`Delete board ${board.name}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              );
            })}
            {boards.length === 0 && !collapsed && <p className="px-2 py-1.5 text-xs text-tertiary">No boards yet</p>}
          </div>
        </div>

      </div>

      {/* Footer */}
      {!collapsed && (
        <div className="px-4 h-11 shrink-0 flex items-center justify-between">
          <a
            href="https://imaginumorg.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
            title="Visit Imaginum"
          >
            <img src="/imaginum_logo.png" alt="Imaginum" className="h-4 w-4 rounded-full object-cover opacity-80" />
            <span className="text-xs">IFlow by Imaginum</span>
          </a>
          <span className="text-2xs font-mono text-tertiary select-none">v3.0</span>
        </div>
      )}
    </nav>
  );

  return (
    <>
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-overlay bg-black/40 animate-in fade-in duration-200" onClick={() => setMobileOpen(false)} aria-hidden="true" />
      )}
      {drawerOpen && <DrawerBehaviour drawerRef={drawerRef} onClose={() => setMobileOpen(false)} />}

      {/*
        One element, rendered once: an off-canvas drawer below lg, the docked sidebar from lg up.
        While the drawer is closed it is inert, so its links can't be tabbed to or read out.
      */}
      <aside
        ref={drawerRef}
        tabIndex={-1}
        inert={isDesktop === false && !mobileOpen}
        role={drawerOpen ? "dialog" : undefined}
        aria-modal={drawerOpen ? true : undefined}
        aria-label={drawerOpen ? "Navigation" : undefined}
        className={cn(
          "fixed top-0 left-0 z-overlay h-[100dvh] w-[min(300px,86vw)] flex flex-col bg-surface-base shadow-2xl outline-none",
          "pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] transition-transform duration-300 ease-out",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          "lg:static lg:z-auto lg:transform-none lg:shadow-none lg:h-full lg:flex-shrink-0 lg:p-0 lg:transition-[width]",
          collapsed ? "lg:w-[60px]" : "lg:w-[240px]"
        )}
      >
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden absolute top-3.5 right-3 z-10 h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-surface-hover"
          aria-label="Close navigation"
        >
          <X size={18} />
        </button>
        {SidebarContent}
      </aside>

      {/* Outside the drawer, rendered once. Kit dialogs portal to <body>, so the drawer's
          transform can't clip or misplace them. */}
      {confirmDialog}
      {isCreatingBoard && <CreateBoardModal projectId={activeProject.id} users={users} onClose={() => setIsCreatingBoard(false)} />}
    </>
  );
}

/** Escape, focus trap, scroll lock and focus return for the open phone drawer. */
function DrawerBehaviour({ drawerRef, onClose }: { drawerRef: React.RefObject<HTMLElement | null>; onClose: () => void }) {
  useModalOverlay(drawerRef, onClose);
  return null;
}

function useIsDesktop(): boolean | null {
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isDesktop;
}
