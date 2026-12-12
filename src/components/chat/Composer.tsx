"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SendHorizontal } from "lucide-react";
import { toast } from "sonner";
import { MentionInput } from "@/components/board/MentionInput";
import { MAX_MESSAGE_LENGTH } from "@/lib/chat/rules";
import type { ChatMessage, ChatUser } from "@/lib/chat/types";
import { sendMessage, sendTyping } from "@/server/actions/chat.actions";
import { useOptionalChat } from "./ChatProvider";
import { cn } from "@/lib/utils";

/**
 * The message box: Enter sends, Shift+Enter adds a line, @ mentions people, screenshots can
 * be pasted, dropped or picked. Unsent text is kept per conversation for this tab.
 */
export function Composer({
  channelId,
  parentId,
  placeholder,
  people,
  onSent,
  autoFocus,
}: {
  channelId: string;
  parentId?: string | null;
  placeholder: string;
  people: ChatUser[];
  onSent: (m: ChatMessage) => void;
  autoFocus?: boolean;
}) {
  const draftKey = `iflow:chat-draft:${channelId}:${parentId ?? ""}`;
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const lastTyping = useRef(0);
  const chat = useOptionalChat();

  useEffect(() => {
    try {
      setBody(window.sessionStorage.getItem(draftKey) ?? "");
    } catch {
      setBody("");
    }
  }, [draftKey]);
  const change = (v: string) => {
    setBody(v);
    try {
      if (v) window.sessionStorage.setItem(draftKey, v);
      else window.sessionStorage.removeItem(draftKey);
    } catch {}
  };

  const typing = useCallback(() => {
    if (!chat?.connected) return;
    const now = Date.now();
    if (now - lastTyping.current < 3500) return;
    lastTyping.current = now;
    void sendTyping({ channelId });
  }, [chat?.connected, channelId]);

  const send = async () => {
    const text = body.trim();
    if (!text || sending) return;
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

  return (
    <div className="relative">
      <MentionInput
        value={body}
        onChange={change}
        onSubmit={send}
        members={people}
        placeholder={placeholder}
        submitting={sending}
        maxLength={MAX_MESSAGE_LENGTH}
        submitOnEnter
        rows={3}
        autoFocus={autoFocus}
        focusKey={draftKey}
        onTyping={typing}
        ariaLabel={placeholder}
        hint={
          <>
            <span className="font-mono">Enter</span> to send, <span className="font-mono">Shift+Enter</span> for a new line,{" "}
            <span className="font-mono font-semibold text-primary">@</span> to mention someone
          </>
        }
      />
      <button
        type="button"
        onClick={send}
        disabled={!body.trim() || sending}
        className={cn(
          "absolute right-2 bottom-[30px] h-7 w-7 flex items-center justify-center rounded-md transition-colors",
          body.trim() ? "bg-primary text-primary-foreground hover:bg-primary/90" : "text-tertiary",
        )}
        aria-label="Send message"
        title="Send"
      >
        <SendHorizontal size={14} />
      </button>
    </div>
  );
}
