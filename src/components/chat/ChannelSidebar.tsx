"use client";

import Link from "next/link";
import { Hash, Lock, Plus, SquarePen, Compass } from "lucide-react";
import { Avatar } from "@/components/shared/Avatar";
import { Menu, MenuItem } from "@/components/ui";
import type { ChatChannelSummary } from "@/lib/chat/types";
import type { Branding } from "@/lib/branding";
import { CompanyMark } from "@/components/shared/CompanyMark";
import { useOptionalChat } from "./ChatProvider";
import { cn } from "@/lib/utils";

export function ChannelSidebar({
  channels,
  activeId,
  branding,
  onNewChannel,
  onBrowse,
  onNewMessage,
  className,
}: {
  channels: ChatChannelSummary[];
  activeId: string | null;
  branding: Branding;
  onNewChannel: () => void;
  onBrowse: () => void;
  onNewMessage: () => void;
  className?: string;
}) {
  const chat = useOptionalChat();
  const unread = (c: ChatChannelSummary) => c.id !== activeId && (chat ? chat.unread.has(c.id) : c.unread);
  const rooms = channels.filter((c) => c.kind !== "DM");
  const dms = channels.filter((c) => c.kind === "DM");

  return (
    <nav className={cn("flex flex-col min-h-0 bg-surface-base border-r border-surface-border", className)} aria-label="Conversations">
      <div className="h-12 shrink-0 flex items-center justify-between gap-2 pl-4 pr-2 border-b border-surface-border">
        <div className="flex items-center gap-2 min-w-0">
          <CompanyMark branding={branding} size={22} />
          <span className="text-sm font-semibold text-foreground truncate">{branding.name}</span>
        </div>
        <button
          type="button"
          onClick={onNewMessage}
          className="h-8 w-8 shrink-0 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover"
          aria-label="New message"
          title="New message"
        >
          <SquarePen size={16} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2 py-3 space-y-5">
        <div>
          <div className="flex items-center justify-between pl-2 pr-1 mb-1">
            <p className="text-xs font-medium text-tertiary">Channels</p>
            <Menu
              label="Channel actions"
              align="end"
              trigger={(p) => (
                <button {...p} type="button" className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-surface-hover" aria-label="Add channels">
                  <Plus size={14} />
                </button>
              )}
            >
              <MenuItem icon={<Plus size={14} />} onSelect={onNewChannel}>
                Create a channel
              </MenuItem>
              <MenuItem icon={<Compass size={14} />} onSelect={onBrowse}>
                Browse channels
              </MenuItem>
            </Menu>
          </div>
          <ul className="space-y-px">
            {rooms.map((c) => (
              <li key={c.id}>
                <Row href={`/chat/${c.id}`} active={c.id === activeId} unread={unread(c)} label={c.label}>
                  {c.kind === "PRIVATE" ? <Lock size={14} strokeWidth={2.25} /> : <Hash size={14} strokeWidth={2.25} />}
                </Row>
              </li>
            ))}
            <li>
              <button type="button" onClick={onBrowse} className="w-full flex items-center gap-2 h-8 px-2 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-surface-hover/70">
                <Compass size={14} /> Browse channels
              </button>
            </li>
          </ul>
        </div>

        <div>
          <div className="flex items-center justify-between pl-2 pr-1 mb-1">
            <p className="text-xs font-medium text-tertiary">Direct messages</p>
            <button type="button" onClick={onNewMessage} className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-surface-hover" aria-label="New direct message">
              <Plus size={14} />
            </button>
          </div>
          <ul className="space-y-px">
            {dms.map((c) => (
              <li key={c.id}>
                <Row href={`/chat/${c.id}`} active={c.id === activeId} unread={unread(c)} label={c.label}>
                  {c.dmUsers.length === 0 ? (
                    <span className="w-5 h-5 rounded-full border border-dashed border-muted-foreground/50" />
                  ) : c.dmUsers.length === 1 ? (
                    <Avatar displayName={c.dmUsers[0]!.displayName} avatarColor={c.dmUsers[0]!.avatarColor} size="xs" />
                  ) : (
                    <span className="w-5 h-5 rounded-md bg-surface-elevated ring-1 ring-surface-border text-[10px] font-semibold flex items-center justify-center text-muted-foreground">
                      {c.dmUsers.length}
                    </span>
                  )}
                </Row>
              </li>
            ))}
            {dms.length === 0 && <li className="px-2 py-1 text-xs text-tertiary">Start one with the pen button above.</li>}
          </ul>
        </div>
      </div>
    </nav>
  );
}

function Row({ href, active, unread, label, children }: { href: string; active: boolean; unread: boolean; label: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2 h-8 px-2 rounded-md text-sm transition-colors",
        active
          ? "bg-surface-elevated text-foreground font-medium shadow-chip ring-1 ring-surface-border"
          : unread
            ? "text-foreground font-semibold hover:bg-surface-hover/70"
            : "text-muted-foreground hover:text-foreground hover:bg-surface-hover/70",
      )}
    >
      <span className={cn("w-5 flex justify-center shrink-0", active ? "text-primary" : "")}>{children}</span>
      <span className="truncate flex-1">{label}</span>
      {unread && <span className="w-2 h-2 rounded-full bg-primary shrink-0" aria-label="unread" />}
    </Link>
  );
}
