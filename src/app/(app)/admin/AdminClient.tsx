"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Plus, Search, ShieldCheck, SlidersHorizontal, UserX, Users, UserCheck, Crown, Upload } from "lucide-react";
import { Avatar, DepartmentTag } from "@/components/shared";
import { CreateUserModal } from "@/app/(app)/people/CreateUserModal";
import { Badge, Button, buttonStyles, Card, EmptyState, IconButton, Input, SectionLabel, Select, StatCard, StatGroup } from "@/components/ui";
import type { Branding } from "@/lib/branding";
import { WorkspaceBrandingCard } from "./WorkspaceBrandingCard";
import { DefaultAccessCard } from "./DefaultAccessCard";
import { GithubCard } from "./GithubCard";
import { AdminHeader } from "./AdminHeader";
import { DeactivateDialog, ReactivateDialog, ResetPasswordDialog, RoleDialog, type Role } from "./person-dialogs";
import type { AccessDefaults } from "@/lib/authz/default-access";
import type { GithubAdminView } from "@/lib/github-app/admin-view";
import Link from "next/link";
import { Suspense } from "react";

interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  department: "DEV" | "DESIGN" | "MARKETING" | "GENERAL";
  avatarColor: string;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: Date;
}

interface AdminClientProps {
  users: AdminUser[];
  currentUserId: string;
  branding: Branding;
  accessDefaults: AccessDefaults;
  github: GithubAdminView;
}

const ROLE_TONE = { ADMIN: "primary", MANAGER: "purple", MEMBER: "neutral" } as const;

export function AdminClient({ users, currentUserId, branding, accessDefaults, github }: AdminClientProps) {
  const router = useRouter();
  const [showCreate, setShowCreate] = useState(false);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | Role>("all");

  // One dialog at a time; the table shows the result once the page has refreshed.
  const [dialog, setDialog] = useState<{ kind: "password" | "deactivate" | "reactivate"; user: AdminUser } | { kind: "role"; user: AdminUser; role: Role } | null>(null);
  const close = () => setDialog(null);
  const done = () => {
    setDialog(null);
    router.refresh();
  };

  const stats = useMemo(
    () => ({
      total: users.length,
      active: users.filter((u) => u.isActive).length,
      inactive: users.filter((u) => !u.isActive).length,
      leads: users.filter((u) => u.role !== "MEMBER").length,
    }),
    [users]
  );

  const visible = users.filter(
    (u) =>
      (roleFilter === "all" || u.role === roleFilter) &&
      (u.displayName + " " + u.username).toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="w-full px-4 sm:px-6 lg:px-10 py-6 max-w-6xl mx-auto space-y-5 animate-fade-in">
      <AdminHeader active="home">
        <Link href="/import" className={buttonStyles("secondary", "sm")}>
          <Upload size={14} /> Import from Jira or Trello
        </Link>
      </AdminHeader>
      <WorkspaceBrandingCard initial={branding} />
      <DefaultAccessCard initial={accessDefaults} />
      <Suspense>
        <GithubCard view={github} />
      </Suspense>
      <StatGroup className="grid-cols-2 lg:grid-cols-4">
        <StatCard label="Team members" value={stats.total} tone="primary" icon={<Users size={15} />} />
        <StatCard label="Active" value={stats.active} tone="success" icon={<UserCheck size={15} />} />
        <StatCard label="Inactive" value={stats.inactive} tone={stats.inactive ? "warning" : "neutral"} icon={<UserX size={15} />} />
        <StatCard label="Managers & admins" value={stats.leads} tone="purple" icon={<Crown size={15} />} />
      </StatGroup>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or username…" className="pl-9" aria-label="Search users" />
        </div>
        <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as "all" | Role)} className="!w-auto min-w-[130px]" aria-label="Filter by role">
          <option value="all">All roles</option>
          <option value="ADMIN">Admin</option>
          <option value="MANAGER">Manager</option>
          <option value="MEMBER">Member</option>
        </Select>
        <Button variant="primary" className="ml-auto" onClick={() => setShowCreate(true)} id="create-user-btn">
          <Plus size={15} /> Add member
        </Button>
      </div>

      <Card className="overflow-hidden">
        {visible.length === 0 ? (
          <div className="p-5">
            <EmptyState sketch="people" title="No users match" description="Try a different search or role filter." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="bg-surface-base/60 border-b border-surface-border text-left">
                  <th className="px-5 py-3"><SectionLabel>User</SectionLabel></th>
                  <th className="px-4 py-3 hidden sm:table-cell"><SectionLabel>Username</SectionLabel></th>
                  <th className="px-4 py-3 hidden md:table-cell"><SectionLabel>Department</SectionLabel></th>
                  <th className="px-4 py-3"><SectionLabel>Role</SectionLabel></th>
                  <th className="px-4 py-3 hidden sm:table-cell"><SectionLabel>Status</SectionLabel></th>
                  <th className="px-5 py-3 text-right"><SectionLabel>Actions</SectionLabel></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {visible.map((user) => (
                  <tr key={user.id} className={`hover:bg-surface-hover/60 transition-colors ${user.isActive ? "" : "opacity-60"}`}>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar displayName={user.displayName} avatarColor={user.avatarColor} size="sm" />
                        <div className="min-w-0">
                          <p className="text-base font-semibold text-foreground truncate">
                            <Link href={`/admin/people/${user.id}`} className="hover:underline underline-offset-2">{user.displayName}</Link> {user.id === currentUserId && <span className="text-2xs text-muted-foreground font-normal">(you)</span>}
                          </p>
                          {user.mustChangePassword && <span className="text-2xs text-amber-500">Must change password</span>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell">
                      <span className="text-sm text-muted-foreground font-mono">{user.username}</span>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <DepartmentTag department={user.department} />
                    </td>
                    <td className="px-4 py-3">
                      {user.id === currentUserId ? (
                        <Badge tone={ROLE_TONE[user.role]}>
                          <ShieldCheck size={11} /> {user.role[0] + user.role.slice(1).toLowerCase()}
                        </Badge>
                      ) : (
                        <Select
                          value={user.role}
                          onChange={(e) => setDialog({ kind: "role", user, role: e.target.value as Role })}
                          className="!w-auto !min-h-8 !py-1 text-sm"
                          aria-label={`Role for ${user.displayName}`}
                        >
                          <option value="MEMBER">Member</option>
                          <option value="MANAGER">Manager</option>
                          <option value="ADMIN">Admin</option>
                        </Select>
                      )}
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell">
                      <Badge tone={user.isActive ? "success" : "danger"} dot>
                        {user.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        <Link href={`/admin/people/${user.id}`} className={buttonStyles("ghost", "sm")} aria-label={`Manage ${user.displayName}`}>
                          <SlidersHorizontal size={14} /> Manage
                        </Link>
                        <IconButton label={`Reset password for ${user.displayName}`} onClick={() => setDialog({ kind: "password", user })} className="hover:!text-amber-500">
                          <KeyRound size={15} />
                        </IconButton>
                        {user.id !== currentUserId && user.isActive && (
                          <IconButton label={`Deactivate ${user.displayName}`} onClick={() => setDialog({ kind: "deactivate", user })} className="hover:!text-red-500">
                            <UserX size={15} />
                          </IconButton>
                        )}
                        {!user.isActive && (
                          <IconButton label={`Reactivate ${user.displayName}`} onClick={() => setDialog({ kind: "reactivate", user })} className="hover:!text-success">
                            <UserCheck size={15} />
                          </IconButton>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {showCreate && (
        <CreateUserModal
          onClose={() => {
            setShowCreate(false);
            router.refresh();
          }}
        />
      )}

      {dialog?.kind === "password" && <ResetPasswordDialog person={dialog.user} onClose={close} onDone={done} />}
      {dialog?.kind === "deactivate" && <DeactivateDialog person={dialog.user} onClose={close} onDone={done} />}
      {dialog?.kind === "reactivate" && <ReactivateDialog person={dialog.user} onClose={close} onDone={done} />}
      {dialog?.kind === "role" && <RoleDialog person={dialog.user} role={dialog.role} onClose={close} onDone={done} />}
    </div>
  );
}
