"use client";

import { useState, useRef, useEffect, useMemo, useCallback, useImperativeHandle } from "react";
import type { User } from "@prisma/client";
import { AtSign, ImagePlus, Loader2, Megaphone } from "lucide-react";
import { toast } from "sonner";
import { splitBodyByMentions } from "@/lib/mentions";
import { avatarTextColor } from "@/components/shared/avatar-text";
import { ImageStrip, imageFiles, pastedImages, RichText, useAutoGrow, useImageUploads } from "@/components/shared/ImageAttachments";
import { joinImages, splitImages } from "@/lib/image-text";
import { cn } from "@/lib/utils";

type Member = Pick<User, "id" | "displayName" | "avatarColor"> & {
  username?: string;
  isActive?: boolean;
};

/** Something to @mention that isn't one person, e.g. @channel. */
type MentionGroup = { handle: string; label: string };
type Option = { key: string; handle: string; label: string; member?: Member };

/** What toolbar buttons can do to the text at the cursor. */
export interface MentionInputHandle {
  insert: (text: string) => void;
  /** Puts marks around the selection (or an empty pair with the cursor inside); takes them off if they're there. */
  wrap: (mark: string) => void;
  /** Starts each selected line with `prefix`, or removes it when every line has it. */
  prefixLines: (prefix: string) => void;
}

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
  ref?: React.Ref<MentionInputHandle>;
  /** Shown first in the @ list. */
  groups?: MentionGroup[];
  /** More buttons after "attach image" and "mention". */
  tools?: React.ReactNode;
  /** The end of the button row (e.g. Send). */
  actions?: React.ReactNode;
  /** Whether images are still uploading: sending now would leave them behind. */
  onUploadingChange?: (uploading: boolean) => void;
  onEscape?: () => void;
  /** Arrow up in an empty box (chat: edit your last message). */
  onArrowUpEmpty?: () => void;
}

/** The small buttons under the text (also used by the chat composer). */
export const TOOL_BUTTON =
  "h-7 w-7 shrink-0 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:shadow-focus";

function initialsOf(name: string) {
  return name.split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

/**
 * Textarea with @mention autocomplete (member list + search filter) and images. `value` holds the
 * images as markdown after the text; here they are pictures under the text (src/lib/image-text.ts).
 */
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
  ref,
  groups,
  tools,
  actions,
  onUploadingChange,
  onEscape,
  onArrowUpEmpty,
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

  const { text, images } = useMemo(() => splitImages(value), [value]);
  useAutoGrow(textareaRef, text, 260);
  const setText = (t: string) => {
    valueRef.current = joinImages(t, images);
    onChange(valueRef.current);
  };

  // Screenshots: paste, drop or pick; each is kept after the text and shown as a picture.
  const insertImage = useCallback(
    (snippet: string) => {
      const now = splitImages(valueRef.current);
      const next = joinImages(now.text, [...now.images, { raw: snippet }]);
      if (maxLength && next.length > maxLength) {
        toast.error("Not enough room left here for another image");
        return;
      }
      valueRef.current = next;
      onChange(next);
      requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
    },
    [maxLength, onChange]
  );
  const { pending, uploading, handleFiles } = useImageUploads(insertImage);
  const uploadingRef = useRef(onUploadingChange);
  uploadingRef.current = onUploadingChange;
  useEffect(() => uploadingRef.current?.(uploading > 0), [uploading]);

  const activeMembers = useMemo(
    () => members.filter((m) => m.isActive !== false),
    [members]
  );

  const suggestions = useMemo((): Option[] => {
    const q = token.toLowerCase();
    const wide = (groups ?? []).filter((g) => g.handle.startsWith(q)).map((g) => ({ key: `group:${g.handle}`, handle: g.handle, label: g.label }));
    const people = activeMembers
      .filter((m) => (m.username ?? "").toLowerCase().includes(q) || m.displayName.toLowerCase().includes(q))
      .slice(0, 7)
      .map((m) => ({ key: m.id, handle: m.username ?? m.displayName.toLowerCase().replace(/\s+/g, "_"), label: m.displayName, member: m }));
    // While searching, people come first: Enter after "@ch" should pick Charu before @channel.
    return q ? [...people, ...wide] : [...wide, ...people];
  }, [activeMembers, groups, token]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!autoFocus || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length); // editing starts at the end of the text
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

  /** Replace the text between two positions, and select from `selStart` to `selEnd` afterwards. */
  const replace = (start: number, end: number, insert: string, selStart: number, selEnd = selStart) => {
    const next = text.slice(0, start) + insert + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(selStart, selEnd);
      updateToken(next, selEnd);
    });
  };
  const selection = () => ({ start: textareaRef.current?.selectionStart ?? text.length, end: textareaRef.current?.selectionEnd ?? text.length });

  const pick = (o: Option) => {
    if (tokenStart === null) return;
    setOpen(false);
    replace(tokenStart, textareaRef.current?.selectionStart ?? text.length, `@${o.handle} `, tokenStart + o.handle.length + 2);
  };
  const insert = (t: string) => {
    const { start, end } = selection();
    replace(start, end, t, start + t.length);
  };
  const startMention = () => {
    const { start } = selection();
    insert(start > 0 && !/[\s(>"']/.test(text[start - 1]!) ? " @" : "@");
  };
  const wrap = (mark: string) => {
    let { start, end } = selection();
    while (start < end && /\s/.test(text[start]!)) start++;
    while (end > start && /\s/.test(text[end - 1]!)) end--;
    const inner = text.slice(start, end);
    const n = mark.length;
    if (start >= n && text.slice(start - n, start) === mark && text.slice(end, end + n) === mark) replace(start - n, end + n, inner, start - n, end - n);
    else replace(start, end, mark + inner + mark, start + n, end + n);
  };
  const prefixLines = (prefix: string) => {
    const { start, end } = selection();
    const from = text.lastIndexOf("\n", start - 1) + 1;
    const nl = text.indexOf("\n", end);
    const to = nl < 0 ? text.length : nl;
    const lines = text.slice(from, to).split("\n");
    const out = (lines.every((l) => l.startsWith(prefix)) ? lines.map((l) => l.slice(prefix.length)) : lines.map((l) => prefix + l)).join("\n");
    replace(from, to, out, from + out.length);
  };
  useImperativeHandle(ref, () => ({ insert, wrap, prefixLines }));
  const submit = () => {
    if (uploading > 0) return void toast("The image is still uploading. Try again in a moment.");
    onSubmit();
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
      <div className="rounded-xl bg-surface-base border border-surface-border focus-within:border-primary/60 transition-colors">
      <textarea
        id={id}
        ref={textareaRef}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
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
          if (e.key === "Escape" && onEscape) { e.preventDefault(); onEscape(); return; }
          if (e.key === "ArrowUp" && onArrowUpEmpty && !value && !e.shiftKey) { e.preventDefault(); onArrowUpEmpty(); return; }
          if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && tools) {
            const mark = { b: "*", i: "_", e: "`" }[e.key.toLowerCase()];
            if (mark) { e.preventDefault(); wrap(mark); return; }
          }
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey || (submitOnEnter && !e.shiftKey && !e.nativeEvent.isComposing))) {
            e.preventDefault();
            submit();
          }
        }}
        onPaste={(e) => {
          const files = submitting ? [] : pastedImages(e.clipboardData);
          if (files.length === 0) return; // normal text paste
          e.preventDefault();
          handleFiles(files);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        rows={rows}
        placeholder={placeholder ?? "Leave a comment… (type @ to mention)"}
        className="block w-full px-3 pt-2.5 pb-1 text-sm leading-6 text-foreground bg-transparent outline-none resize-none placeholder:text-tertiary"
        aria-label={ariaLabel ?? "Comment body"}
        aria-expanded={open}
        aria-autocomplete="list"
      />
      <ImageStrip
        images={images}
        pending={pending}
        disabled={submitting}
        onRemove={(i) => {
          valueRef.current = joinImages(text, images.filter((_, j) => j !== i));
          onChange(valueRef.current);
        }}
        className="px-3 py-2"
      />
      <div className="flex items-center gap-0.5 px-1.5 pb-1.5">
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={submitting || uploading > 0}
        className={TOOL_BUTTON}
        aria-label={uploading > 0 ? "Uploading image" : "Attach image"}
        title="Attach image"
      >
        {uploading > 0 ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} />}
      </button>
      {(members.length > 0 || !!groups?.length) && (
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={startMention} disabled={submitting} className={TOOL_BUTTON} aria-label="Mention someone" title="Mention someone (@)">
          <AtSign size={15} />
        </button>
      )}
      {tools}
      {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
      </div>
      </div>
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
            {token ? `Matching “${token}”` : "Mention someone"}
          </p>
          {suggestions.map((o, i) => (
            <button
              key={o.key}
              type="button"
              ref={i === highlight ? highlightRef : undefined}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }}
              onMouseEnter={() => setHighlight(i)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors border-l-2 ${
                i === highlight ? "bg-primary/15 border-primary" : "border-transparent"
              }`}
              role="option"
              aria-selected={i === highlight}
            >
              {o.member ? (
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-white text-2xs font-semibold flex-shrink-0"
                  style={{ background: o.member.avatarColor, color: avatarTextColor(o.member.avatarColor) }}
                >
                  {initialsOf(o.label)}
                </span>
              ) : (
                <span className="w-6 h-6 rounded-full bg-primary/15 text-primary flex items-center justify-center flex-shrink-0">
                  <Megaphone size={13} />
                </span>
              )}
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground truncate">{o.label}</span>
                <span className="block text-2xs text-muted-foreground font-mono truncate">@{o.handle}</span>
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
