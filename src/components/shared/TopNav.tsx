"use client";

import { KeyRound, LogOut, Plus, User as UserIcon, Search } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState, useEffect, useMemo, useCallback } from "react";
import { signOut } from "next-auth/react";
import type { Project } from "@prisma/client";
import { ThemeToggle } from "./ThemeToggle";
import { NotificationBell } from "./NotificationBell";
import { DeploymentIndicator } from "./DeploymentIndicator";
import { CommandPalette } from "./CommandPalette";
import { CREATE_ISSUE_EVENT, CreateIssueHost, type CreateBoardChoice } from "@/components/board/CreateIssueDialog";
import { KeyboardShortcuts } from "./KeyboardShortcuts";
import { NAV_GROUPS } from "./nav-config";
import { useViewer } from "./ViewerContext";
import { setOffline } from "@/server/actions/ping";
import { Button, Dialog, Kbd, Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui";
import { avatarTextColor } from "./avatar-text";

interface TopNavProps {
  displayName: string;
  avatarColor: string;
  isAdmin: boolean;
  /** Workspace role, shown in the account menu. Falls back to Admin/Member from isAdmin. */
  role?: "ADMIN" | "MANAGER" | "MEMBER";
  projects: Project[];
  activeProject: Project;
  teamMembersCount?: number;
  boards?: { id: string; name: string }[];
  /** Every board the viewer can open, in all projects: where the Create dialog can put an issue. */
  createBoards?: CreateBoardChoice[];
}

const TRACKER_SUBTITLES: Record<string, string> = {
  "/page-tracker/my-work": "Everything you own or need to act on",
  "/page-tracker/reviews": "Submissions waiting for your decision",
  "/page-tracker/workload": "Where open work sits across the team",
};

const ROLE_LABEL = { ADMIN: "Admin", MANAGER: "Manager", MEMBER: "Member" } as const;

/** Dispatch on window to open the ⌘K palette from anywhere in the app (e.g. Overview's search). */
export const OPEN_PALETTE_EVENT = "iflow:open-palette";

export function TopNav({ displayName, avatarColor, isAdmin, role, projects, activeProject, teamMembersCount = 0, boards = [], createBoards = [] }: TopNavProps) {
  const pathname = usePathname() ?? "";
  const { isPlatformAdmin } = useViewer();
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const openSearch = useCallback(() => setPaletteOpen(true), []);
  const [isMac, setIsMac] = useState(false);

  const initials = displayName
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    const openPalette = () => setPaletteOpen(true);
    document.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, openPalette);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, openPalette);
    };
  }, []);

  const handleLogoutConfirm = async () => {
    setIsLoggingOut(true);
    await setOffline();
    await signOut({ callbackUrl: "/login" });
  };

  // Title + subtitle come from the same config as the sidebar, so they can never disagree.
  const { title, subtitle } = useMemo(() => {
    const flat = NAV_GROUPS.flatMap((g) => g.items);
    const match = flat.find((i) => pathname === i.href || pathname.startsWith(i.href + "/"));
    if (pathname.startsWith("/board/")) {
      const boardId = pathname.split("/")[2];
      return { title: boards.find((b) => b.id === boardId)?.name ?? "Board", subtitle: "" };
    }
    if (pathname.startsWith("/profile")) return { title: "Profile", subtitle: "Manage your account settings" };
    if (pathname.startsWith("/import")) return { title: "Import issues", subtitle: "From Jira or Trello" };
    if (pathname.startsWith("/people")) {
      return { title: "People", subtitle: `${teamMembersCount} active team member${teamMembersCount !== 1 ? "s" : ""}` };
    }
    if (pathname.startsWith("/page-tracker")) {
      return { title: "Page Tracker", subtitle: TRACKER_SUBTITLES[pathname] ?? match?.subtitle ?? "" };
    }
    return { title: match?.label ?? "Overview", subtitle: match?.subtitle ?? "" };
  }, [pathname, teamMembersCount, boards]);

  return (
    <>
      <header className="flex items-center justify-between gap-3 pl-4 pr-2 sm:pr-3 lg:pl-6 lg:pr-4 h-14 shrink-0 pt-[env(safe-area-inset-top)] box-content border-b border-surface-border bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75 sticky top-0 z-sticky">
        <div className="min-w-0 flex items-center gap-2.5">
          <img src="/logo-large.png" alt="" className="lg:hidden h-6 w-auto shrink-0" />
          <h1 className="text-md font-semibold text-foreground tracking-[-0.01em] truncate">{title}</h1>
          {subtitle && <p className="text-sm text-muted-foreground truncate hidden xl:block self-end pb-px">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="primary"
            size="sm"
            onClick={() => window.dispatchEvent(new CustomEvent(CREATE_ISSUE_EVENT, { detail: {} }))}
            className="mr-1.5 hidden sm:inline-flex"
            title="Create issue (C)"
          >
            <Plus size={14} strokeWidth={2.25} />
            Create
          </Button>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent(CREATE_ISSUE_EVENT, { detail: {} }))}
            className="sm:hidden h-8 w-8 flex items-center justify-center rounded-lg bg-primary text-primary-foreground"
            aria-label="Create issue"
          >
            <Plus size={16} />
          </button>
          {/* Command palette trigger */}
          <button
            onClick={() => setPaletteOpen(true)}
            className="hidden md:flex items-center gap-2 h-8 pl-2.5 pr-1.5 w-60 mr-2 rounded-[10px] border border-border bg-surface-elevated shadow-chip text-muted-foreground hover:border-foreground/25 hover:text-foreground transition-colors"
            aria-label="Open command palette"
          >
            <Search size={14} />
            <span className="text-sm flex-1 text-left">Search or jump to…</span>
            <Kbd>{isMac ? "⌘" : "Ctrl"} K</Kbd>
          </button>
          <button
            onClick={() => setPaletteOpen(true)}
            className="md:hidden h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover"
            aria-label="Search"
          >
            <Search size={15} />
          </button>

          <ThemeToggle />

          {/* IFlow's own infrastructure: IFlow staff only. */}
          {isPlatformAdmin && (
            <span className="hidden md:contents">
              <DeploymentIndicator />
            </span>
          )}
          <NotificationBell />

          {/* Profile */}
          <Menu
            label="Account"
            wrapperClassName="ml-1.5"
            className="w-60 p-0 overflow-hidden"
            trigger={(props) => (
              <button {...props} className="relative rounded-full focus-visible:outline-none focus-visible:shadow-focus" aria-label="Account menu">
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center text-white text-2xs font-semibold ring-2 ring-transparent hover:ring-foreground/15 transition-shadow"
                  style={{ background: avatarColor, color: avatarTextColor(avatarColor) }}
                >
                  {initials}
                </span>
              </button>
            )}
          >
            <MenuLabel className="px-3 py-3 border-b border-surface-border flex items-center gap-2.5">
              <span
                className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-semibold flex-shrink-0"
                style={{ background: avatarColor, color: avatarTextColor(avatarColor) }}
                aria-hidden="true"
              >
                {initials}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground truncate">{displayName}</span>
                <span className="block text-xs font-normal text-muted-foreground truncate">{ROLE_LABEL[role ?? (isAdmin ? "ADMIN" : "MEMBER")]}</span>
              </span>
            </MenuLabel>
            <div className="p-1.5 space-y-0.5">
              <MenuItem href="/profile" icon={<UserIcon size={15} />}>
                Profile
              </MenuItem>
              <MenuItem href="/change-password" icon={<KeyRound size={15} />}>
                Change password
              </MenuItem>
              <MenuSeparator />
              <MenuItem danger icon={<LogOut size={15} />} onSelect={() => setLogoutModalOpen(true)}>
                Log out
              </MenuItem>
            </div>
          </Menu>
        </div>
      </header>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        isAdmin={isAdmin}
        boards={boards}
        projects={projects}
        activeProjectId={activeProject.id}
      />
      <CreateIssueHost boards={createBoards} activeProjectId={activeProject.id} />
      <KeyboardShortcuts onOpenSearch={openSearch} />

      {logoutModalOpen && (
        <Dialog
          size="sm"
          title="Log out of IFlow?"
          description="You’ll be redirected to the login page."
          onClose={() => !isLoggingOut && setLogoutModalOpen(false)}
          footer={
            <>
              <Button onClick={() => setLogoutModalOpen(false)} disabled={isLoggingOut}>
                Cancel
              </Button>
              <Button variant="primary" className="!bg-red-600 !text-white" loading={isLoggingOut} onClick={handleLogoutConfirm}>
                {isLoggingOut ? "Logging out…" : "Log out"}
              </Button>
            </>
          }
        >
          <p className="text-sm text-muted-foreground leading-relaxed">Any unsaved changes in open panels will be lost.</p>
        </Dialog>
      )}
    </>
  );
}
