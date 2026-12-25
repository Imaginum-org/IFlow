import { hasTool, toolOfPath } from "@/lib/tools";
import type { Role } from "@prisma/client";
import {
  Users,
  UsersRound,
  BarChart2,
  Settings,
  Home,
  CheckSquare,
  Github,
  Calendar,
  Server,
  Rocket,
  Banknote,
  BookOpen,
  Layers,
  ClipboardCheck,
  Gauge,
  User,
  Video,
  MessagesSquare,
  ListFilter,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  adminOnly?: boolean;
  /** Only IFlow staff (isPlatformAdmin) see it, e.g. IFlow's own deployments. */
  staffOnly?: boolean;
  badge?: number;
  /** Page title + subtitle shown in the top bar for this route. */
  subtitle?: string;
}

export interface NavGroup {
  label: string | null;
  items: NavItem[];
}

// Single source of truth for the sidebar, the top-bar title and the command palette.
export const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [
      { label: "Overview", href: "/overview", icon: Home, subtitle: "Here’s what’s happening across your projects" },
      { label: "Chat", href: "/chat", icon: MessagesSquare, subtitle: "Channels and direct messages, tied to your issues" },
      { label: "My Tasks", href: "/my-tasks", icon: CheckSquare, subtitle: "Your assigned tasks across all boards" },
      { label: "All issues", href: "/issues", icon: ListFilter, subtitle: "Every issue you can open, across boards: filter, bulk edit and export" },
    ],
  },
  {
    label: "Work",
    items: [
      { label: "Page Tracker", href: "/page-tracker", icon: Layers, subtitle: "Design, development and testing — with an owner on every item" },
      { label: "Docs", href: "/docs", icon: BookOpen, subtitle: "Your team’s pages, Google Docs, Word documents and files" },
      { label: "Calendar", href: "/calendar", icon: Calendar, subtitle: "Your team’s schedule and deadlines" },
      { label: "Meetings", href: "/meetings", icon: Video, subtitle: "Schedule Google Meet calls — one-time or recurring" },
    ],
  },
  {
    label: "Team",
    items: [
      { label: "People", href: "/people", icon: Users, subtitle: "Your team members" },
      { label: "Teams", href: "/teams", icon: UsersRound, subtitle: "Groups of people who work together" },
      { label: "Reports", href: "/reports", icon: BarChart2, subtitle: "Team throughput and productivity" },
      { label: "Project Expenses", href: "/expenses", icon: Banknote, subtitle: "Track expenses and shared splits" },
    ],
  },
  {
    label: "Engineering",
    items: [
      { label: "GitHub Tracker", href: "/github", icon: Github, subtitle: "Live statistics and commits from any public repository" },
      { label: "Environments", href: "/environments", icon: Server, subtitle: "Secure environment variables and secrets" },
      { label: "Deployments", href: "/deployments", icon: Rocket, staffOnly: true, subtitle: "Live infrastructure status and logs" },
    ],
  },
  {
    label: null,
    items: [
      { label: "Admin", href: "/admin", icon: Settings, adminOnly: true, subtitle: "Global settings and configuration" },
    ],
  },
];

/** Whether this viewer may see a nav entry: their role allows it, and no admin turned the tool off for them. */
export function canSeeNavItem(item: Pick<NavItem, "href" | "adminOnly" | "staffOnly">, viewer: { role: Role; isPlatformAdmin: boolean; toolsOff: readonly string[] }): boolean {
  if (item.adminOnly && viewer.role !== "ADMIN") return false;
  if (item.staffOnly && !viewer.isPlatformAdmin) return false;
  const tool = toolOfPath(item.href);
  return !tool || hasTool(viewer, tool);
}

/** Deep links only the command palette offers (not shown in the sidebar). */
export const PALETTE_EXTRAS: NavItem[] = [
  { label: "Page Tracker · My Work", href: "/page-tracker/my-work", icon: User },
  { label: "Page Tracker · Reviews", href: "/page-tracker/reviews", icon: ClipboardCheck },
  { label: "Page Tracker · Team workload", href: "/page-tracker/workload", icon: Gauge },
  { label: "Profile", href: "/profile", icon: User },
];
