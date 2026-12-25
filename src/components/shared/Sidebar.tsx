"use client";

import Link from "next/link";
import { APP_VERSION } from "@/lib/version";
import { usePathname, useRouter } from "next/navigation";
import { X, PanelLeftClose, PanelLeftOpen, Plus, Code2, PenTool, Megaphone, Kanban, Trash2, Star, StarOff, ChevronRight, CircleHelp, Clock, Ellipsis, MoreHorizontal, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { OPEN_NAV_EVENT } from "./MobileTabBar";
import { OPEN_WHATS_NEW_EVENT } from "./HelpMenu";
import type { Board, Project, User } from "@prisma/client";
import { CreateBoardModal } from "../board/CreateBoardModal";
import { ProjectSwitcher } from "./ProjectSwitcher";
import { deleteBoard } from "@/server/actions/board.actions";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { boardTile } from "@/components/shared/board-tile";
import { Menu, MenuItem, MenuSeparator, useConfirm, useModalOverlay } from "@/components/ui";
import { flip, navPrefsCookie, shortBoardList, type NavPrefs } from "@/lib/nav-prefs";
import { RECENT_ISSUES_EVENT, readRecentIssues, type RecentIssue } from "@/lib/shortcuts/recent-issues";
import { CustomizeSidebar } from "./CustomizeSidebar";
import { NAV_GROUPS, canSeeNavItem, type NavItem } from "./nav-config";
import { useViewer } from "./ViewerContext";
import { useOptionalChat } from "@/components/chat/ChatProvider";
import { CompanyMark } from "./CompanyMark";
import { LogoMark } from "./LogoMark";
import { Sketch } from "@/components/sketch";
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
  /** Folded sections, hidden pages and width, from the cookie. */
  prefs: NavPrefs;
}

const ROW = "relative flex items-center h-10 lg:h-8 px-2 rounded-lg text-base lg:text-sm transition-colors focus-visible:outline-none focus-visible:shadow-focus";
const ROW_ON = "bg-chrome-active text-chrome-active-fg font-semibold shadow-sm";
const ROW_OFF = "text-foreground/80 hover:text-foreground hover:bg-foreground/[0.09]";
const RECENT = "Recent";
const MORE = "More";

function getBoardIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.includes("dev")) return Code2;
  if (lower.includes("design")) return PenTool;
  if (lower.includes("marketing") || lower.includes("launch")) return Megaphone;
  return Kanban;
}

export function Sidebar({ isAdmin, isManager, projects, activeProject, boards, users, myTasksCount, pendingReviews, branding, prefs: savedPrefs }: SidebarProps) {
  const chatUnread = useOptionalChat()?.unread.size ?? 0;
  const pathname = usePathname();
  const router = useRouter();
  const viewer = useViewer();
  const viewerId = viewer.id;
  // Starred boards first (in the order they were listed), as in Jira.
  const { starred, toggle: toggleStar } = useStarredBoards();
  const activeBoardId = pathname?.match(/^\/board\/([^/]+)/)?.[1] ?? null;
  const [allBoards, setAllBoards] = useState(false);
  const shortList = useMemo(() => shortBoardList(boards, starred, activeBoardId), [boards, starred, activeBoardId]);
  const fullList = useMemo(() => shortBoardList(boards, starred, null, boards.length), [boards, starred]);
  const shownBoards = allBoards ? fullList : shortList;
  // Layout choices: applied at once, remembered in the cookie the server reads.
  const [prefs, setPrefs] = useState(savedPrefs);
  const savePrefs = (next: NavPrefs) => {
    setPrefs(next);
    document.cookie = navPrefsCookie(next);
  };
  const [customizing, setCustomizing] = useState(false);
  // These two start folded and are not remembered: they are for a quick look.
  const [recentOpen, setRecentOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [recent, setRecent] = useState<RecentIssue[]>([]);
  useEffect(() => {
    if (!recentOpen) return;
    const read = () => setRecent(readRecentIssues(viewerId).slice(0, 6));
    read();
    window.addEventListener(RECENT_ISSUES_EVENT, read);
    return () => window.removeEventListener(RECENT_ISSUES_EVENT, read);
  }, [recentOpen, viewerId]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const setCollapsed = (rail: boolean) => savePrefs({ ...prefs, rail });
  // null until mounted (SSR): below lg the sidebar is an off-canvas drawer.
  const isDesktop = useIsDesktop();
  // Collapsing is a desktop-only state; the phone drawer is always full width.
  const collapsed = prefs.rail && isDesktop !== false;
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

  const handleDeleteBoard = async (boardId: string) => {
    if (!(await ask({ title: "Delete this board?", description: "All of its columns and issues will be permanently removed.", confirmLabel: "Delete board", danger: true }))) return;
    setIsDeleting(boardId);
    try {
      const res = await deleteBoard(boardId);
      if (res.success) {
        toast.success("Board deleted");
        if (activeBoardId === boardId) {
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

  const isActive = (href: string) => pathname === href || (pathname?.startsWith(href + "/") ?? false);
  const groups = NAV_GROUPS.map((g) => ({ label: g.label, items: g.items.filter((i) => canSeeNavItem(i, viewer)) }));
  // The page you are on is never hidden or folded away.
  const isHidden = (i: NavItem) => prefs.hidden.includes(i.href) && !isActive(i.href);
  const more = groups.flatMap((g) => g.items).filter(isHidden);

  const navRow = (item: NavItem) => {
    const Icon = item.icon;
    const active = isActive(item.href);
    const badge = badgeFor(item);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileOpen(false)}
        className={cn(ROW, "justify-between", active ? ROW_ON : ROW_OFF, collapsed && "justify-center px-0")}
        title={collapsed ? item.label : undefined}
        aria-label={collapsed ? item.label : undefined}
        aria-current={active ? "page" : undefined}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Icon size={16} className="flex-shrink-0" strokeWidth={active ? 2.25 : 1.75} />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </span>
        {!collapsed && badge ? (
          <span className={cn("min-w-5 h-[18px] px-1.5 inline-flex items-center justify-center text-2xs font-semibold rounded-full tabular-nums", active ? "bg-chrome-active-fg/10" : item.label === "My Tasks" ? "bg-foreground/[0.12] text-foreground/90" : "bg-marker text-marker-ink")}>{badge}</span>
        ) : null}
        {collapsed && badge ? <span aria-hidden className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-primary" /> : null}
      </Link>
    );
  };

  /** A row that opens a short list under itself ("Recent", "More"). */
  const foldRow = (label: string, Icon: React.ElementType, open: boolean, toggle: () => void) => (
    <button type="button" onClick={toggle} aria-expanded={open} className={cn(ROW, ROW_OFF, "w-full gap-2.5 text-left")}>
      <Icon size={16} className="flex-shrink-0" strokeWidth={1.75} />
      <span className="flex-1 truncate">{label}</span>
      <ChevronRight size={14} className={cn("text-muted-foreground transition-transform", open && "rotate-90")} />
    </button>
  );

  const heading = (label: string, attention: boolean, extra?: React.ReactNode) => {
    if (collapsed) return <div className="h-px bg-surface-border mx-2 mb-2" />;
    const open = !prefs.closed.includes(label);
    return (
      <div className="flex items-center justify-between pr-1 mb-0.5">
        <button
          type="button"
          onClick={() => savePrefs({ ...prefs, closed: flip(prefs.closed, label) })}
          aria-expanded={open}
          className="group/head flex flex-1 items-center gap-1 h-7 lg:h-6 px-2 rounded-md text-xs font-medium text-tertiary hover:text-foreground focus-visible:outline-none focus-visible:shadow-focus"
        >
          {label}
          <ChevronRight size={12} className={cn("transition-[transform,opacity]", open ? "rotate-90 opacity-0 group-hover/head:opacity-100 group-focus-visible/head:opacity-100 [@media(hover:none)]:opacity-100" : "opacity-100")} />
          {!open && attention && <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="Something new" role="img" />}
        </button>
        {extra}
      </div>
    );
  };

  const SidebarContent = (
    <nav className="relative flex flex-col h-full" aria-label="Main navigation">
      {/* Header — same height as the top bar so the chrome lines up */}
      <div className={cn("h-[52px] shrink-0 flex items-center", collapsed ? "px-3 justify-center" : "pl-4 pr-2.5 justify-between")}>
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
                <LogoMark className="h-6 w-auto shrink-0 text-white" />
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

        <div className="space-y-4 pb-2">
          <div className="space-y-px">
            {groups[0]!.items.filter((i) => !isHidden(i)).map(navRow)}
            {!collapsed && foldRow(RECENT, Clock, recentOpen, () => setRecentOpen((o) => !o))}
            {!collapsed && recentOpen && (
              <ul className="ml-4 border-l border-surface-border pl-1.5">
                {recent.map((i) => (
                  <li key={i.id}>
                    <Link href={`/browse/${i.key}`} onClick={() => setMobileOpen(false)} title={i.title} className={cn(ROW, ROW_OFF, "gap-2")}>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{i.key}</span>
                      <span className="truncate">{i.title}</span>
                    </Link>
                  </li>
                ))}
                {recent.length === 0 && <li className="px-2 py-1.5 text-xs text-tertiary">Issues you open show up here.</li>}
              </ul>
            )}
          </div>

          {/* Boards: high up, because this is where the work is. */}
          <div>
            {heading(
              "Boards",
              false,
              (isAdmin || isManager) && (
                <button
                  onClick={() => setIsCreatingBoard(true)}
                  className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:shadow-focus"
                  title="Create new board"
                  aria-label="Create new board"
                >
                  <Plus size={14} />
                </button>
              )
            )}
            <div className="space-y-px">
              {shownBoards
                .filter((b) => collapsed || !prefs.closed.includes("Boards") || b.id === activeBoardId)
                .map((board) => {
                  const isStarred = starred.has(board.id);
                  const active = board.id === activeBoardId;
                  const BoardIcon = getBoardIcon(board.name);
                  return (
                    <div key={board.id} className={cn("group relative", active && "text-chrome-active-fg")}>
                      <Link
                        href={`/board/${board.id}`}
                        onClick={() => setMobileOpen(false)}
                        className={cn(ROW, active ? ROW_ON : ROW_OFF, collapsed ? "justify-center px-0" : "pr-8")}
                        title={collapsed ? board.name : undefined}
                        aria-label={collapsed ? board.name : undefined}
                        aria-current={active ? "page" : undefined}
                      >
                        <span className="flex items-center gap-2.5 overflow-hidden">
                          <span className={cn("flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] text-marker-ink", boardTile(board.id))}>
                            <BoardIcon size={12} strokeWidth={2.25} />
                          </span>
                          {!collapsed && <span className="truncate">{board.name}</span>}
                          {!collapsed && isStarred && <Star size={11} className={cn("shrink-0 fill-current", active ? "text-amber-500" : "text-marker")} aria-label="Starred" />}
                        </span>
                      </Link>
                      {!collapsed && (
                        <Menu
                          label={`Actions for ${board.name}`}
                          wrapperClassName="!absolute right-1 top-1/2 -translate-y-1/2 has-[[aria-expanded=true]]:z-10"
                          trigger={(p) => (
                            <button
                              {...p}
                              type="button"
                              disabled={isDeleting === board.id}
                              aria-label={`Actions for ${board.name}`}
                              className="h-6 w-6 flex items-center justify-center rounded text-inherit hover:bg-[color-mix(in_srgb,currentColor_14%,transparent)] transition-opacity opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100 focus-visible:outline-none focus-visible:shadow-focus"
                            >
                              <MoreHorizontal size={14} />
                            </button>
                          )}
                        >
                          <MenuItem icon={isStarred ? <StarOff size={15} /> : <Star size={15} />} onSelect={() => toggleStar(board.id, board.name)}>
                            {isStarred ? "Remove star" : "Star, keep on top"}
                          </MenuItem>
                          {isAdmin && (
                            <>
                              <MenuSeparator />
                              <MenuItem danger icon={<Trash2 size={15} />} onSelect={() => void handleDeleteBoard(board.id)}>Delete board</MenuItem>
                            </>
                          )}
                        </Menu>
                      )}
                    </div>
                  );
                })}
              {!collapsed && !prefs.closed.includes("Boards") && boards.length > shortList.length && (
                <button type="button" onClick={() => setAllBoards((a) => !a)} aria-expanded={allBoards} className={cn(ROW, "w-full gap-2.5 text-muted-foreground hover:text-foreground hover:bg-foreground/[0.05]")}>
                  <Ellipsis size={15} className="shrink-0" /> {allBoards ? "Show fewer" : `Show all ${boards.length} boards`}
                </button>
              )}
              {boards.length === 0 && !collapsed && <p className="px-2 py-1.5 text-xs text-tertiary">No boards yet</p>}
            </div>
          </div>

          {groups.slice(1).map((group) => {
            const items = group.items.filter((i) => !isHidden(i));
            if (items.length === 0) return null;
            const folded = !collapsed && group.label !== null && prefs.closed.includes(group.label);
            return (
              <div key={group.label ?? items[0]!.href}>
                {group.label ? heading(group.label, items.some((i) => !!badgeFor(i))) : <div className="h-px bg-surface-border mx-2 mb-2" />}
                <div className="space-y-px">{items.filter((i) => !folded || isActive(i.href)).map(navRow)}</div>
              </div>
            );
          })}

          {!collapsed && (
            <div className="space-y-px">
              {more.length > 0 && foldRow(MORE, Ellipsis, moreOpen, () => setMoreOpen((o) => !o))}
              {more.length > 0 && moreOpen && <div className="ml-4 border-l border-surface-border pl-1.5">{more.map(navRow)}</div>}
              <button type="button" onClick={() => setCustomizing(true)} className={cn(ROW, "w-full gap-2.5 text-muted-foreground hover:text-foreground hover:bg-foreground/[0.05]")}>
                <SlidersHorizontal size={15} className="shrink-0" /> Customize sidebar
              </button>
              {/* Phones have no Help button in the top bar. */}
              <a href="/help" target="_blank" rel="noopener" className={cn(ROW, "sm:hidden gap-2.5 text-muted-foreground hover:text-foreground hover:bg-foreground/[0.05]")}>
                <CircleHelp size={15} className="shrink-0" /> IFlow docs
              </a>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      {!collapsed && (
        <div className="relative px-4 h-11 shrink-0 flex items-center justify-between">
          {/* A chalk drawing in the empty corner; tall windows only, so it never sits under links. */}
          <Sketch name="plane" className="hidden [@media(min-height:960px)]:lg:block absolute right-3 bottom-11 w-24 opacity-25 pointer-events-none" />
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
          <button
            type="button"
            title="What’s new"
            aria-label={`What’s new. IFlow ${APP_VERSION}`}
            onClick={() => {
              setMobileOpen(false);
              window.dispatchEvent(new CustomEvent(OPEN_WHATS_NEW_EVENT));
            }}
            className="py-1 text-2xs tabular-nums text-muted-foreground hover:text-foreground transition-colors rounded focus-visible:outline-none focus-visible:shadow-focus"
          >
            v{APP_VERSION}
          </button>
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
          "fixed top-0 left-0 z-overlay h-[100dvh] w-[min(300px,86vw)] flex flex-col chrome bg-chrome outline-none",
          "pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] transition-transform duration-300 ease-out",
          mobileOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full",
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
      {customizing && (
        <CustomizeSidebar
          groups={groups}
          hidden={prefs.hidden}
          onSave={(hidden) => {
            savePrefs({ ...prefs, hidden });
            setCustomizing(false);
          }}
          onClose={() => setCustomizing(false)}
        />
      )}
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
