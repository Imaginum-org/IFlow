"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bold, Code, Italic, List, SendHorizontal, Smile, Strikethrough, TextQuote } from "lucide-react";
import { toast } from "sonner";
import { MentionInput, TOOL_BUTTON, type MentionInputHandle } from "@/components/board/MentionInput";
import { Popover, useCloseOverlay } from "@/components/ui";
import { COMPOSER_EMOJI, MAX_MESSAGE_LENGTH } from "@/lib/chat/rules";
import type { ChatMessage, ChatUser } from "@/lib/chat/types";
import { sendMessage, sendTyping } from "@/server/actions/chat.actions";
import { useOptionalChat } from "./ChatProvider";
import { cn } from "@/lib/utils";

/** "@channel" in the @ list; direct messages have no such thing. */
export const EVERYONE = [{ handle: "channel", label: "Everyone in this channel" }];

/**
 * The message box: Enter sends, Shift+Enter adds a line, @ mentions people, screenshots can
 * be pasted, dropped or picked, and the buttons add formatting and emoji. Unsent text is kept
 * per conversation for this tab.
 */
export function Composer({
  channelId,
  parentId,
  placeholder,
  people,
  isDm,
  onSent,
  onEditLast,
  autoFocus,
}: {
  channelId: string;
  parentId?: string | null;
  placeholder: string;
  people: ChatUser[];
  isDm: boolean;
  onSent: (m: ChatMessage) => void;
  /** Arrow up in the empty box. */
  onEditLast?: () => void;
  autoFocus?: boolean;
}) {
  const draftKey = `iflow:chat-draft:${channelId}:${parentId ?? ""}`;
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const lastTyping = useRef(0);
  const input = useRef<MentionInputHandle>(null);
  const chat = useOptionalChat();

  useEffect(() => {
    try {
      setBody(window.sessionStorage.getItem(draftKey) ?? "");
    } catch {
      setBody("");
    }
  }, [draftKey]);
  const change = useCallback(
    (v: string) => {
      setBody(v);
      try {
        if (v) window.sessionStorage.setItem(draftKey, v);
        else window.sessionStorage.removeItem(draftKey);
      } catch {}
    },
    [draftKey],
  );

  const typing = useCallback(() => {
    if (!chat?.connected) return;
    const now = Date.now();
    if (now - lastTyping.current < 3500) return;
    lastTyping.current = now;
    void sendTyping({ channelId });
  }, [chat?.connected, channelId]);

  const send = async () => {
    const text = body.trim();
    if (!text || sending || uploading) return;
    setSending(true);
    const res = await sendMessage({ channelId, body: text, parentId: parentId ?? null }).catch(() => ({
      success: false as const,
      error: "Couldn't reach IFlow. Check your connection.",
    }));
    setSending(false);
    if (!res.success) return toast.error(res.error);
    change("");
    lastTyping.current = 0;
    onSent(res.data);
  };
  const ready = !!body.trim() && !sending && !uploading;

  const tool = (label: string, icon: React.ReactNode, run: (el: MentionInputHandle) => void, className?: string) => (
    <button
      type="button"
      // Keep the text selected while the button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => input.current && run(input.current)}
      className={cn(TOOL_BUTTON, className)}
      aria-label={label}
      title={label}
    >
      {icon}
    </button>
  );

  return (
    <MentionInput
      ref={input}
      value={body}
      onChange={change}
      onSubmit={send}
      members={people}
      groups={isDm ? undefined : EVERYONE}
      placeholder={placeholder}
      submitting={sending}
      maxLength={MAX_MESSAGE_LENGTH}
      submitOnEnter
      rows={1}
      autoFocus={autoFocus}
      focusKey={draftKey}
      onTyping={typing}
      onUploadingChange={setUploading}
      onArrowUpEmpty={onEditLast}
      ariaLabel={placeholder}
      tools={
        <>
          <Popover
            label="Emoji"
            align="start"
            className="w-[264px] p-2"
            trigger={(p) => (
              <button {...p} type="button" className={TOOL_BUTTON} aria-label="Add an emoji" title="Emoji">
                <Smile size={15} />
              </button>
            )}
          >
            <ComposerEmoji onPick={(e) => input.current?.insert(e)} />
          </Popover>
          <span className="mx-1 h-4 w-px bg-surface-border" aria-hidden />
          {tool("Bold (Ctrl+B)", <Bold size={15} />, (i) => i.wrap("*"))}
          {tool("Italic (Ctrl+I)", <Italic size={15} />, (i) => i.wrap("_"))}
          {tool("Strikethrough", <Strikethrough size={15} />, (i) => i.wrap("~"), "hidden sm:flex")}
          {tool("Code (Ctrl+E)", <Code size={15} />, (i) => i.wrap("`"))}
          {tool("List", <List size={15} />, (i) => i.prefixLines("- "), "hidden sm:flex")}
          {tool("Quote", <TextQuote size={15} />, (i) => i.prefixLines("> "), "hidden sm:flex")}
        </>
      }
      actions={
        <button
          type="button"
          onClick={send}
          disabled={!ready}
          className={cn(
            "h-7 w-7 flex items-center justify-center rounded-md transition-colors",
            ready ? "bg-primary text-primary-foreground hover:bg-primary/90" : "text-tertiary",
          )}
          aria-label="Send message"
          title={uploading ? "Waiting for the image to upload" : "Send"}
        >
          <SendHorizontal size={14} />
        </button>
      }
      hint={
        <>
          <span className="font-mono">Enter</span> to send, <span className="font-mono">Shift+Enter</span> for a new line,{" "}
          <span className="font-mono font-semibold text-primary">@</span> to mention someone
        </>
      }
    />
  );
}

function ComposerEmoji({ onPick }: { onPick: (emoji: string) => void }) {
  const close = useCloseOverlay();
  return (
    <div className="grid grid-cols-8 gap-0.5" role="group" aria-label="Emoji">
      {COMPOSER_EMOJI.map((e) => (
        <button
          key={e}
          type="button"
          onClick={() => {
            close(false);
            onPick(e);
          }}
          className="h-[30px] rounded-md text-[17px] hover:bg-surface-hover focus-visible:bg-surface-hover"
          aria-label={`Insert ${e}`}
        >
          {e}
        </button>
      ))}
    </div>
  );
}
