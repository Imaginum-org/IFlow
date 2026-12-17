"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import type { User } from "@prisma/client";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { splitBodyByMentions } from "@/lib/mentions";
import { avatarTextColor } from "@/components/shared/avatar-text";
import { imageFiles, RichText, useImageUploads, withSnippet } from "@/components/shared/ImageAttachments";
import { cn } from "@/lib/utils";

type Member = Pick<User, "id" | "displayName" | "avatarColor"> & {
  username?: string;
  isActive?: boolean;
};

interface MentionInputProps {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  members: Member[];
  placeholder?: string;
  autoFocus?: boolean;
  submitting?: boolean;
  /** Longest body the server accepts; an image that wouldn't fit is refused here. */
  maxLength?: number;
  /** Chat style: Enter sends, Shift+Enter starts a new line (default: Ctrl+Enter sends). */
  submitOnEnter?: boolean;
  rows?: number;
  /** Replaces the hint under the box; null hides it. */
  hint?: React.ReactNode | null;
  ariaLabel?: string;
  /** Called (at most every few seconds by the caller) while the person types. */
  onTyping?: () => void;
  /** Focus moves here when this value changes (e.g. the conversation id). */
  focusKey?: string;
  /** The textarea's id (e.g. for a shortcut that focuses it). */
  id?: string;
}

function initialsOf(name: string) {
  return name.split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

/** Textarea with @mention autocomplete (member list + search filter). */
export function MentionInput({
  value,
  onChange,
  onSubmit,
  members,
  placeholder,
  autoFocus,
  submitting,
  maxLength,
  submitOnEnter,
  rows = 3,
  hint,
  ariaLabel,
  onTyping,
  focusKey,
  id,
}: MentionInputProps) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [token, setToken] = useState("");
  const [tokenStart, setTokenStart] = useState<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const [dragOver, setDragOver] = useState(false);

  // Screenshots: paste, drop or pick; each lands as ![name](url) on its own line at the cursor.
  const insertImage = useCallback(
    (snippet: string) => {
      const el = textareaRef.current;
      const { next, cursor } = withSnippet(el, valueRef.current, snippet);
      if (maxLength && next.length > maxLength) {
        toast.error("Not enough room left in this comment for another image");
        return;
      }
      valueRef.current = next;
      onChange(next);
      requestAnimationFrame(() => {
        el?.focus();
        el?.setSelectionRange(cursor, cursor);
      });
    },
    [maxLength, onChange]
  );
  const { uploading, handleFiles } = useImageUploads(insertImage);

  const activeMembers = useMemo(
    () => members.filter((m) => m.isActive !== false),
    [members]
  );

  const suggestions = useMemo(() => {
    const q = token.toLowerCase();
    return activeMembers
      .filter(
        (m) =>
          (m.username ?? "").toLowerCase().includes(q) ||
          m.displayName.toLowerCase().includes(q)
      )
      .slice(0, 7);
  }, [activeMembers, token]);

  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus();
  }, [autoFocus, focusKey]);

  useEffect(() => setHighlight(0), [token]);

  // Keep the keyboard-highlighted member visible while arrowing
  useEffect(() => {
    highlightRef.current?.scrollIntoView({ block: "nearest" });
  }, [highlight, open]);

  const updateToken = (text: string, cursor: number) => {
    const before = text.slice(0, cursor);
    const match = before.match(/(^|[\s(>"'])@([a-z0-9_]{0,20})$/i);
    if (match) {
      setToken(match[2]);
      setTokenStart(cursor - match[0].length + match[1].length);
      setOpen(true);
    } else {
      setOpen(false);
      setToken("");
      setTokenStart(null);
    }
  };

  const pick = (m: Member) => {
    if (tokenStart === null) return;
    const username = m.username ?? m.displayName.toLowerCase().replace(/\s+/g, "_");
    const before = value.slice(0, tokenStart);
    const after = value.slice(textareaRef.current?.selectionStart ?? value.length);
    const next = `${before}@${username} ${after}`;
    onChange(next);
    setOpen(false);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        const pos = before.length + username.length + 2;
        el.focus();
        el.setSelectionRange(pos, pos);
      }
    });
  };

  return (
    <div
      className={cn("relative", dragOver && "ring-2 ring-primary/40 rounded-xl")}
      onDragOver={(e) => {
        if (submitting || !Array.from(e.dataTransfer.items).some((i) => i.kind === "file")) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        const files = imageFiles(e.dataTransfer.files);
        setDragOver(false);
        if (files.length === 0 || submitting) return;
        e.preventDefault();
        handleFiles(files);
      }}
    >
      <textarea
        id={id}
        ref={textareaRef}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          updateToken(e.target.value, e.target.selectionStart ?? e.target.value.length);
          if (e.target.value) onTyping?.();
        }}
        onKeyDown={(e) => {
          if (open && suggestions.length > 0) {
            if (e.key === "ArrowDown") { e.preventDefault(); setHighlight((h) => (h + 1) % suggestions.length); return; }
            if (e.key === "ArrowUp") { e.preventDefault(); setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length); return; }
            // Enter/Tab always confirms the highlighted person while the
            // menu is open (even on a bare "@"); Escape dismisses instead.
            if (e.key === "Tab" || e.key === "Enter") {
              e.preventDefault();
              pick(suggestions[highlight] ?? suggestions[0]);
              return;
            }
            if (e.key === "Escape") { e.preventDefault(); setOpen(false); return; } // keep the panel open
          }
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey || (submitOnEnter && !e.shiftKey && !e.nativeEvent.isComposing))) {
            e.preventDefault();
            onSubmit();
          }
        }}
        onPaste={(e) => {
          const files = imageFiles(e.clipboardData?.items);
          if (files.length === 0) return; // normal text paste
          e.preventDefault();
          handleFiles(files);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        rows={rows}
        placeholder={placeholder ?? "Leave a comment… (type @ to mention)"}
        className="w-full px-3 py-2.5 pr-10 rounded-xl text-sm text-foreground bg-surface-base border border-surface-border outline-none resize-none placeholder:text-tertiary focus:border-primary/60 transition-colors"
        aria-label={ariaLabel ?? "Comment body"}
        aria-expanded={open}
        aria-autocomplete="list"
      />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={submitting || uploading > 0}
        className="absolute right-2 top-2 h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors disabled:opacity-60"
        aria-label={uploading > 0 ? "Uploading image" : "Attach image"}
        title="Attach image"
      >
        {uploading > 0 ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        multiple
        hidden
        onChange={(e) => {
          handleFiles(imageFiles(e.target.files));
          e.target.value = "";
        }}
      />

      {open && suggestions.length > 0 && (
        <div
          className="absolute left-0 right-0 bottom-full mb-1.5 bg-surface-elevated border border-surface-border rounded-xl shadow-xl overflow-hidden z-30 max-h-56 overflow-y-auto"
          role="listbox"
          aria-label="Mention someone"
        >
          <p className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground sticky top-0 bg-surface-elevated">
            {token ? `Matching “${token}”` : "Team members"}
          </p>
          {suggestions.map((m, i) => (
            <button
              key={m.id}
              ref={i === highlight ? highlightRef : undefined}
              onMouseDown={(e) => { e.preventDefault(); pick(m); }}
              onMouseEnter={() => setHighlight(i)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors border-l-2 ${
                i === highlight ? "bg-primary/15 border-primary" : "border-transparent"
              }`}
              role="option"
              aria-selected={i === highlight}
            >
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center text-white text-2xs font-semibold flex-shrink-0"
                style={{ background: m.avatarColor, color: avatarTextColor(m.avatarColor) }}
              >
                {initialsOf(m.displayName)}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground truncate">{m.displayName}</span>
                <span className="block text-2xs text-muted-foreground font-mono truncate">@{m.username ?? m.displayName}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {hint === null && uploading === 0 ? null : (
      <p className="text-2xs text-tertiary mt-1.5 px-0.5">
        {uploading > 0 ? (
          <span className="text-foreground">Uploading {uploading > 1 ? `${uploading} images` : "image"}…</span>
        ) : hint !== undefined ? (
          hint
        ) : (
          <>
            Type <span className="font-mono font-semibold text-primary">@</span> to tag a teammate, paste a screenshot to attach it.{" "}
            <span className="font-mono">Ctrl+Enter</span> sends.
          </>
        )}
      </p>
      )}
    </div>
  );
}

function withMentions(text: string) {
  return splitBodyByMentions(text).map((p, i) =>
    p.isMention ? (
      <span key={i} className="font-semibold text-primary bg-primary/10 px-1 py-px rounded">
        {p.text}
      </span>
    ) : (
      <span key={i}>{p.text}</span>
    )
  );
}

/** Render a comment body with @mentions highlighted and attached images as thumbnails. */
export function MentionBody({ body }: { body: string }) {
  return <RichText text={body} renderText={withMentions} className="text-sm text-foreground/90 leading-relaxed" />;
}
