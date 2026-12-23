"use client";

import { Mark } from "@/components/sketch";
import { PriorityIcon, PRIORITY_LABEL, StageIcon, stageOf, TYPE_LABEL, TypeIcon } from "@/components/shared/StatusGlyphs";
import { issueKey as formatIssueKey } from "@/lib/board/keys";
import { STANDALONE_TICKET_TYPES, type StandaloneTicketType } from "@/lib/board/issue-types";
import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { isPlainKey, isTyping } from "@/lib/shortcuts";
import { useRouter } from "next/navigation";
import type { Ticket, User, Label, Column, Comment, ActivityLog } from "@prisma/client";
import { useUIStore } from "@/stores/ui.store";
import { Menu, MenuItem, Sheet, overlayDepth, useConfirm } from "@/components/ui";
import {
  updateTicket,
  deleteTicket,
  addLabel,
  removeLabel,
  moveTicket,
  setTicketType,
} from "@/server/actions/ticket.actions";
import { setTicketAssignees } from "@/server/actions/assignee.actions";
import { createLabel } from "@/server/actions/label.actions";
import { Avatar, RelativeTime } from "@/components/shared";
import { MentionInput, MentionBody } from "./MentionInput";
import { ChildIssues, LinkedIssues, ParentField, WatchButton } from "./IssueRelations";
import { PlanningFields, type PanelSprint } from "./PlanningFields";
import { MoveIssueDialog } from "./MoveIssueDialog";
import { CloneIssueDialog } from "./CloneIssueDialog";
import { AttachmentsSection, FlagBanner, ReleaseField, StartDateField, TimeTrackingField, type PanelVersion, type PanelWorkLog } from "./IssueExtras";
import type { AttachmentRow } from "@/server/actions/attachment.actions";
import { setFlag } from "@/server/actions/planning.actions";
import { addComment, deleteComment, editComment } from "@/server/actions/comment.actions";
import { DevelopmentPanel } from "./DevelopmentPanel";
import type { IssueDevelopment } from "@/lib/github-app/development";
import { ImageTextarea, RichText } from "@/components/shared/ImageAttachments";
import type { IssueRelations } from "@/lib/board/relations";
import {
  X,
  Trash2,
  MoreHorizontal,
  ArrowRightLeft,
  Copy,
  MessageSquare,
  Clock,
  Tag,
  User as UserIcon,
  Calendar,
  AlertCircle,
  Loader2,
  Send,
  Check,
  Plus,
  ChevronDown,
  ChevronRight,
  Flag,
  FlagOff,
  Link2,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import { formatDistance } from "date-fns";
import { useClock } from "@/components/shared/clock";

type AssigneeLite = Pick<User, "id" | "displayName" | "avatarColor">;

export type TicketFull = Ticket & {
  assignee: AssigneeLite | null;
  extraAssignees?: { user: AssigneeLite }[];
  createdBy: AssigneeLite;
  labels: Pick<Label, "id" | "name" | "color">[];
  comments: (Comment & { author: AssigneeLite })[];
  activityLogs: (ActivityLog & { user: Pick<User, "id" | "displayName"> | null })[];
  /** The API sends only these fields of the column. */
  column: Pick<Column, "id" | "name"> & Partial<Pick<Column, "category">>;
  /** Totals: the API sends only the newest 100 comments and 50 activity rows (BE-13). */
  commentsTotal?: number;
  activityTotal?: number;
  /** Cursors for the next older page (GET /api/tickets/[id]?commentsBefore= / ?activityBefore=); null at the start. */
  commentsNextCursor?: string | null;
  activityNextCursor?: string | null;
  board?: { id: string; name: string; key?: string; type?: string };
  /** The issue's sprint, its board's columns and open sprints (W4); empty without board access. */
  sprint?: PanelSprint | null;
  boardColumns?: Pick<Column, "id" | "name" | "order">[];
  boardSprints?: PanelSprint[];
  /** Where links to this ticket go for the viewer (its board, or My Tasks without board access). */
  href?: string;
  /** GitHub pull requests, branches and commits that mention it. */
  development?: IssueDevelopment;
  /** Jira basics: files, the release it ships in (and the board's releases), time logged. */
  attachments?: AttachmentRow[];
  fixVersion?: PanelVersion | null;
  boardVersions?: PanelVersion[];
  workLogs?: PanelWorkLog[];
  timeSpentMinutes?: number;
} & Partial<IssueRelations>;

const NO_RELATIONS: IssueRelations = { parent: null, children: [], childProgress: { done: 0, total: 0, pct: 0 }, links: [], watchers: [], watching: false };

interface TicketPanelProps {
  ticket: TicketFull;
  allUsers: (Pick<User, "id" | "displayName" | "avatarColor" | "isActive" | "role" | "lastSeenAt"> & { username?: string })[];
  allLabels: Pick<Label, "id" | "name" | "color">[];
  allColumns: Pick<Column, "id" | "name" | "order">[];
  currentUserId: string;
  currentUserRole: "ADMIN" | "MANAGER" | "MEMBER";
  /**
   * People who can open this board. The server refuses new assignees outside it, so the
   * picker offers only these (plus whoever is already assigned, so they can be removed).
   * Undefined: no restriction known, offer every active member.
   */
  boardMemberIds?: string[];
  /**
   * False when the viewer is assigned to this ticket but can't open its board
   * (opened from My Tasks): status, labels and assignees are shown read-only.
   */
  boardAccess?: boolean;
  /** Replaces the default close (clear the board's open ticket and refresh). */
  onClose?: () => void;
  /**
   * Called after a comment is saved (+1) or removed (-1), so the board can
   * update the card's comment count without waiting for a refresh.
   */
  onCommentCountChange?: (ticketId: string, delta: number) => void;
}

/** "jira:PROJ-12" → "Jira PROJ-12"; "trello:…" → "Trello". */
function importSourceLabel(v: string): string {
  const [source, ref] = [v.slice(0, v.indexOf(":")), v.slice(v.indexOf(":") + 1)];
  if (source === "jira") return `Jira ${ref}`;
  if (source === "trello") return "Trello";
  return source || "another tool";
}

function typeName(v: string | null): string {
  return v && v in TYPE_LABEL ? TYPE_LABEL[v as Ticket["type"]] : "?";
}

function activityToSentence(log: ActivityLog & { user: Pick<User, "id" | "displayName"> | null }): string {
  // No person: an integration made the change (a merged GitHub pull request).
  const name = log.user?.displayName ?? (log.via === "github" ? "GitHub" : "Someone");
  switch (log.action) {
    case "CREATED": return `${name} created this issue`;
    case "MOVED": return `${name} moved this from ${log.fromValue ?? "?"} to ${log.toValue ?? "?"}`;
    case "ASSIGNED": return log.toValue ? `${name} assigned to ${log.toValue}` : `${name} assigned this`;
    case "UNASSIGNED": return `${name} unassigned ${log.fromValue ?? "someone"}`;
    case "COMMENTED": return `${name} commented`;
    case "EDITED": return `${name} edited this issue`;
    case "COMPLETED": return `${name} marked as done`;
    case "REOPENED": return `${name} reopened (from ${log.fromValue ?? "Done"})`;
    case "PRIORITY_CHANGED": return `${name} changed priority: ${log.fromValue ?? "?"} → ${log.toValue ?? "?"}`;
    case "DUE_DATE_CHANGED": return `${name} changed the due date`;
    case "LABEL_ADDED": return `${name} added label ${log.toValue ?? "?"}`;
    case "LABEL_REMOVED": return `${name} removed label ${log.fromValue ?? "?"}`;
    case "TYPE_CHANGED": return `${name} changed the type: ${typeName(log.fromValue)} → ${typeName(log.toValue)}`;
    case "PARENT_CHANGED":
      if (log.toValue && log.fromValue) return `${name} moved this from ${log.fromValue} to ${log.toValue}`;
      return log.toValue ? `${name} put this under ${log.toValue}` : `${name} took this out of ${log.fromValue ?? "its parent"}`;
    case "LINK_ADDED": return `${name} linked: this issue ${log.toValue ?? "relates to another"}`;
    case "LINK_REMOVED": return `${name} removed the link: ${log.fromValue ?? "?"}`;
    case "BOARD_CHANGED": return `${name} moved this from ${log.fromValue ?? "another board"} to ${log.toValue ?? "this board"}`;
    case "START_DATE_CHANGED": return log.toValue ? `${name} set the start date to ${log.toValue}` : `${name} removed the start date`;
    case "FLAGGED": return `${name} flagged this issue`;
    case "UNFLAGGED": return `${name} removed the flag`;
    case "TIME_ESTIMATE_CHANGED": return log.toValue ? `${name} estimated ${log.toValue}${log.fromValue ? ` (was ${log.fromValue})` : ""}` : `${name} removed the estimate`;
    case "WORK_LOGGED": return `${name} logged ${log.toValue ?? "time"}`;
    case "ATTACHMENT_ADDED": return `${name} attached ${log.toValue ?? "a file"}`;
    case "ATTACHMENT_REMOVED": return `${name} removed the attachment ${log.fromValue ?? ""}`.trim();
    case "VERSION_CHANGED": return log.toValue ? `${name} put this in release ${log.toValue}` : `${name} took this out of release ${log.fromValue ?? ""}`.trim();
    default: return `${name} updated this issue`;
  }
}

const PRIORITY_STYLE: Record<Ticket["priority"], { color: string; bg: string }> = {
  LOW: { color: "#10B981", bg: "rgba(16,185,129,.12)" },
  MEDIUM: { color: "#F59E0B", bg: "rgba(245,158,11,.12)" },
  HIGH: { color: "#EF4444", bg: "rgba(239,68,68,.12)" },
  URGENT: { color: "#B91C1C", bg: "rgba(185,28,28,.14)" },
};

const LABEL_COLORS = ["#0B6A80", "#007ACC", "#1EAE7C", "#C79A3D", "#D9713C", "#D1495B", "#9B59B6", "#EC6A52"];

/** Format a date for <input type="date"> in LOCAL time (toISOString is UTC and shifts the day for IST etc.) */
/**
 * A fresh first page of activity merged into what the panel shows: newer events are added, and
 * older pages the viewer already opened stay.
 */
function mergeActivity(t: TicketFull, data: TicketFull): Pick<TicketFull, "activityLogs" | "activityTotal" | "activityNextCursor"> {
  const fresh = data.activityLogs ?? [];
  if (!fresh.length) return { activityLogs: t.activityLogs, activityTotal: data.activityTotal ?? t.activityTotal, activityNextCursor: t.activityNextCursor };
  const ids = new Set(fresh.map((l) => l.id));
  // Oldest first, so the first is the oldest event in the fresh page.
  const oldestFresh = new Date(fresh[0]!.createdAt).getTime();
  const kept = t.activityLogs.filter((l) => !ids.has(l.id) && new Date(l.createdAt).getTime() <= oldestFresh);
  return {
    activityLogs: [...kept, ...fresh],
    activityTotal: data.activityTotal ?? t.activityTotal,
    activityNextCursor: kept.length ? t.activityNextCursor : (data.activityNextCursor ?? null),
  };
}

function toLocalDateInput(d: Date | string): string {
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "";
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const day = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function TicketPanel({ ticket: initialTicket, allUsers, allLabels, allColumns, currentUserId, currentUserRole, boardMemberIds, boardAccess = true, onClose, onCommentCountChange }: TicketPanelProps) {
  const { confirm: ask, dialog: confirmDialog } = useConfirm();
  const router = useRouter();
  const { closeTicketPanel, setOpenTicketId } = useUIStore();
  const [ticket, setTicket] = useState(initialTicket);
  const clock = useClock();
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleValue, setTitleValue] = useState(ticket.title);
  const [descValue, setDescValue] = useState(ticket.description ?? "");
  const [editingDesc, setEditingDesc] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [commentUploading, setCommentUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"comments" | "activity">("comments");
  const [assigneeOpen, setAssigneeOpen] = useState(false);
  const [labelQuery, setLabelQuery] = useState("");
  const [showNewLabel, setShowNewLabel] = useState(false);
  const [newLabelName, setNewLabelName] = useState("");
  const [newLabelColor, setNewLabelColor] = useState(LABEL_COLORS[0]);
  const [creatingLabel, setCreatingLabel] = useState(false);
  const [labels, setLabels] = useState(allLabels);
  const [moving, setMoving] = useState(false);
  const [cloning, setCloning] = useState(false);

  // Long-lived tickets accumulate hundreds of rows — render a window and
  // let the user expand. Keeps the panel fast no matter how old a ticket gets.
  const COMMENT_PAGE = 15;
  const ACTIVITY_PAGE = 15;
  const [visibleComments, setVisibleComments] = useState(COMMENT_PAGE);
  const [visibleActivity, setVisibleActivity] = useState(ACTIVITY_PAGE);
  const [loadingOlder, setLoadingOlder] = useState<"comments" | "activity" | null>(null);

  /** Fetch the next older page of comments or activity and put it before what's shown. */
  const loadOlder = async (kind: "comments" | "activity") => {
    const cursor = kind === "comments" ? ticket.commentsNextCursor : ticket.activityNextCursor;
    if (!cursor || loadingOlder) return;
    setLoadingOlder(kind);
    setError(null);
    try {
      const param = kind === "comments" ? "commentsBefore" : "activityBefore";
      const res = await fetch(`/api/tickets/${encodeURIComponent(ticket.id)}?${param}=${encodeURIComponent(cursor)}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as {
        comments?: TicketFull["comments"];
        commentsNextCursor?: string | null;
        activityLogs?: TicketFull["activityLogs"];
        activityNextCursor?: string | null;
      };
      if (kind === "comments") {
        const older = data.comments ?? [];
        setTicket((t) => {
          const have = new Set(t.comments.map((c) => c.id));
          return { ...t, comments: [...older.filter((c) => !have.has(c.id)), ...t.comments], commentsNextCursor: data.commentsNextCursor ?? null };
        });
        setVisibleComments((v) => v + older.length);
      } else {
        const older = data.activityLogs ?? [];
        setTicket((t) => {
          const have = new Set(t.activityLogs.map((l) => l.id));
          return { ...t, activityLogs: [...older.filter((l) => !have.has(l.id)), ...t.activityLogs], activityNextCursor: data.activityNextCursor ?? null };
        });
        setVisibleActivity((v) => v + older.length);
      }
    } catch {
      setError(kind === "comments" ? "Couldn't load older comments — retry?" : "Couldn't load older activity — retry?");
    } finally {
      setLoadingOlder(null);
    }
  };

  const canDelete = currentUserRole === "ADMIN" || ticket.createdById === currentUserId;
  const relations: IssueRelations = { ...NO_RELATIONS, ...ticket };

  /** Re-read parent, children, links and watchers after one of them changed. */
  const reloadRelations = useCallback(async () => {
    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(ticket.id)}`);
      if (!res.ok) return;
      const data = (await res.json()) as TicketFull;
      setTicket((t) => ({
        ...t,
        parentId: data.parentId,
        type: data.type,
        parent: data.parent ?? null,
        children: data.children ?? [],
        childProgress: data.childProgress ?? NO_RELATIONS.childProgress,
        links: data.links ?? [],
        watchers: data.watchers ?? [],
        watching: data.watching ?? false,
        ...mergeActivity(t, data),
      }));
    } catch {
      /* the panel keeps what it shows; the next open reloads */
    }
  }, [ticket.id]);

  /**
   * Re-read the activity list shortly after a change, so the Activity tab stays current.
   * Several quick changes make one request.
   */
  const activityTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshActivity = useCallback(() => {
    if (activityTimer.current) clearTimeout(activityTimer.current);
    activityTimer.current = setTimeout(async () => {
      activityTimer.current = null;
      try {
        const res = await fetch(`/api/tickets/${encodeURIComponent(ticket.id)}`);
        if (!res.ok) return;
        const data = (await res.json()) as TicketFull;
        setTicket((t) => (t.id === data.id ? { ...t, ...mergeActivity(t, data) } : t));
      } catch {
        /* the list catches up on the next change or the next open */
      }
    }, 600);
  }, [ticket.id]);
  useEffect(
    () => () => {
      if (activityTimer.current) clearTimeout(activityTimer.current);
    },
    []
  );
  // DEV-42. Falls back to the id's tail only if an old cached response has no board key.
  const issueKey = ticket.board?.key ? formatIssueKey(ticket.board.key, ticket.number) : ticket.id.slice(-6).toUpperCase();
  const memberUsers = useMemo(() => allUsers.filter((u) => u.isActive), [allUsers]);

  // Combined assignees (primary first, deduped)
  const assignees: AssigneeLite[] = useMemo(() => {
    const list: AssigneeLite[] = [];
    if (ticket.assignee) list.push(ticket.assignee);
    (ticket.extraAssignees ?? []).forEach((a) => {
      if (!list.some((x) => x.id === a.user.id)) list.push(a.user);
    });
    return list;
  }, [ticket.assignee, ticket.extraAssignees]);

  // Who the picker offers: board members, Admins (they open every board, as the server's
  // usersWithBoardAccessWhere allows), and anyone already assigned (so they can be removed).
  const pickableUsers = useMemo(() => {
    if (!boardMemberIds) return memberUsers;
    const allowed = new Set(boardMemberIds);
    const assigned = new Set(assignees.map((a) => a.id));
    return memberUsers.filter((u) => allowed.has(u.id) || assigned.has(u.id) || u.role === "ADMIN");
  }, [memberUsers, boardMemberIds, assignees]);

  const handleClose = useCallback(() => {
    if (onClose) onClose();
    else closeTicketPanel();
    router.refresh();
  }, [onClose, closeTicketPanel, router]);

  const save = useCallback(async (changes: Parameters<typeof updateTicket>[0]["changes"]) => {
    setIsSaving(true);
    setError(null);
    const result = await updateTicket({ ticketId: ticket.id, changes });
    if (!result.success) setError("Couldn't save that change — retry?");
    else refreshActivity();
    setIsSaving(false);
  }, [ticket.id, refreshActivity]);

  const handleTitleBlur = async () => {
    setEditingTitle(false);
    if (titleValue.trim() !== ticket.title && titleValue.trim()) {
      setTicket((t) => ({ ...t, title: titleValue.trim() }));
      await save({ title: titleValue.trim() });
    } else {
      setTitleValue(ticket.title);
    }
  };

  const saveDescription = async () => {
    setEditingDesc(false);
    if (descValue !== (ticket.description ?? "")) {
      setTicket((t) => ({ ...t, description: descValue }));
      await save({ description: descValue });
    }
  };
  const cancelDescription = () => {
    setDescValue(ticket.description ?? "");
    setEditingDesc(false);
  };

  const handleAssigneeToggle = async (userId: string) => {
    const has = assignees.some((a) => a.id === userId);
    const nextIds = has ? assignees.filter((a) => a.id !== userId).map((a) => a.id) : [...assignees.map((a) => a.id), userId];
    const nextUsers = nextIds
      .map((id) => memberUsers.find((u) => u.id === id))
      .filter(Boolean) as AssigneeLite[];
    const primary = nextUsers[0] ?? null;
    setTicket((t) => ({
      ...t,
      assigneeId: primary?.id ?? null,
      assignee: primary,
      extraAssignees: nextUsers.slice(1).map((user) => ({ user })),
    }));
    const result = await setTicketAssignees({ ticketId: ticket.id, assigneeIds: nextIds });
    if (!result.success) setError("Couldn't update assignees — retry?");
    else reloadRelations(); // new assignees now watch it
  };

  const handleFlag = async (flagged: boolean) => {
    setTicket((t) => ({ ...t, flagged }));
    const res = await setFlag({ ticketId: ticket.id, flagged });
    if (!res.success) {
      setTicket((t) => ({ ...t, flagged: !flagged }));
      toast.error(res.error);
    } else refreshActivity();
  };

  // Comment edits: the author's own comments; admins may delete any.
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const saveCommentEdit = async (id: string) => {
    const body = editBody.trim();
    if (!body) return;
    const res = await editComment({ commentId: id, body });
    if (!res.success) return toast.error(res.error);
    setTicket((t) => ({ ...t, comments: t.comments.map((c) => (c.id === id ? { ...c, body: res.data.body, editedAt: res.data.editedAt } : c)) }));
    setEditingCommentId(null);
  };
  const removeComment = async (id: string) => {
    const ok = await ask({ title: "Delete this comment?", description: "It's removed for everyone. This can't be undone.", confirmLabel: "Delete", danger: true });
    if (!ok) return;
    const res = await deleteComment({ commentId: id });
    if (!res.success) return toast.error(res.error);
    setTicket((t) => ({ ...t, comments: t.comments.filter((c) => c.id !== id), commentsTotal: Math.max(0, (t.commentsTotal ?? t.comments.length) - 1) }));
    onCommentCountChange?.(ticket.id, -1);
  };

  // Jira's issue keys (see "?"): I assigns it to you, M jumps to the comment box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPlainKey(e) || isTyping(e.target) || overlayDepth() > 1) return;
      const k = e.key.toLowerCase();
      if (k === "m") {
        e.preventDefault();
        setTab("comments");
        setTimeout(() => document.getElementById(`issue-comment-${ticket.id}`)?.focus(), 0);
      } else if (k === "i" && boardAccess && !assignees.some((a) => a.id === currentUserId)) {
        e.preventDefault();
        if (!memberUsers.some((u) => u.id === currentUserId)) {
          toast.error("You can't be assigned here: you aren't a member of this board");
          return;
        }
        handleAssigneeToggle(currentUserId);
        toast.success("Assigned to you");
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const handleTypeChange = async (type: StandaloneTicketType) => {
    const before = ticket.type;
    setTicket((t) => ({ ...t, type }));
    setIsSaving(true);
    setError(null);
    const result = await setTicketType({ ticketId: ticket.id, type });
    setIsSaving(false);
    if (!result.success) {
      setTicket((t) => ({ ...t, type: before }));
      setError(result.error);
      return;
    }
    // A sub-task turned into a task leaves its parent; the server decides, so re-read.
    if (before === "SUBTASK" || ticket.parentId) reloadRelations();
    else refreshActivity();
  };

  const handlePriorityChange = async (priority: Ticket["priority"]) => {
    setTicket((t) => ({ ...t, priority }));
    await save({ priority });
  };

  const handleColumnChange = async (columnId: string) => {
    const newColumn = allColumns.find((c) => c.id === columnId)!;
    const before = { columnId: ticket.columnId, column: ticket.column };
    setTicket((t) => ({ ...t, columnId, column: { id: newColumn.id, name: newColumn.name } }));
    setError(null);
    const result = await moveTicket({ ticketId: ticket.id, toColumnId: columnId, toOrder: 0 });
    if (!result.success) {
      setTicket((t) => ({ ...t, ...before }));
      setError(result.error || "Couldn't change the status — retry?");
    } else refreshActivity();
  };

  const handleLabelToggle = async (labelId: string, isSelected: boolean) => {
    const before = ticket.labels;
    setError(null);
    if (isSelected) {
      setTicket((t) => ({ ...t, labels: t.labels.filter((l) => l.id !== labelId) }));
      const result = await removeLabel({ ticketId: ticket.id, labelId });
      if (!result.success) {
        setTicket((t) => ({ ...t, labels: before }));
        setError(result.error || "Couldn't remove that label — retry?");
      } else refreshActivity();
    } else {
      const newLabel = labels.find((l) => l.id === labelId)!;
      setTicket((t) => ({ ...t, labels: [...t.labels, newLabel] }));
      const result = await addLabel({ ticketId: ticket.id, labelId });
      if (!result.success) {
        setTicket((t) => ({ ...t, labels: before }));
        setError(result.error || "Couldn't add that label — retry?");
      } else refreshActivity();
    }
  };

  const handleCreateLabel = async () => {
    if (!newLabelName.trim()) return;
    setCreatingLabel(true);
    const result = await createLabel({ name: newLabelName.trim(), color: newLabelColor });
    setCreatingLabel(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    if (!labels.some((l) => l.id === result.data.id)) setLabels((prev) => [...prev, result.data]);
    if (!ticket.labels.some((l) => l.id === result.data.id)) {
      const before = ticket.labels;
      setTicket((t) => ({ ...t, labels: [...t.labels, result.data] }));
      const added = await addLabel({ ticketId: ticket.id, labelId: result.data.id });
      if (!added.success) {
        setTicket((t) => ({ ...t, labels: before }));
        setError(added.error || "Label created, but couldn't add it to this issue — retry?");
      }
    }
    setNewLabelName("");
    setShowNewLabel(false);
  };

  const handleAddComment = async () => {
    if (!commentBody.trim()) return;
    setIsSubmittingComment(true);
    const result = await addComment({ ticketId: ticket.id, body: commentBody.trim() });
    if (result.success) {
      setCommentBody("");
      onCommentCountChange?.(ticket.id, 1);
      refreshActivity();
      const currentUser = allUsers.find((u) => u.id === currentUserId);
      if (currentUser) {
        setTicket((t) => ({
          ...t,
          comments: [
            ...t.comments,
            {
              ...result.data,
              author: { id: currentUser.id, displayName: currentUser.displayName, avatarColor: currentUser.avatarColor },
            },
          ],
          commentsTotal: t.commentsTotal === undefined ? undefined : t.commentsTotal + 1,
          // Commenting makes you a watcher (server side too).
          watching: true,
          watchers: (t.watchers ?? []).some((w) => w.id === currentUser.id)
            ? t.watchers
            : [...(t.watchers ?? []), { id: currentUser.id, displayName: currentUser.displayName, avatarColor: currentUser.avatarColor }],
        }));
      }
      setTab("comments");
    } else {
      setError("Couldn't post that comment — retry?");
    }
    setIsSubmittingComment(false);
  };

  const handleCopyLink = async () => {
    // The permanent link (/browse/DEV-42) works for anyone who can see the issue, wherever it is.
    const path = ticket.board?.key ? `/browse/${issueKey}` : (ticket.href ?? `/board/${ticket.boardId}?ticket=${ticket.id}`);
    const url = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn’t copy — your browser blocked clipboard access");
    }
  };

  const handleDelete = async () => {
    const subtasks = ticket.type !== "EPIC" ? relations.childProgress.total : 0;
    const description = subtasks > 0
      ? `Its ${subtasks} sub-task${subtasks === 1 ? "" : "s"}, comments and history will be permanently removed.`
      : ticket.type === "EPIC" && relations.childProgress.total > 0
        ? "Its comments and history will be permanently removed. The issues in it stay, without an epic."
        : "Its comments and history will be permanently removed.";
    if (!(await ask({ title: "Delete this issue?", description, confirmLabel: "Delete issue", danger: true }))) return;
    const res = await deleteTicket({ ticketId: ticket.id });
    if (!res.success) {
      setError(res.error);
      return;
    }
    handleClose();
  };

  const filteredLabels = labels.filter((l) =>
    l.name.toLowerCase().includes(labelQuery.toLowerCase())
  );

  const sortedColumns = useMemo(() => [...allColumns].sort((a, b) => a.order - b.order), [allColumns]);
  const shownComments = ticket.comments.slice(-visibleComments);
  const hiddenCommentCount = ticket.comments.length - shownComments.length;
  const commentsTotal = Math.max(ticket.commentsTotal ?? 0, ticket.comments.length);
  const activityTotal = Math.max(ticket.activityTotal ?? 0, ticket.activityLogs.length);
  // Older than what the API sent: not loadable here, so say so instead of hiding it.
  const commentsNotSent = commentsTotal - ticket.comments.length;
  const activityNotSent = activityTotal - ticket.activityLogs.length;
  const activityNewestFirst = useMemo(() => [...ticket.activityLogs].reverse(), [ticket.activityLogs]);
  const shownActivity = activityNewestFirst.slice(0, visibleActivity);
  const pr = PRIORITY_STYLE[ticket.priority];

  return (
    <>
      {confirmDialog}
      {cloning && (
        <CloneIssueDialog
          ticketId={ticket.id}
          issueKey={issueKey}
          title={ticket.title}
          childCount={ticket.type === "SUBTASK" ? 0 : relations.childProgress.total}
          sprintName={ticket.sprint && ticket.sprint.state !== "CLOSED" ? ticket.sprint.name : null}
          onClose={() => setCloning(false)}
          onCloned={(r) => {
            setCloning(false);
            toast.success(`Cloned as ${r.key}${r.subtasks ? ` with ${r.subtasks} sub-task${r.subtasks === 1 ? "" : "s"}` : ""}`, {
              action: { label: "Open", onClick: () => setOpenTicketId(r.id) },
            });
            reloadRelations(); // shows the link to the copy
            router.refresh();
          }}
        />
      )}
      {moving && (
        <MoveIssueDialog
          ticketId={ticket.id}
          issueKey={issueKey}
          boardName={ticket.board?.name ?? "this board"}
          type={ticket.type}
          columnCategory={ticket.column.category}
          parentKey={relations.parent?.key ?? null}
          childCount={relations.childProgress.total}
          sprintName={ticket.sprint && ticket.sprint.state !== "CLOSED" ? ticket.sprint.name : null}
          onClose={() => setMoving(false)}
          onMoved={(r) => {
            setMoving(false);
            toast.success(`Moved ${r.oldKey}: it's now ${r.key}`, { action: { label: "Open", onClick: () => router.push(r.href) } });
            handleClose();
          }}
        />
      )}
      <Sheet label={`Issue: ${ticket.title}`} onClose={handleClose} className="bg-surface-elevated">
        {/* Top bar: breadcrumb + actions */}
        <div className="h-12 shrink-0 px-5 flex items-center justify-between gap-2 border-b border-surface-border">
          <nav className="flex items-center gap-1.5 text-sm text-muted-foreground min-w-0" aria-label="Breadcrumb">
            <span className="truncate">{ticket.board?.name ?? "Board"}</span>
            <ChevronRight size={13} className="opacity-60 shrink-0" />
            {relations.parent && (
              <>
                <span className="flex items-center gap-1.5 tabular-nums shrink-0" title={relations.parent.restricted ? undefined : relations.parent.title}>
                  {!relations.parent.restricted && <TypeIcon type={relations.parent.type} size={13} />}
                  {relations.parent.key}
                </span>
                <ChevronRight size={13} className="opacity-60 shrink-0" />
              </>
            )}
            <span className="flex items-center gap-1.5 font-medium text-foreground tabular-nums">
              <TypeIcon type={ticket.type} size={13} />
              {issueKey}
            </span>
            {isSaving && (
              <span className="ml-2 inline-flex items-center gap-1.5 text-xs">
                <Loader2 size={12} className="animate-spin" /> Saving
              </span>
            )}
          </nav>
          <div className="flex items-center gap-0.5 flex-shrink-0">
            <WatchButton
              ticketId={ticket.id}
              watching={relations.watching}
              watchers={relations.watchers}
              onChanged={(watching) => {
                const me = allUsers.find((u) => u.id === currentUserId);
                setTicket((t) => {
                  const list = (t.watchers ?? []).filter((w) => w.id !== currentUserId);
                  return { ...t, watching, watchers: watching && me ? [...list, { id: me.id, displayName: me.displayName, avatarColor: me.avatarColor }] : list };
                });
              }}
            />
            <button onClick={handleCopyLink} className="h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors" aria-label="Copy link to this issue" title="Copy link">
              <Link2 size={15} />
            </button>
            {boardAccess && ticket.board?.key && (
              <Menu
                label="More actions"
                className="w-60"
                trigger={(props) => (
                  <button {...props} className="h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors" aria-label="More actions" title="More actions">
                    <MoreHorizontal size={16} />
                  </button>
                )}
              >
                <MenuItem icon={ticket.flagged ? <FlagOff size={14} /> : <Flag size={14} />} onSelect={() => handleFlag(!ticket.flagged)}>
                  {ticket.flagged ? "Remove flag" : "Add flag"}
                </MenuItem>
                <MenuItem icon={<Copy size={14} />} disabled={ticket.type === "SUBTASK"} onSelect={() => setCloning(true)}>
                  {ticket.type === "SUBTASK" ? "Clone: clone its parent" : "Clone"}
                </MenuItem>
                <MenuItem
                  icon={<ArrowRightLeft size={14} />}
                  disabled={ticket.type === "SUBTASK"}
                  onSelect={() => setMoving(true)}
                >
                  {ticket.type === "SUBTASK" ? "Move: moves with its parent" : "Move to another board"}
                </MenuItem>
              </Menu>
            )}
            {canDelete && (
              <button onClick={handleDelete} className="h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors" aria-label="Delete issue" title="Delete issue">
                <Trash2 size={15} />
              </button>
            )}
            <button onClick={handleClose} className="h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors" aria-label="Close panel" title="Close (Esc)">
              <X size={16} />
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-5 mt-3 flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-500">
            <AlertCircle size={14} />
            {error}
            <button onClick={() => setError(null)} className="ml-auto text-2xs underline">Dismiss</button>
          </div>
        )}

        {/* Body: main + details sidebar */}
        <div className="flex-1 min-h-0 overflow-y-auto sm:overflow-hidden">
          <div className="sm:h-full grid sm:grid-cols-[minmax(0,1fr)_264px]">
            {/* Document column */}
            <div className="space-y-8 min-w-0 px-6 sm:px-8 py-6 sm:overflow-y-auto">
              {ticket.flagged && <FlagBanner canEdit={boardAccess} onUnflag={() => handleFlag(false)} />}
              {/* Title */}
              {editingTitle ? (
                <input
                  autoFocus
                  value={titleValue}
                  onChange={(e) => setTitleValue(e.target.value)}
                  onBlur={handleTitleBlur}
                  onKeyDown={(e) => { if (e.key === "Enter") handleTitleBlur(); if (e.key === "Escape") { e.preventDefault(); setTitleValue(ticket.title); setEditingTitle(false); } }}
                  className="w-full text-3xl font-semibold tracking-[-0.02em] leading-snug text-foreground bg-transparent outline-none rounded-md px-1.5 -mx-1.5 py-0.5 ring-1 ring-primary/50"
                  aria-label="Issue title"
                />
              ) : (
                <h1
                  className="text-3xl font-semibold tracking-[-0.02em] text-foreground cursor-text hover:bg-surface-hover/70 rounded-md px-1.5 -mx-1.5 py-0.5 transition-colors leading-snug"
                  onClick={() => setEditingTitle(true)}
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === "Enter") setEditingTitle(true); }}
                  role="button"
                  aria-label="Click to edit title"
                  title="Click to edit"
                >
                  {ticket.title}
                </h1>
              )}


              {/* Description: text with screenshots; edit to paste or drop more */}
              <section className="-mt-4">
                {editingDesc ? (
                  <div>
                    <ImageTextarea
                      value={descValue}
                      onValueChange={setDescValue}
                      autoFocus
                      maxLength={5000}
                      minHeight={140}
                      placeholder="What is this issue about? Paste or drop screenshots here."
                      aria-label="Issue description"
                      className="text-base"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                          e.preventDefault();
                          saveDescription();
                        }
                        if (e.key === "Escape") {
                          e.preventDefault();
                          cancelDescription();
                        }
                      }}
                    />
                    <div className="flex items-center gap-2 mt-2">
                      <button onClick={saveDescription} className="h-8 px-3 rounded-md text-sm font-semibold bg-primary text-primary-foreground">
                        Save
                      </button>
                      <button onClick={cancelDescription} className="h-8 px-3 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-surface-hover">
                        Cancel
                      </button>
                      <span className="text-xs text-tertiary ml-auto hidden sm:inline">Ctrl+Enter saves, Esc cancels</span>
                    </div>
                  </div>
                ) : ticket.description?.trim() ? (
                  <div className="group/desc relative">
                    <div
                      className="rounded-md px-1.5 -mx-1.5 py-1.5 hover:bg-surface-hover/50 transition-colors cursor-text"
                      onClick={(e) => {
                        // Clicking text edits; clicking a screenshot opens it instead.
                        if ((e.target as HTMLElement).closest("button, a")) return;
                        setEditingDesc(true);
                      }}
                    >
                      <RichText text={ticket.description} className="text-base text-foreground/90 leading-relaxed" />
                    </div>
                    <button
                      onClick={() => setEditingDesc(true)}
                      className="absolute -top-1 right-0 h-7 px-2 inline-flex items-center gap-1 rounded-md text-xs text-muted-foreground bg-surface-elevated border border-surface-border opacity-0 group-hover/desc:opacity-100 focus-visible:opacity-100 transition-opacity"
                    >
                      <Pencil size={12} /> Edit description
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setEditingDesc(true)}
                    className="w-full text-left px-1.5 -mx-1.5 py-1.5 rounded-md text-base text-tertiary hover:bg-surface-hover/50 transition-colors"
                  >
                    Add a description…
                  </button>
                )}
              </section>

              <AttachmentsSection
                ticketId={ticket.id}
                attachments={ticket.attachments ?? []}
                canEdit={boardAccess}
                currentUserId={currentUserId}
                currentUserRole={currentUserRole}
                onChange={(attachments) => {
                  setTicket((t) => ({ ...t, attachments }));
                  refreshActivity();
                }}
              />

              <ChildIssues ticket={ticket} relations={relations} canEdit={boardAccess} onChanged={reloadRelations} />

              <LinkedIssues ticketId={ticket.id} issueKey={issueKey} links={relations.links} onChanged={reloadRelations} />

              {/* Comments / Activity tabs */}
              <section>
                <div className="flex items-center gap-5 border-b border-surface-border mb-4">
                  <button
                    onClick={() => setTab("comments")}
                    className={`relative flex items-center gap-1.5 h-9 text-sm font-medium transition-colors ${
                      tab === "comments" ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <MessageSquare size={13} />
                    Comments ({commentsTotal})
                    {tab === "comments" && <Mark name="underline" draw stretch className="sk-tab" />}
                  </button>
                  <button
                    onClick={() => setTab("activity")}
                    className={`relative flex items-center gap-1.5 h-9 text-sm font-medium transition-colors ${
                      tab === "activity" ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Clock size={13} />
                    Activity ({activityTotal})
                    {tab === "activity" && <Mark name="underline" draw stretch className="sk-tab" />}
                  </button>
                </div>

                {tab === "comments" ? (
                  <>
                    <div className="space-y-4">
                      {ticket.comments.length === 0 && (
                        <p className="text-sm text-tertiary py-1">No comments yet — start the discussion.</p>
                      )}
                      {hiddenCommentCount === 0 && commentsNotSent > 0 && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <p className="text-tertiary">
                            Showing the newest {ticket.comments.length} of {commentsTotal} comments.
                          </p>
                          {ticket.commentsNextCursor && (
                            <button
                              onClick={() => loadOlder("comments")}
                              disabled={loadingOlder !== null}
                              aria-busy={loadingOlder === "comments"}
                              className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline disabled:opacity-60 disabled:no-underline"
                            >
                              {loadingOlder === "comments" && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}
                              {loadingOlder === "comments" ? "Loading…" : "Load older comments"}
                            </button>
                          )}
                        </div>
                      )}
                      {hiddenCommentCount > 0 && (
                        <button
                          onClick={() => setVisibleComments((v) => v + COMMENT_PAGE)}
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          Show {Math.min(COMMENT_PAGE, hiddenCommentCount)} older comments ({hiddenCommentCount} hidden)
                        </button>
                      )}
                      {shownComments.map((comment) => (
                        <div key={comment.id} className="flex gap-2.5">
                          <Avatar displayName={comment.author.displayName} avatarColor={comment.author.avatarColor} size="sm" />
                          <div className="flex-1 min-w-0 pt-0.5">
                            <div className="flex items-baseline gap-2 mb-0.5 text-xs text-muted-foreground">
                              <span className="text-sm font-medium text-foreground">{comment.author.displayName}</span>
                              <RelativeTime date={comment.createdAt} />
                              {comment.editedAt && <span title={new Date(comment.editedAt).toLocaleString()}>(edited)</span>}
                            </div>
                            {editingCommentId === comment.id ? (
                              <div>
                                <MentionInput value={editBody} onChange={setEditBody} onSubmit={() => saveCommentEdit(comment.id)} members={allUsers} maxLength={2000} autoFocus hint={null} onUploadingChange={setCommentUploading} />
                                <div className="flex gap-2 mt-2">
                                  <button type="button" onClick={() => saveCommentEdit(comment.id)} disabled={!editBody.trim() || commentUploading} className="px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40" style={{ background: "hsl(var(--primary))", color: "hsl(var(--primary-foreground))" }}>
                                    Save
                                  </button>
                                  <button type="button" onClick={() => setEditingCommentId(null)} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground hover:text-foreground">
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <MentionBody body={comment.body} />
                                {(comment.author.id === currentUserId || currentUserRole === "ADMIN") && (
                                  <div className="mt-1 flex gap-3 text-xs text-muted-foreground">
                                    {comment.author.id === currentUserId && (
                                      <button type="button" onClick={() => { setEditingCommentId(comment.id); setEditBody(comment.body); }} className="hover:text-foreground hover:underline">
                                        Edit
                                      </button>
                                    )}
                                    <button type="button" onClick={() => removeComment(comment.id)} className="hover:text-danger hover:underline">
                                      Delete
                                    </button>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2.5 mt-4">
                      <div className="flex-1 min-w-0">
                        <MentionInput
                          id={`issue-comment-${ticket.id}`}
                          value={commentBody}
                          onChange={setCommentBody}
                          onSubmit={handleAddComment}
                          members={allUsers}
                          submitting={isSubmittingComment}
                          onUploadingChange={setCommentUploading}
                          maxLength={2000}
                        />
                        <div className="flex justify-end mt-2">
                          <button
                            onClick={handleAddComment}
                            disabled={!commentBody.trim() || isSubmittingComment || commentUploading}
                            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white transition-opacity disabled:opacity-40"
                            style={{ background: "hsl(var(--primary))", color: "hsl(var(--primary-foreground))" }}
                          >
                            {isSubmittingComment ? <Loader2 size={14} className="animate-spin" /> : <Send size={13} />}
                            {isSubmittingComment ? "Posting…" : "Comment"}
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <ol className="relative border-l border-surface-border ml-1.5 space-y-3 pl-4 py-1">
                    {ticket.activityLogs.length === 0 && (
                      <p className="text-sm text-tertiary">No activity yet.</p>
                    )}
                    {shownActivity.map((log) => (
                      <li key={log.id} className="relative">
                        <span className="absolute -left-[20.5px] top-1.5 w-2 h-2 rounded-full bg-surface-elevated ring-1 ring-muted-foreground/50" />
                        <p className="text-xs text-foreground/85 leading-snug">{activityToSentence(log)}</p>
                        <RelativeTime date={log.createdAt} />
                      </li>
                    ))}
                    {shownActivity.length < ticket.activityLogs.length && (
                      <button
                        onClick={() => setVisibleActivity((v) => v + ACTIVITY_PAGE)}
                        className="text-xs font-semibold text-primary hover:underline mt-1"
                      >
                        Show older activity ({ticket.activityLogs.length - shownActivity.length} more)
                      </button>
                    )}
                    {shownActivity.length === ticket.activityLogs.length && activityNotSent > 0 && (
                      <li className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs mt-1">
                        <span className="text-tertiary">
                          Showing the newest {ticket.activityLogs.length} of {activityTotal} events.
                        </span>
                        {ticket.activityNextCursor && (
                          <button
                            onClick={() => loadOlder("activity")}
                            disabled={loadingOlder !== null}
                            aria-busy={loadingOlder === "activity"}
                            className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline disabled:opacity-60 disabled:no-underline"
                          >
                            {loadingOlder === "activity" && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}
                            {loadingOlder === "activity" ? "Loading…" : "Load older activity"}
                          </button>
                        )}
                      </li>
                    )}
                  </ol>
                )}
              </section>
            </div>

            {/* Details sidebar */}
            <aside className="bg-surface-base border-t sm:border-t-0 sm:border-l border-surface-border px-5 py-5 space-y-5 sm:overflow-y-auto">
              {!boardAccess && (
                <p className="text-xs leading-relaxed text-muted-foreground rounded-lg border border-surface-border bg-surface-elevated px-3 py-2.5">
                  You can see this issue because it&apos;s assigned to you. Ask an admin for access to {ticket.board?.name ?? "its board"} to change its status, labels or assignees.
                </p>
              )}
              <PropRow label="Status">
                {!boardAccess ? (
                  <span className="flex items-center gap-2 h-8 px-2 text-sm text-foreground">
                    <StageIcon stage={stageOf(ticket.column)} />
                    <span className="truncate">{ticket.column.name}</span>
                  </span>
                ) : (
                <span className="relative flex items-center">
                  <span className="absolute left-2 pointer-events-none">
                    <StageIcon stage={stageOf(sortedColumns.find((c) => c.id === ticket.columnId) ?? "")} />
                  </span>
                  <select
                    value={ticket.columnId}
                    onChange={(e) => handleColumnChange(e.target.value)}
                    className="w-full appearance-none h-8 pl-7 pr-7 rounded-md text-sm text-foreground bg-transparent hover:bg-surface-hover border border-transparent hover:border-surface-border outline-none cursor-pointer transition-colors focus-visible:border-primary/60"
                    aria-label="Issue status"
                  >
                    {sortedColumns.map((col) => (
                      <option key={col.id} value={col.id} style={{ background: "hsl(var(--surface-elevated))" }}>
                        {col.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={13} className="absolute right-2 pointer-events-none text-muted-foreground" />
                </span>
                )}
              </PropRow>

              <PropRow label="Type">
                {ticket.type === "SUBTASK" ? (
                  <span className="flex items-center gap-2 h-8 px-2 text-sm text-foreground">
                    <TypeIcon type="SUBTASK" size={13} />
                    {TYPE_LABEL.SUBTASK}
                  </span>
                ) : (
                  <span className="relative flex items-center">
                    <span className="absolute left-2 pointer-events-none">
                      <TypeIcon type={ticket.type} size={13} />
                    </span>
                    <select
                      value={ticket.type}
                      onChange={(e) => handleTypeChange(e.target.value as StandaloneTicketType)}
                      className="w-full appearance-none h-8 pl-7 pr-7 rounded-md text-sm text-foreground bg-transparent hover:bg-surface-hover border border-transparent hover:border-surface-border outline-none cursor-pointer transition-colors focus-visible:border-primary/60"
                      aria-label="Issue type"
                    >
                      {STANDALONE_TICKET_TYPES.map((t) => (
                        <option key={t} value={t} style={{ background: "hsl(var(--surface-elevated))" }}>
                          {TYPE_LABEL[t]}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={13} className="absolute right-2 pointer-events-none text-muted-foreground" />
                  </span>
                )}
              </PropRow>

              <ParentField ticket={ticket} parent={relations.parent} canEdit={boardAccess} onChanged={reloadRelations} />

              <PropRow label="Priority">
                <span className="relative flex items-center">
                  <span className="absolute left-2 pointer-events-none">
                    <PriorityIcon priority={ticket.priority} size={13} />
                  </span>
                  <select
                    value={ticket.priority}
                    onChange={(e) => handlePriorityChange(e.target.value as Ticket["priority"])}
                    className="w-full appearance-none h-8 pl-7 pr-7 rounded-md text-sm text-foreground bg-transparent hover:bg-surface-hover border border-transparent hover:border-surface-border outline-none cursor-pointer transition-colors focus-visible:border-primary/60"
                    aria-label="Issue priority"
                  >
                    {(["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => (
                      <option key={p} value={p} style={{ background: "hsl(var(--surface-elevated))" }}>
                        {PRIORITY_LABEL[p]}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={13} className="absolute right-2 pointer-events-none text-muted-foreground" />
                </span>
              </PropRow>

              <PlanningFields
                ticketId={ticket.id}
                type={ticket.type}
                points={ticket.storyPoints ?? null}
                sprint={ticket.sprint ?? null}
                scrum={ticket.board?.type === "SCRUM"}
                sprints={ticket.boardSprints ?? []}
                canPlan={boardAccess}
                onChanged={refreshActivity}
              />

              <ReleaseField
                ticketId={ticket.id}
                value={ticket.fixVersion ?? null}
                versions={ticket.boardVersions ?? []}
                canEdit={boardAccess}
                onChange={(fixVersion) => {
                  setTicket((t) => ({ ...t, fixVersion, fixVersionId: fixVersion?.id ?? null }));
                  refreshActivity();
                }}
              />

              <div className="h-px bg-surface-border" />

              {/* Assignees (multi) */}
              <div className="relative">
                <h2 className="text-xs text-muted-foreground mb-2 flex items-center gap-1.5">
                  Assignees
                </h2>
                {assignees.length > 0 ? (
                  <div className="space-y-1.5 mb-2">
                    {assignees.map((a, i) => (
                      <div key={a.id} className="flex items-center gap-2 group/a">
                        <Avatar displayName={a.displayName} avatarColor={a.avatarColor} size="sm" />
                        <span className="text-sm font-medium text-foreground truncate flex-1">{a.displayName}</span>
                        {i === 0 && assignees.length > 1 && <span className="text-2xs text-muted-foreground">Primary</span>}
                        {boardAccess && (
                        <button
                          onClick={() => handleAssigneeToggle(a.id)}
                          className="opacity-0 group-hover/a:opacity-100 group-focus-within/a:opacity-100 focus-visible:opacity-100 text-muted-foreground hover:text-red-500 transition-all text-sm leading-none px-1"
                          aria-label={`Remove ${a.displayName}`}
                        >
                          ×
                        </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-tertiary mb-2">Unassigned</p>
                )}
                {boardAccess && (
                <Menu
                  label="Assignees"
                  align="start"
                  open={assigneeOpen}
                  onOpenChange={setAssigneeOpen}
                  className="w-60 max-h-64 overflow-y-auto"
                  trigger={(props) => (
                    <button
                      {...props}
                      className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors rounded focus-visible:outline-none focus-visible:shadow-focus"
                    >
                      <Plus size={13} /> {assignees.length > 0 ? "Add / remove" : "Assign"}
                    </button>
                  )}
                >
                  {pickableUsers.length === 0 && (
                    <p className="px-2 py-2 text-xs text-muted-foreground">
                      No one else can open this board. An admin can add people in People → Manage access.
                    </p>
                  )}
                  {pickableUsers.map((u) => {
                    const checked = assignees.some((a) => a.id === u.id);
                    return (
                      <MenuItem key={u.id} type="checkbox" checked={checked} keepOpen onSelect={() => handleAssigneeToggle(u.id)}>
                        <span
                          className={`w-4 h-4 rounded-[5px] border flex items-center justify-center flex-shrink-0 ${checked ? "bg-primary border-primary text-primary-foreground" : "border-surface-border"}`}
                          aria-hidden="true"
                        >
                          {checked && <Check size={11} strokeWidth={3.5} />}
                        </span>
                        <Avatar displayName={u.displayName} avatarColor={u.avatarColor} size="sm" />
                        <span className="text-sm font-medium text-foreground truncate">{u.displayName}</span>
                      </MenuItem>
                    );
                  })}
                </Menu>
                )}
              </div>

              {/* Labels + custom */}
              <div>
                <h2 className="text-xs text-muted-foreground mb-2 flex items-center gap-1.5">
                  Labels
                </h2>
                {!boardAccess ? (
                  ticket.labels.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {ticket.labels.map((label) => (
                        <span key={label.id} className="inline-flex items-center gap-1.5 h-6 px-2 rounded-full text-xs border border-surface-border text-foreground">
                          <span className="w-2 h-2 rounded-full" style={{ background: label.color }} />
                          {label.name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-tertiary">No labels</p>
                  )
                ) : (
                <>
                <input
                  value={labelQuery}
                  onChange={(e) => setLabelQuery(e.target.value)}
                  placeholder="Search labels…"
                  className="w-full h-8 px-2.5 mb-2 rounded-md text-sm bg-surface-elevated border border-surface-border outline-none focus:border-primary/60 placeholder:text-tertiary"
                  aria-label="Search labels"
                />
                <div className="flex flex-wrap gap-1.5">
                  {filteredLabels.map((label) => {
                    const selected = ticket.labels.some((l) => l.id === label.id);
                    return (
                      <button
                        key={label.id}
                        onClick={() => handleLabelToggle(label.id, selected)}
                        className={`inline-flex items-center gap-1.5 h-6 px-2 rounded-full text-xs transition-colors border ${
                          selected ? "border-foreground/25 bg-surface-elevated text-foreground" : "border-surface-border text-muted-foreground hover:text-foreground hover:border-foreground/20"
                        }`}
                        aria-pressed={selected}
                      >
                        <span className="w-2 h-2 rounded-full" style={{ background: label.color }} />
                        {label.name}
                        {selected && <Check size={11} strokeWidth={2.5} />}
                      </button>
                    );
                  })}
                </div>
                {!showNewLabel ? (
                  <button
                    onClick={() => setShowNewLabel(true)}
                    className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <Plus size={13} /> Add custom label
                  </button>
                ) : (
                  <div className="mt-2 p-2.5 rounded-lg bg-surface-base border border-surface-border space-y-2">
                    <input
                      value={newLabelName}
                      onChange={(e) => setNewLabelName(e.target.value)}
                      placeholder="Label name…"
                      maxLength={30}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-surface-elevated border border-surface-border outline-none focus:border-primary/60"
                      aria-label="New label name"
                    />
                    <div className="flex items-center gap-1.5">
                      {LABEL_COLORS.map((c) => (
                        <button
                          key={c}
                          onClick={() => setNewLabelColor(c)}
                          className={`w-5 h-5 rounded-full ring-offset-2 ring-offset-transparent transition-all ${newLabelColor === c ? "ring-2 ring-primary scale-110" : ""}`}
                          style={{ background: c }}
                          aria-label={`Color ${c}`}
                        />
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={handleCreateLabel}
                        disabled={!newLabelName.trim() || creatingLabel}
                        className="flex-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-40"
                        style={{ background: "hsl(var(--primary))", color: "hsl(var(--primary-foreground))" }}
                      >
                        {creatingLabel ? "Adding…" : "Add label"}
                      </button>
                      <button
                        onClick={() => { setShowNewLabel(false); setNewLabelName(""); }}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground hover:text-foreground"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
                </>
                )}
              </div>

              <StartDateField ticketId={ticket.id} value={ticket.startDate} canEdit={boardAccess} onChange={(startDate) => {
                  setTicket((t) => ({ ...t, startDate }));
                  refreshActivity();
                }}
              />

              {/* Due date */}
              <div>
                <h2 className="text-xs text-muted-foreground mb-2 flex items-center gap-1.5">
                  Due date
                </h2>
                <input
                  type="date"
                  value={ticket.dueDate ? toLocalDateInput(ticket.dueDate) : ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    // Noon local time: immune to UTC day-shifts in either direction
                    const asDate = val ? new Date(`${val}T12:00:00`) : null;
                    setTicket((t) => ({ ...t, dueDate: asDate }));
                    save({ dueDate: val ? asDate!.toISOString() : null });
                  }}
                  className="w-full h-8 px-2.5 rounded-md text-sm text-foreground bg-surface-elevated border border-surface-border outline-none focus:border-primary/60"
                  aria-label="Due date"
                />
              </div>

              <TimeTrackingField
                ticketId={ticket.id}
                estimate={ticket.estimateMinutes ?? null}
                remaining={ticket.remainingMinutes ?? null}
                spent={ticket.timeSpentMinutes ?? 0}
                workLogs={ticket.workLogs ?? []}
                canEdit={boardAccess}
                currentUserId={currentUserId}
                currentUserRole={currentUserRole}
                onChange={(n) => {
                  setTicket((t) => ({
                    ...t,
                    ...(n.estimate !== undefined && { estimateMinutes: n.estimate }),
                    ...(n.remaining !== undefined && { remainingMinutes: n.remaining }),
                    ...(n.spent !== undefined && { timeSpentMinutes: n.spent }),
                    ...(n.workLogs !== undefined && { workLogs: n.workLogs }),
                  }));
                  refreshActivity();
                }}
              />

              {/* Reporter */}
              <div>
                <h2 className="text-xs text-muted-foreground mb-2">Reporter</h2>
                <div className="flex items-center gap-2">
                  <Avatar displayName={ticket.createdBy.displayName} avatarColor={ticket.createdBy.avatarColor} size="sm" />
                  <span className="text-sm font-medium text-foreground">{ticket.createdBy.displayName}</span>
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  Created {clock ? formatDistance(new Date(ticket.createdAt), clock.now, { addSuffix: true }) : ""}
                </p>
                {ticket.importedFrom && (
                  <p className="text-xs text-muted-foreground mt-1">Imported from {importSourceLabel(ticket.importedFrom)}</p>
                )}
              </div>

              <DevelopmentPanel development={ticket.development} issueKey={issueKey} title={ticket.title} />
            </aside>
          </div>
        </div>
      </Sheet>
    </>
  );
}

function PropRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}
