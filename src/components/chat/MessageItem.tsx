"use client";

import { memo, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Copy, CornerDownRight, Link2, Lock, MailOpen, MessageSquareText, MoreHorizontal, Pencil, SmilePlus, SquarePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MentionInput } from "@/components/board/MentionInput";
import { Avatar } from "@/components/shared/Avatar";
import { RichText } from "@/components/shared/ImageAttachments";
import { stageOf, StageIcon, TypeIcon } from "@/components/shared/StatusGlyphs";
import { useClock } from "@/components/shared/clock";
import { Button, Menu, MenuItem, MenuSeparator, Popover, useCloseOverlay, useConfirm } from "@/components/ui";
import { splitImages } from "@/lib/image-text";
import { CHAT_EMOJI, MAX_MESSAGE_LENGTH, QUICK_EMOJI, timeLabel } from "@/lib/chat/rules";
import type { ChatMessage, ChatUser } from "@/lib/chat/types";
import { deleteMessage, editMessage, toggleReaction } from "@/server/actions/chat.actions";
import { EVERYONE } from "./Composer";
import { renderChatText } from "./MessageText";
import { cn } from "@/lib/utils";

type IssuePreview = ChatMessage["issues"][number];

function IssueCard({ issue }: { issue: IssuePreview }) {
  const stage = stageOf(issue.status);
  return (
    <Link
      href={issue.href}
      className="group/issue flex items-center gap-2.5 max-w-md rounded-lg border border-surface-border bg-surface-base px-2.5 py-2 hover:border-primary/40 hover:bg-surface-hover/60 transition-colors"
    >
      <TypeIcon type={issue.type} size={14} />
      <span className="font-mono text-xs font-medium text-muted-foreground shrink-0">{issue.key}</span>
      <span className="text-sm text-foreground truncate min-w-0 flex-1 group-hover/issue:text-primary">{issue.title}</span>
      <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground shrink-0">
        <StageIcon stage={stage} size={12} />
        {issue.status.name}
      </span>
    </Link>
  );
}

/** "Asha created DEV-42 Fix the login button · In progress" — a slim strip tying chat to the work. */
function IssueEventRow({ msg, time }: { msg: ChatMessage; time: string }) {
  const issue = msg.issue;
  // No author: GitHub posted it (pull requests, reviews, merges; src/lib/github-app/sync.ts).
  const who = msg.author?.displayName ?? "GitHub";
  return (
    <div className="flex items-start gap-3 py-1">
      <div className="w-9 shrink-0 flex justify-center pt-1">
        <span className="w-6 h-6 rounded-md bg-primary/10 text-primary flex items-center justify-center">
          <SquarePlus size={13} />
        </span>
      </div>
      <div className="min-w-0 flex-1 text-sm text-muted-foreground leading-6">
        <span className="font-medium text-foreground">{who}</span> {msg.body}
        {issue && !issue.restricted && (
          <>
            {" "}
            <Link href={issue.href} className="inline-flex items-center gap-1.5 align-middle rounded-md border border-surface-border bg-surface-base px-1.5 py-px hover:border-primary/40 transition-colors max-w-full">
              <TypeIcon type={issue.type} size={12} />
              <span className="font-mono text-xs font-medium text-foreground">{issue.key}</span>
              <span className="text-xs text-foreground/90 truncate max-w-[22rem]">{issue.title}</span>
              <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground">
                <StageIcon stage={stageOf(issue.status)} size={11} />
                {issue.status.name}
              </span>
            </Link>
          </>
        )}
        {issue?.restricted && (
          <span className="inline-flex items-center gap-1 align-middle text-xs" title="Restricted: you can't open this issue">
            {" "}
            <Lock size={11} /> <span className="font-mono">{issue.key}</span>
          </span>
        )}
        <span className="ml-2 text-2xs text-tertiary tabular-nums">{time}</span>
      </div>
    </div>
  );
}

export type MessageItemProps = {
  msg: ChatMessage;
  continued: boolean;
  viewer: { id: string; username?: string };
  /** Who can be @mentioned here. */
  people: ChatUser[];
  isDm: boolean;
  /** Member of a channel that isn't archived: can react, reply and edit their own. */
  canWrite: boolean;
  /** Admin or the channel's creator: can delete anyone's message. */
  canModerate: boolean;
  inThread?: boolean;
  highlighted?: boolean;
  /** Changes to a new number when the message should open for editing (arrow up in the box). */
  editRequest?: number;
  onReply?: (msg: ChatMessage) => void;
  onMarkUnread?: (msg: ChatMessage) => void;
  /** Opens a direct message with someone. */
  onOpenPerson?: (userId: string) => void;
  onCreateIssue?: (msg: ChatMessage) => void;
  onChanged: (msg: ChatMessage) => void;
  onDeleted: (id: string) => void;
};

export const MessageItem = memo(function MessageItem({
  msg,
  continued,
  viewer,
  people,
  isDm,
  canWrite,
  canModerate,
  inThread,
  highlighted,
  editRequest = 0,
  onReply,
  onMarkUnread,
  onOpenPerson,
  onCreateIssue,
  onChanged,
  onDeleted,
}: MessageItemProps) {
  const clock = useClock();
  const tz = clock?.timeZone;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(msg.body);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { confirm, dialog } = useConfirm();
  const mine = msg.author?.id === viewer.id;
  const time = timeLabel(msg.createdAt, tz);

  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView({ block: "center" });
  }, [highlighted]);

  const bodyRef = useRef(msg.body);
  bodyRef.current = msg.body;
  useEffect(() => {
    if (!editRequest) return;
    setDraft(bodyRef.current);
    setEditing(true);
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [editRequest]);

  if (msg.deleted) {
    // A deleted message stays as a placeholder only while its thread has replies.
    if (msg.replyCount === 0 || inThread) return null;
    return (
      <div className="flex items-start gap-3 py-1 px-2 -mx-2">
        <div className="w-9 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm italic text-tertiary">This message was deleted.</p>
          {!inThread && <ThreadSummary msg={msg} onOpen={onReply} />}
        </div>
      </div>
    );
  }

  if (msg.kind === "ISSUE_EVENT") {
    return (
      <div ref={ref} id={`m-${msg.id}`} className={cn("px-2 -mx-2 rounded-lg", highlighted && "chat-flash")}>
        <IssueEventRow msg={msg} time={time} />
        {!inThread && <div className="pl-12"><ThreadSummary msg={msg} onOpen={onReply} /></div>}
      </div>
    );
  }

  const react = async (emoji: string) => {
    const res = await toggleReaction({ messageId: msg.id, emoji });
    if (res.success) onChanged(res.data);
    else toast.error(res.error);
  };
  const saveEdit = async () => {
    const body = draft.trim();
    if (busy || uploading) return;
    if (!body || body === msg.body) return setEditing(false);
    setBusy(true);
    const res = await editMessage({ messageId: msg.id, body });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    onChanged(res.data);
    setEditing(false);
  };
  const remove = async () => {
    const ok = await confirm({
      title: "Delete this message?",
      description: mine ? "It will be removed for everyone." : `It will be removed for everyone. ${msg.author?.displayName ?? "The author"} will see that it was deleted.`,
      confirmLabel: "Delete message",
      danger: true,
    });
    if (!ok) return;
    const res = await deleteMessage({ messageId: msg.id });
    if (!res.success) return toast.error(res.error);
    onDeleted(msg.id);
  };
  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(splitImages(msg.body).text);
      toast.success("Text copied");
    } catch {
      toast.error("Couldn't copy the text");
    }
  };
  const cancelEdit = () => {
    setEditing(false);
    setDraft(msg.body);
  };
  const copyLink = async () => {
    const url = `${window.location.origin}/chat/${msg.channelId}?${msg.parentId ? `thread=${msg.parentId}&` : ""}m=${msg.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  };

  return (
    <div
      ref={ref}
      id={`m-${msg.id}`}
      className={cn(
        "group/msg relative flex items-start gap-3 px-2 -mx-2 rounded-lg hover:bg-surface-hover/50 focus-within:bg-surface-hover/50 has-[[aria-expanded=true]]:z-20",
        continued ? "py-0.5" : "pt-2 pb-0.5",
        highlighted && "chat-flash",
      )}
    >
      <div className="w-9 shrink-0 flex justify-center">
        {continued ? (
          <span className="pt-1 text-[10px] leading-5 text-tertiary tabular-nums opacity-0 group-hover/msg:opacity-100 select-none" aria-hidden>
            {time.replace(/\s?[AP]M$/, "")}
          </span>
        ) : (
          <Avatar displayName={msg.author?.displayName ?? "?"} avatarColor={msg.author?.avatarColor} size="sm" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        {!continued && (
          <div className="flex items-baseline gap-2">
            {msg.author && !mine && !isDm && onOpenPerson ? (
              <button type="button" onClick={() => onOpenPerson(msg.author!.id)} className="text-sm font-semibold text-foreground hover:underline" title={`Message ${msg.author.displayName}`}>
                {msg.author.displayName}
              </button>
            ) : (
              <span className="text-sm font-semibold text-foreground">{msg.author?.displayName ?? "Deleted account"}</span>
            )}
            <time dateTime={msg.createdAt} className="text-2xs text-tertiary tabular-nums">
              {time}
            </time>
          </div>
        )}
        {continued && <span className="sr-only">{time}</span>}

        {editing ? (
          <div className="mt-1">
            <MentionInput
              value={draft}
              onChange={setDraft}
              onSubmit={saveEdit}
              onEscape={cancelEdit}
              onUploadingChange={setUploading}
              members={people}
              groups={isDm ? undefined : EVERYONE}
              maxLength={MAX_MESSAGE_LENGTH}
              submitOnEnter
              submitting={busy}
              rows={1}
              autoFocus
              ariaLabel="Edit message"
              hint="Enter to save, Esc to cancel"
              actions={
                <>
                  <Button size="sm" variant="ghost" onClick={cancelEdit}>
                    Cancel
                  </Button>
                  <Button size="sm" variant="primary" onClick={saveEdit} disabled={busy || uploading || !draft.trim()}>
                    {busy ? "Saving…" : "Save"}
                  </Button>
                </>
              }
            />
          </div>
        ) : (
          <RichText
            text={msg.body}
            renderText={(t) => renderChatText(t, { issues: msg.issues, viewerUsername: viewer.username, people, onOpenPerson: isDm ? undefined : onOpenPerson })}
            className="text-sm text-foreground/90 leading-6"
          />
        )}
        {msg.editedAt && !editing && <span className="text-2xs text-tertiary">(edited)</span>}

        {msg.issues.length > 0 && (
          <div className="mt-1.5 space-y-1">
            {msg.issues.map((i) => (
              <IssueCard key={i.id} issue={i} />
            ))}
          </div>
        )}

        {msg.reactions.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1.5">
            {msg.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                disabled={!canWrite}
                onClick={() => react(r.emoji)}
                title={`${r.names.join(", ")}${r.count > r.names.length ? ` and ${r.count - r.names.length} more` : ""}`}
                aria-label={`${r.emoji} ${r.count}${r.mine ? ", including you" : ""}. ${r.mine ? "Remove your reaction" : "React with this"}`}
                aria-pressed={r.mine}
                className={cn(
                  "h-6 px-1.5 inline-flex items-center gap-1 rounded-full border text-xs tabular-nums transition-colors disabled:cursor-default",
                  r.mine ? "border-primary/50 bg-primary/10 text-foreground" : "border-surface-border bg-surface-base text-muted-foreground hover:border-primary/30",
                )}
              >
                <span className="text-[13px] leading-none">{r.emoji}</span>
                {r.count}
              </button>
            ))}
          </div>
        )}

        {!inThread && <ThreadSummary msg={msg} onOpen={onReply} />}
      </div>

      {/* Actions, shown on hover or keyboard focus */}
      {!editing && (
        <div className="absolute -top-3 right-2 hidden group-hover/msg:flex group-focus-within/msg:flex has-[[aria-expanded=true]]:flex items-center gap-0.5 rounded-lg border border-surface-border bg-surface-elevated shadow-pop p-0.5 z-10">
          {canWrite &&
            QUICK_EMOJI.slice(0, 3).map((e) => (
              <button key={e} type="button" onClick={() => react(e)} className="h-7 w-7 rounded-md text-[15px] hover:bg-surface-hover" aria-label={`React with ${e}`}>
                {e}
              </button>
            ))}
          {canWrite && (
            <Popover
              label="Add a reaction"
              align="end"
              className="w-[248px] p-2"
              trigger={(p) => (
                <button {...p} type="button" className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-surface-hover" aria-label="Add a reaction">
                  <SmilePlus size={15} />
                </button>
              )}
            >
              <EmojiGrid onPick={react} />
            </Popover>
          )}
          {!inThread && onReply && (
            <button type="button" onClick={() => onReply(msg)} className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-surface-hover" aria-label="Reply in thread" title="Reply in thread">
              <MessageSquareText size={15} />
            </button>
          )}
          <Menu
            label="Message actions"
            align="end"
            trigger={(p) => (
              <button {...p} type="button" className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-surface-hover" aria-label="More actions">
                <MoreHorizontal size={15} />
              </button>
            )}
          >
            {onCreateIssue && (
              <MenuItem icon={<SquarePlus size={14} />} onSelect={() => onCreateIssue(msg)}>
                Create issue from message
              </MenuItem>
            )}
            {splitImages(msg.body).text.trim() && (
              <MenuItem icon={<Copy size={14} />} onSelect={copyText}>
                Copy text
              </MenuItem>
            )}
            <MenuItem icon={<Link2 size={14} />} onSelect={copyLink}>
              Copy link
            </MenuItem>
            {onMarkUnread && !inThread && (
              <MenuItem icon={<MailOpen size={14} />} onSelect={() => onMarkUnread(msg)}>
                Mark unread from here
              </MenuItem>
            )}
            {mine && canWrite && (
              <MenuItem
                icon={<Pencil size={14} />}
                onSelect={() => {
                  setDraft(msg.body);
                  setEditing(true);
                }}
              >
                Edit message
              </MenuItem>
            )}
            {(mine || canModerate) && (
              <>
                <MenuSeparator />
                <MenuItem icon={<Trash2 size={14} />} danger onSelect={remove}>
                  Delete message
                </MenuItem>
              </>
            )}
          </Menu>
        </div>
      )}
      {dialog}
    </div>
  );
});

function ThreadSummary({ msg, onOpen }: { msg: ChatMessage; onOpen?: (msg: ChatMessage) => void }) {
  const clock = useClock();
  if (msg.replyCount === 0 || !onOpen) return null;
  const last = msg.lastReplyAt && clock ? relative(new Date(msg.lastReplyAt), clock.now) : null;
  return (
    <button
      type="button"
      onClick={() => onOpen(msg)}
      className="mt-1 -ml-1 inline-flex items-center gap-2 rounded-md px-1 py-0.5 hover:bg-surface-elevated hover:ring-1 hover:ring-surface-border transition-colors group/thread"
    >
      <span className="flex -space-x-1.5">
        {msg.replyUsers.map((u) => (
          <span key={u.id} className="ring-2 ring-background rounded-full">
            <Avatar displayName={u.displayName} avatarColor={u.avatarColor} size="xs" />
          </span>
        ))}
      </span>
      <span className="text-xs font-semibold text-primary group-hover/thread:underline">
        {msg.replyCount} {msg.replyCount === 1 ? "reply" : "replies"}
      </span>
      {last && <span className="text-2xs text-tertiary">Last reply {last}</span>}
      <CornerDownRight size={12} className="text-tertiary opacity-0 group-hover/thread:opacity-100" />
    </button>
  );
}

function relative(d: Date, now: number) {
  const mins = Math.floor((now - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days}d ago`;
}

export function EmojiGrid({ onPick }: { onPick: (emoji: string) => void }) {
  const close = useCloseOverlay();
  return (
    <div className="grid grid-cols-8 gap-0.5" role="group" aria-label="Reactions">
      {CHAT_EMOJI.map((e) => (
        <button key={e} type="button" onClick={() => { onPick(e); close(); }} className="h-7 w-7 rounded-md text-[16px] hover:bg-surface-hover focus-visible:bg-surface-hover" aria-label={`React with ${e}`}>
          {e}
        </button>
      ))}
    </div>
  );
}
