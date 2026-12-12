/**
 * The ⌘K "Go to" destinations shown on the homepage (DESIGN §5.9). Labels match the app's
 * navigation; descriptions come from the Product page. `short` is the phone/tablet list copy.
 */
import { Banknote, ChartColumn, ClipboardCheck, Github, Server, Settings, SquareCheck, Users, type LucideIcon } from "lucide-react";

export type ShortcutId = "tasks" | "reviews" | "people" | "reports" | "env" | "github" | "expenses" | "admin";

export const SHORTCUTS: { id: ShortcutId; icon: LucideIcon; label: string; hint: string; desc: string; short: string }[] = [
  {
    id: "tasks",
    icon: SquareCheck,
    label: "My Tasks",
    hint: "Your work, across projects",
    desc: "Everything assigned to you across projects, grouped by status, board or due date.",
    short: "Everything assigned to you across projects, grouped by status, board or due date.",
  },
  {
    id: "reviews",
    icon: ClipboardCheck,
    label: "Page Tracker · Reviews",
    hint: "Waiting for your sign-off",
    desc: "Design, development and testing work waiting for your sign-off, in one queue. Approve it or ask for changes.",
    short: "Design, development and testing work waiting for your sign-off, in one queue.",
  },
  {
    id: "people",
    icon: Users,
    label: "People",
    hint: "Workload and presence",
    desc: "What each person has open, what they finished this month and how often they deliver on time, so leads can rebalance work early.",
    short: "What each person has open, what they finished this month and how often they deliver on time.",
  },
  {
    id: "reports",
    icon: ChartColumn,
    label: "Reports",
    hint: "Throughput and on-time delivery",
    desc: "Throughput, on-time delivery and workload by person and board.",
    short: "Throughput, on-time delivery and workload by person and board.",
  },
  {
    id: "env",
    icon: Server,
    label: "Environments",
    hint: "Encrypted project variables",
    desc: "Project environment variables, encrypted at rest, with separate read and write access.",
    short: "Project environment variables, encrypted at rest, with separate read and write access.",
  },
  {
    id: "github",
    icon: Github,
    label: "GitHub Tracker",
    hint: "Commits and contributors",
    desc: "Recent commits, contributors and activity for each project’s repository.",
    short: "Recent commits, contributors and activity for each project’s repository.",
  },
  {
    id: "expenses",
    icon: Banknote,
    label: "Project Expenses",
    hint: "Shared costs, split",
    desc: "Log shared team costs and split them between people.",
    short: "Log shared team costs and split them between people.",
  },
  {
    id: "admin",
    icon: Settings,
    label: "Admin",
    hint: "Roles and board access",
    desc: "Invite people by email, set roles (Admin, Manager, Member) and choose who can open each board.",
    short: "Invite people by email, set roles and choose who can open each board.",
  },
];
