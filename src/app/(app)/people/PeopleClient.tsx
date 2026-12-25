"use client";

import { PageHeader } from "@/components/ui/PageHeader";
import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { Avatar } from "@/components/shared";
import { Badge, Button, Dialog, EmptyState, IconButton, Input, Menu, MenuItem, SectionLabel, Segmented, Select, useConfirm } from "@/components/ui";
import { Plus, UserX, ShieldCheck, Loader2, Search, Filter, LayoutGrid, List as ListIcon, MoreVertical, Clock, SlidersHorizontal } from "lucide-react";
import { deactivateUser } from "@/server/actions/user.actions";
import { updateUserBoards } from "@/server/actions/user.boards";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CreateUserModal } from "./CreateUserModal";
import { InviteModal } from "./InviteModal";
import { PendingInvites, type PendingInvite } from "./PendingInvites";

interface Board {
  id: string;
  name: string;
}

interface UserData {
  id: string;
  displayName: string;
  avatarColor: string;
  department: string;
  role: string;
  assignedCount: number;
  completedCount: number;
  prodStats: { total: number; onTime: number } | null;
  lastActivity: Date | null;
  lastSeenAt: Date | null;
  boardIds: string[];
}

interface PeopleClientProps {
  initialUsers: UserData[];
  pendingInvites: PendingInvite[];
  /** Seats left on the plan (null = unlimited). */
  seatsFree: number | null;
  isAdmin: boolean;
  currentUserId: string;
  boards: Board[];
}

export function PeopleClient({ initialUsers, pendingInvites, seatsFree, isAdmin, currentUserId, boards }: PeopleClientProps) {
  const [users, setUsers] = useState(initialUsers);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [managingAccessFor, setManagingAccessFor] = useState<UserData | null>(null);
  const [selectedBoards, setSelectedBoards] = useState<Set<string>>(new Set());
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const router = useRouter();
  const { confirm: ask, dialog: confirmDialog } = useConfirm();

  // Filters & View state
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("All Roles");
  const [statusFilter, setStatusFilter] = useState("All Status");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);

  // Debounce search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchInput);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchInput]);

  const uniqueRoles = Array.from(new Set(initialUsers.map(u => u.role)));

  const isUserOnline = (user: UserData) => {
    return user.lastSeenAt ? new Date(user.lastSeenAt).getTime() >= Date.now() - 5 * 60 * 1000 : false;
  };

  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      const matchSearch = u.displayName.toLowerCase().includes(debouncedSearch.toLowerCase());
      const matchRole = roleFilter === "All Roles" || u.role === roleFilter;
      
      let matchStatus = true;
      if (statusFilter === "Online") matchStatus = isUserOnline(u);
      if (statusFilter === "Offline") matchStatus = !isUserOnline(u);

      return matchSearch && matchRole && matchStatus;
    });
  }, [users, debouncedSearch, roleFilter, statusFilter]);

  const handleDeactivate = async (userId: string, name: string) => {
    if (!(await ask({ title: `Deactivate ${name}?`, description: "They won’t be able to sign in. Their work and history stay intact.", confirmLabel: "Deactivate", danger: true }))) return;
    setActionLoading(userId);
    try {
      const result = await deactivateUser({ userId });
      if (result.success) {
        toast.success(`${name} deactivated`);
        setUsers((prev) => prev.filter(u => u.id !== userId));
        router.refresh();
      } else {
        toast.error(result.error || "Failed to deactivate user");
      }
    } catch (error) {
      console.error("Deactivate failed:", error);
      toast.error("Network error — couldn't deactivate user");
    }
    setActionLoading(null);
  };

  const openManageAccess = (user: UserData) => {
    setManagingAccessFor(user);
    setSelectedBoards(new Set(user.boardIds));
    setActiveDropdown(null);
  };

  const toggleBoard = (id: string) => {
    const next = new Set(selectedBoards);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedBoards(next);
  };

  const saveBoardAccess = async () => {
    if (!managingAccessFor) return;
    setActionLoading('save-boards');
    try {
      const result = await updateUserBoards({ userId: managingAccessFor.id, boardIds: Array.from(selectedBoards) });
      if (result.success) {
        toast.success("Board access updated");
        setUsers(prev => prev.map(u => u.id === managingAccessFor.id ? { ...u, boardIds: Array.from(selectedBoards) } : u));
        setManagingAccessFor(null);
        router.refresh();
      } else {
        toast.error(result.error || "Failed to update board access");
      }
    } catch (error) {
      console.error("Board access update failed:", error);
      toast.error("Network error — couldn't update board access");
    }
    setActionLoading(null);
  };

  const formatRelativeTime = (date: Date) => {
    const time = new Date(date).getTime();
    if (Number.isNaN(time)) return "—";
    const diff = Date.now() - time;
    if (diff < 0) return "Just now";
    if (diff < 60000) return "Just now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) {
      const h = Math.floor(diff / 3600000);
      if (h > 12) return "yesterday";
      return `${h}h ago`;
    }
    return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  const onlineCount = users.filter(isUserOnline).length;
  const onTimeScore = (u: UserData) =>
    u.prodStats && u.prodStats.total > 0 ? `${Math.round((u.prodStats.onTime / u.prodStats.total) * 100)}%` : "—";

  const RoleBadges = ({ user }: { user: UserData }) => (
    <div className="flex items-center gap-1.5 flex-wrap">
      <span className="text-xs text-muted-foreground capitalize">{user.department.toLowerCase()}</span>
      {user.role === "ADMIN" && <Badge tone="primary">Admin</Badge>}
      {user.role === "MANAGER" && <Badge tone="purple">Manager</Badge>}
    </div>
  );

  // A plain function, not a component defined in render: that would remount the menu
  // (and drop its focus) on every re-render of this page.
  const rowMenu = (user: UserData) =>
    isAdmin && user.id !== currentUserId ? (
      // Sits above the card's stretched link; keep its clicks from reaching it.
      <div className="relative z-10" onClick={(e) => e.stopPropagation()}>
        <Menu
          label={`Actions for ${user.displayName}`}
          open={activeDropdown === user.id}
          onOpenChange={(o) => setActiveDropdown(o ? user.id : null)}
          className="w-52"
          trigger={(props) => (
            <IconButton {...props} label={`Actions for ${user.displayName}`}>
              <MoreVertical size={16} />
            </IconButton>
          )}
        >
          <MenuItem icon={<ShieldCheck size={14} className="text-muted-foreground" />} onSelect={() => openManageAccess(user)}>
            Manage board access
          </MenuItem>
          <MenuItem href={`/admin/people/${user.id}`} icon={<SlidersHorizontal size={14} className="text-muted-foreground" />}>
            Role, tools and access
          </MenuItem>
          <MenuItem
            danger
            disabled={actionLoading === user.id}
            icon={actionLoading === user.id ? <Loader2 size={14} className="animate-spin" /> : <UserX size={14} />}
            onSelect={() => handleDeactivate(user.id, user.displayName)}
            className="text-danger"
          >
            Deactivate user
          </MenuItem>
        </Menu>
      </div>
    ) : null;

  const filtersActive = searchInput !== "" || roleFilter !== "All Roles" || statusFilter !== "All Status";

  return (
    <div className="w-full px-4 sm:px-6 lg:px-10 py-6 max-w-[1440px] mx-auto animate-fade-in pb-24 space-y-5">
      <PageHeader sketch="people" title="People" description={<><b className="font-semibold text-foreground tabular-nums">{users.length}</b> {users.length === 1 ? "member" : "members"}, <b className="font-semibold text-foreground tabular-nums">{onlineCount}</b> online now</>}>
        {isAdmin && (
          <>
            <Button onClick={() => setShowCreateDialog(true)} title="Create an account with a username and temporary password">
              Add with username
            </Button>
            <Button variant="primary" onClick={() => setShowInviteDialog(true)}>
              <Plus size={15} /> Invite people
            </Button>
          </>
        )}
      </PageHeader>
      {/* One toolbar: find · filter · view */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input type="text" placeholder="Search people…" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className="pl-9" aria-label="Search people" />
        </div>
        <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="!w-auto min-w-[130px]" aria-label="Filter by role">
          <option value="All Roles">All roles</option>
          {uniqueRoles.map((r) => (
            <option key={r} value={r}>
              {r[0] + r.slice(1).toLowerCase()}
            </option>
          ))}
        </Select>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="!w-auto min-w-[130px]" aria-label="Filter by status">
          <option value="All Status">Any status</option>
          <option value="Online">Online</option>
          <option value="Offline">Offline</option>
        </Select>
        {filtersActive && (
          <button
            onClick={() => {
              setSearchInput("");
              setRoleFilter("All Roles");
              setStatusFilter("All Status");
            }}
            className="h-9 px-2.5 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            Clear
          </button>
        )}

        <div className="flex items-center gap-2 ml-auto">
          <Segmented
            aria-label="View"
            value={viewMode}
            onChange={setViewMode}
            options={[
              { value: "grid", label: <LayoutGrid size={15} aria-label="Grid view" /> },
              { value: "list", label: <ListIcon size={15} aria-label="List view" /> },
            ]}
          />
        </div>
      </div>

      {isAdmin && <PendingInvites invites={pendingInvites} />}

      {filteredUsers.length === 0 ? (
        <EmptyState
          sketch="people"
          title="No team members found"
          description="Try a different search or clear the filters."
          action={filtersActive ? <Button onClick={() => { setSearchInput(""); setRoleFilter("All Roles"); setStatusFilter("All Status"); }}>Clear filters</Button> : undefined}
        />
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {filteredUsers.map((user) => {
            const isOnline = isUserOnline(user);
            return (
              // The name is a stretched link (the whole card opens the profile); the
              // actions menu sits above it, so no button is nested inside a link.
              <div key={user.id} className="surface-card p-4 transition-shadow hover:shadow-raised-hover focus-within:shadow-raised-hover relative flex flex-col group">
                <div className="flex justify-between items-start gap-2 mb-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="relative flex-shrink-0">
                      <Avatar displayName={user.displayName} avatarColor={user.avatarColor} size="lg" />
                      {isOnline && <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-surface-elevated" title="Online" />}
                    </div>
                    <div className="min-w-0">
                      <Link
                        href={`/people/${user.id}`}
                        className="text-base font-semibold text-foreground block truncate focus-visible:outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:shadow-focus"
                      >
                        {user.displayName}
                      </Link>
                      <RoleBadges user={user} />
                    </div>
                  </div>
                  {rowMenu(user)}
                </div>

                <div className="grid grid-cols-3 divide-x divide-surface-border/70 mb-4">
                  {[
                    { v: user.assignedCount, l: "Assigned" },
                    { v: user.completedCount, l: "Done / mo" },
                    { v: onTimeScore(user), l: "On-time" },
                  ].map((st) => (
                    <div key={st.l} className="py-1 px-1 first:pl-0 text-left [&:not(:first-child)]:pl-3">
                      <p className="text-xl font-semibold text-foreground tabular-nums leading-none">{st.v}</p>
                      <p className="text-2xs text-muted-foreground mt-1.5">{st.l}</p>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between mt-auto pt-3 border-t border-surface-border/70 text-muted-foreground">
                  <span className="flex items-center gap-1.5 text-xs">
                    <Clock size={13} /> Last active
                  </span>
                  <span className="text-xs font-medium text-foreground/80">{user.lastActivity ? formatRelativeTime(user.lastActivity) : "—"}</span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="surface-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[860px]">
              <thead>
                <tr className="border-b border-surface-border">
                  <th className="px-5 py-3 w-[32%]"><SectionLabel>Team member</SectionLabel></th>
                  <th className="px-4 py-3"><SectionLabel>Role</SectionLabel></th>
                  <th className="px-4 py-3 text-center"><SectionLabel>Assigned</SectionLabel></th>
                  <th className="px-4 py-3 text-center"><SectionLabel>Done / mo</SectionLabel></th>
                  <th className="px-4 py-3 text-center"><SectionLabel>On-time</SectionLabel></th>
                  <th className="px-4 py-3"><SectionLabel>Last active</SectionLabel></th>
                  <th className="px-4 py-3 w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {filteredUsers.map((user) => {
                  const isOnline = isUserOnline(user);
                  return (
                    <tr key={user.id} className="hover:bg-surface-hover/60 transition-colors">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="relative">
                            <Avatar displayName={user.displayName} avatarColor={user.avatarColor} size="md" />
                            {isOnline && <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 rounded-full border-2 border-surface-elevated" />}
                          </div>
                          <Link href={`/people/${user.id}`} className="text-base font-semibold text-foreground hover:underline underline-offset-2 decoration-foreground/30">
                            {user.displayName}
                          </Link>
                        </div>
                      </td>
                      <td className="px-4 py-3"><RoleBadges user={user} /></td>
                      <td className="px-4 py-3 text-center text-sm tabular-nums">{user.assignedCount}</td>
                      <td className="px-4 py-3 text-center text-sm tabular-nums">{user.completedCount}</td>
                      <td className="px-4 py-3 text-center text-sm tabular-nums">{onTimeScore(user)}</td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{user.lastActivity ? formatRelativeTime(user.lastActivity) : "—"}</td>
                      <td className="px-4 py-3 text-right">{rowMenu(user)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {confirmDialog}
      {managingAccessFor && (
        <Dialog
          size="sm"
          title="Manage board access"
          description={`Choose which boards ${managingAccessFor.displayName} can open.`}
          onClose={() => setManagingAccessFor(null)}
          footer={
            <>
              <Button onClick={() => setManagingAccessFor(null)}>Cancel</Button>
              <Button variant="primary" loading={actionLoading === "save-boards"} onClick={saveBoardAccess}>
                Save access
              </Button>
            </>
          }
        >
          <div className="space-y-2 max-h-72 overflow-y-auto custom-scrollbar">
            {boards.length === 0 && <p className="text-sm text-muted-foreground">There are no boards yet.</p>}
            {boards.map((b) => (
              <label key={b.id} className="flex items-center gap-3 p-3 rounded-xl bg-surface-base border border-surface-border cursor-pointer hover:border-foreground/20 transition-colors">
                <input type="checkbox" checked={selectedBoards.has(b.id)} onChange={() => toggleBoard(b.id)} className="accent-primary w-4 h-4" />
                <span className="text-sm font-medium text-foreground">{b.name}</span>
              </label>
            ))}
          </div>
        </Dialog>
      )}

      {showCreateDialog && <CreateUserModal onClose={() => { setShowCreateDialog(false); router.refresh(); }} />}
      {showInviteDialog && <InviteModal seatsFree={seatsFree} onClose={() => { setShowInviteDialog(false); router.refresh(); }} />}
    </div>
  );
}
