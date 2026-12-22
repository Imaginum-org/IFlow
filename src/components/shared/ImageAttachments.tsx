"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, ExternalLink, ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { getImageUploadSignature } from "@/server/actions/upload.actions";
import { fromSegments, insertIntoSegments, parseImageText, toSegments, type TextImage, type TextPart } from "@/lib/image-text";
import { cn } from "@/lib/utils";

/* ──────────────────────────────────────────────────────────────────────────
 * Images live inside ordinary text as markdown: ![name](https://res.cloudinary.com/…)
 * so any text field can carry screenshots without schema changes (src/lib/image-text.ts).
 * The text boxes show them as pictures, never as that markdown.
 * Only Cloudinary-hosted images are rendered as pictures; anything else stays text.
 * ────────────────────────────────────────────────────────────────────────── */

const MAX_BYTES = 10 * 1024 * 1024;

/** Cloudinary delivery URL with a transformation inserted (thumbnails / auto format). */
function withTransform(url: string, t: string) {
  return url.replace("/image/upload/", `/image/upload/${t}/`);
}
const thumbUrl = (u: string) => withTransform(u, "c_limit,w_720,h_540,q_auto,f_auto");
const fullUrl = (u: string) => withTransform(u, "q_auto,f_auto");

/** Upload one image file straight to Cloudinary; returns its secure URL. */
export async function uploadImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Only images can be attached");
  if (file.size > MAX_BYTES) throw new Error("Images must be under 10 MB");
  const sig = await getImageUploadSignature();
  if (!sig.success) throw new Error(sig.error);
  const { cloudName, apiKey, timestamp, signature, folder, allowedFormats } = sig.data;
  const body = new FormData();
  body.append("file", file);
  body.append("api_key", apiKey);
  body.append("timestamp", String(timestamp));
  body.append("signature", signature);
  body.append("folder", folder);
  body.append("allowed_formats", allowedFormats);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: "POST", body });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.secure_url) throw new Error(json?.error?.message ?? "Upload failed — please try again");
  return json.secure_url as string;
}

/** The image files in a paste, a drop or a file picker. */
export function imageFiles(list: FileList | DataTransferItemList | null | undefined): File[] {
  if (!list) return [];
  const out: File[] = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i] as DataTransferItem | File;
    const f = "getAsFile" in it ? (it.kind === "file" ? it.getAsFile() : null) : it;
    if (f && f.type.startsWith("image/")) out.push(f);
  }
  return out;
}

/**
 * The images in a paste. Copying from Word, Excel or a web page puts a picture of the text next to
 * the text itself: that is a text paste, so it has none.
 */
export function pastedImages(data: DataTransfer | null): File[] {
  return data?.getData("text/plain").trim() ? [] : imageFiles(data?.items);
}

/** An image still uploading, shown from the person's own copy of the file. */
export type PendingImage = { id: number; preview: string };
let pendingId = 0;

/**
 * Uploads image files one by one and hands each finished snippet (`![name](url)`) to `insert`.
 * `pending` holds the files still on their way. Used by ImageTextarea and the comment box.
 */
export function useImageUploads(insert: (snippet: string) => void) {
  const [pending, setPending] = useState<PendingImage[]>([]);
  const insertRef = useRef(insert);
  insertRef.current = insert;
  const handleFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    const batch = files.map((file) => ({ file, id: ++pendingId, preview: URL.createObjectURL(file) }));
    setPending((p) => [...p, ...batch.map(({ id, preview }) => ({ id, preview }))]);
    for (const { file, id, preview } of batch) {
      try {
        const url = await uploadImage(file);
        const name = (file.name && file.name !== "image.png" ? file.name.replace(/\.[a-z0-9]+$/i, "") : "screenshot").replace(/[[\]\n]/g, "").slice(0, 60);
        insertRef.current(`![${name}](${url})`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Upload failed");
      } finally {
        setPending((p) => p.filter((x) => x.id !== id));
        URL.revokeObjectURL(preview);
      }
    }
  }, []);
  return { pending, uploading: pending.length, handleFiles };
}

/** Makes a textarea as tall as its text, up to `max` pixels. */
export function useAutoGrow(ref: React.RefObject<HTMLTextAreaElement | null>, value: string, max: number) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
  }, [ref, value, max]);
}

/** The images in a text box: click one to see it full size, × to take it out, and those still uploading. */
export function ImageStrip({
  images,
  pending = [],
  onRemove,
  disabled,
  className,
}: {
  images: Pick<TextImage, "url" | "alt">[];
  pending?: PendingImage[];
  onRemove: (index: number) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState<number | null>(null);
  if (images.length === 0 && pending.length === 0) return null;
  const frame = "relative h-20 min-w-16 max-w-44 overflow-hidden rounded-lg border border-surface-border bg-surface-base";
  return (
    <div className={cn("flex flex-wrap gap-2.5", className)}>
      {images.map((img, i) => (
        <div key={`${img.url}-${i}`} className="relative">
          <button type="button" onClick={() => setOpen(i)} className={cn(frame, "block hover:border-foreground/25 transition-colors focus-visible:outline-none focus-visible:shadow-focus")} title="Click to view full size">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(img.url)} alt={img.alt} className="block h-full w-auto min-w-16 max-w-44 object-cover" />
          </button>
          {!disabled && (
            <button
              type="button"
              onClick={() => onRemove(i)}
              className="absolute -right-1.5 -top-1.5 h-5 w-5 rounded-full border border-surface-border bg-surface-elevated text-muted-foreground hover:text-foreground shadow-pop inline-flex items-center justify-center focus-visible:outline-none focus-visible:shadow-focus"
              aria-label={`Remove image ${img.alt}`}
              title="Remove"
            >
              <X size={12} />
            </button>
          )}
        </div>
      ))}
      {pending.map((p) => (
        <div key={p.id} className={frame} role="status" aria-label="Uploading image">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.preview} alt="" className="block h-full w-auto min-w-16 max-w-44 object-cover opacity-45" />
          <span className="absolute inset-0 flex items-center justify-center text-foreground">
            <Loader2 size={18} className="animate-spin" />
          </span>
        </div>
      ))}
      {open !== null && images[open] && <Lightbox images={[...images]} index={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

// ── Text box that accepts pasted / dropped / picked images ──────────────────

function SegmentTextarea({ value, max, innerRef, className, ...props }: { value: string; max: number; innerRef: (el: HTMLTextAreaElement | null) => void } & React.ComponentProps<"textarea">) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useAutoGrow(ref, value, max);
  return (
    <textarea
      {...props}
      ref={(el) => {
        ref.current = el;
        innerRef(el);
      }}
      value={value}
      rows={1}
      className={cn("block w-full bg-transparent outline-none resize-none text-sm leading-relaxed text-foreground placeholder:text-tertiary disabled:cursor-not-allowed", className)}
    />
  );
}

/** A text field that holds screenshots: each shows as a picture where it was pasted, with room to write before and after. */
export function ImageTextarea({
  value,
  onValueChange,
  className,
  placeholder,
  maxLength,
  disabled,
  autoFocus,
  minHeight = 80,
  bare,
  onKeyDown,
  id,
  "aria-label": ariaLabel,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
}: {
  value: string;
  onValueChange: (v: string) => void;
  className?: string;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  minHeight?: number;
  /** Render without the control border (when the parent draws its own frame). */
  bare?: boolean;
  onKeyDown?: React.KeyboardEventHandler<HTMLTextAreaElement>;
  id?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const boxes = useRef<(HTMLTextAreaElement | null)[]>([]);
  /** The text the cursor was last in: new images go there. */
  const active = useRef(-1);
  const valueRef = useRef(value);
  valueRef.current = value;
  const [dragOver, setDragOver] = useState(false);
  const { texts, groups } = toSegments(value);

  const insertAtCursor = useCallback(
    (snippet: string) => {
      const count = toSegments(valueRef.current).texts.length;
      const index = active.current < 0 || active.current >= count ? count - 1 : active.current;
      const el = boxes.current[index];
      const at = active.current < 0 || !el ? Number.MAX_SAFE_INTEGER : el.selectionStart;
      const { next, focus } = insertIntoSegments(valueRef.current, index, at, active.current < 0 || !el ? at : el.selectionEnd, snippet);
      if (maxLength && next.length > maxLength) {
        toast.error("Not enough room left in this field for another image");
        return;
      }
      valueRef.current = next;
      active.current = focus;
      onValueChange(next);
      requestAnimationFrame(() => {
        const box = boxes.current[focus];
        box?.focus({ preventScroll: true });
        box?.setSelectionRange(0, 0);
      });
    },
    [maxLength, onValueChange]
  );
  const { pending, uploading, handleFiles } = useImageUploads(insertAtCursor);

  const setText = (i: number, text: string) => onValueChange(fromSegments({ groups, texts: texts.map((t, j) => (j === i ? text : t)) }));
  const removeImage = (g: number, i: number) => {
    const kept = groups.map((group, j) => (j === g ? group.filter((_, k) => k !== i) : group));
    if (kept[g]!.length > 0) return onValueChange(fromSegments({ texts, groups: kept }));
    // The last picture of a group: the text before and after it becomes one again.
    const joined = [texts[g], texts[g + 1]].filter(Boolean).join("\n");
    active.current = -1;
    onValueChange(fromSegments({ texts: [...texts.slice(0, g), joined, ...texts.slice(g + 2)], groups: kept.filter((_, j) => j !== g) }));
  };

  return (
    <div
      className={cn("relative", dragOver && "ring-2 ring-primary/40 rounded-lg")}
      onDragOver={(e) => {
        if (disabled || !Array.from(e.dataTransfer.items).some((i) => i.kind === "file")) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        const files = imageFiles(e.dataTransfer.files);
        setDragOver(false);
        if (files.length === 0 || disabled) return;
        e.preventDefault();
        handleFiles(files);
      }}
    >
      <div
        className={cn(
          "cursor-text",
          !bare &&
            "bg-surface-elevated border border-surface-border rounded-lg px-2.5 py-[6px] transition-[border-color,box-shadow] hover:border-foreground/20 focus-within:border-primary focus-within:shadow-ring",
          !bare && invalid && "border-red-500/70",
          disabled && "opacity-60 cursor-not-allowed",
        )}
        style={{ minHeight }}
        onMouseDown={(e) => {
          // Pressing the empty space under the text puts the cursor at its end.
          if (e.target !== e.currentTarget || disabled) return;
          e.preventDefault();
          const box = boxes.current[texts.length - 1];
          box?.focus();
          box?.setSelectionRange(box.value.length, box.value.length);
        }}
      >
        {texts.map((text, i) => (
          <Fragment key={i}>
            {i > 0 && <ImageStrip images={groups[i - 1]!} onRemove={(k) => removeImage(i - 1, k)} disabled={disabled} className="py-2" />}
            <SegmentTextarea
              innerRef={(el) => {
                boxes.current[i] = el;
              }}
              id={i === 0 ? id : undefined}
              value={text}
              max={480}
              onFocus={() => {
                active.current = i;
              }}
              onChange={(e) => setText(i, e.target.value)}
              onPaste={(e) => {
                const files = pastedImages(e.clipboardData);
                if (files.length === 0) return; // normal text paste
                e.preventDefault();
                handleFiles(files);
              }}
              onKeyDown={onKeyDown}
              placeholder={value ? undefined : placeholder}
              maxLength={maxLength ? Math.max(0, maxLength - (value.length - text.length)) : undefined}
              disabled={disabled}
              autoFocus={autoFocus && i === 0}
              aria-label={i === 0 ? ariaLabel : `${ariaLabel ?? "Text"}, after image ${i}`}
              aria-describedby={i === 0 ? describedBy : undefined}
              aria-invalid={i === 0 ? invalid : undefined}
              className={className}
            />
          </Fragment>
        ))}
        <ImageStrip images={[]} pending={pending} onRemove={() => {}} className="py-2" />
      </div>
      <div className={cn("flex items-center justify-between gap-2 text-xs text-muted-foreground", bare ? "mt-1" : "mt-1.5")}>
        <span className="truncate">{uploading > 0 ? null : "Paste or drop a screenshot to attach it"}</span>
        {uploading > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <Loader2 size={12} className="animate-spin" /> Uploading {uploading > 1 ? `${uploading} images` : "image"}…
          </span>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1 hover:text-foreground transition-colors disabled:opacity-50 shrink-0"
          >
            <ImagePlus size={13} /> Attach image
          </button>
        )}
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
      </div>
    </div>
  );
}

// ── Display: text with image thumbnails ─────────────────────────────────────

/** Plain text (whitespace preserved) with attached images shown as clickable thumbnails. */
export function RichText({
  text,
  className,
  renderText,
}: {
  text: string | null | undefined;
  className?: string;
  /** How to show the text between images (e.g. with @mentions highlighted). Default: as is. */
  renderText?: (text: string) => React.ReactNode;
}) {
  const [open, setOpen] = useState<number | null>(null);
  if (!text) return null;
  const parts = parseImageText(text);
  const images = parts.filter((p): p is Extract<TextPart, { kind: "image" }> => p.kind === "image");
  if (images.length === 0) return <div className={cn("whitespace-pre-wrap break-words", className)}>{renderText ? renderText(text) : text}</div>;

  // Group consecutive images (ignoring whitespace-only text between them) into one strip.
  const blocks: (TextPart | Extract<TextPart, { kind: "image" }>[])[] = [];
  for (const p of parts) {
    if (p.kind === "text" && !p.text.trim() && Array.isArray(blocks[blocks.length - 1])) continue;
    if (p.kind === "image") {
      const prev = blocks[blocks.length - 1];
      if (Array.isArray(prev)) prev.push(p);
      else blocks.push([p]);
    } else blocks.push({ ...p, text: p.text.replace(/^\n+|\n+$/g, "") });
  }

  let imgIndex = 0;
  return (
    <div className={cn("space-y-2.5 break-words", className)}>
      {blocks.map((b, bi) =>
        Array.isArray(b) ? (
          <div key={bi} className="flex flex-wrap gap-2">
            {b.map((img) => {
              const idx = imgIndex++;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setOpen(idx)}
                  className="group relative overflow-hidden rounded-lg border border-surface-border bg-surface-base hover:border-foreground/25 transition-colors focus-visible:outline-none focus-visible:shadow-focus"
                  title={`${img.alt} — click to view full size`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(img.url)} alt={img.alt} loading="lazy" className="block max-h-56 max-w-full sm:max-w-[360px] object-contain" />
                </button>
              );
            })}
          </div>
        ) : (
          b.kind === "text" && b.text && (
            <Fragment key={bi}>
              <div className="whitespace-pre-wrap">{renderText ? renderText(b.text) : b.text}</div>
            </Fragment>
          )
        )
      )}
      {open !== null && <Lightbox images={images} index={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

// ── Full-screen viewer ──────────────────────────────────────────────────────

export function Lightbox({ images, index, onClose }: { images: { url: string; alt: string }[]; index: number; onClose: () => void }) {
  const [i, setI] = useState(index);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const count = images.length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault(); // don't also close a sheet/dialog behind us
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === "ArrowRight") setI((x) => (x + 1) % count);
      else if (e.key === "ArrowLeft") setI((x) => (x - 1 + count) % count);
    };
    // capture phase so we run before dialog/sheet Escape handlers
    window.addEventListener("keydown", onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prev;
    };
  }, [count]);

  const img = images[i];
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-lightbox bg-black/90 flex flex-col animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="h-14 shrink-0 px-4 flex items-center justify-between text-white/85 text-sm pt-[env(safe-area-inset-top)] box-content">
        <span className="truncate">
          {img.alt}
          {count > 1 && <span className="text-white/50"> · {i + 1} of {count}</span>}
        </span>
        <div className="flex items-center gap-1">
          <a href={img.url} target="_blank" rel="noopener noreferrer" className="h-9 px-3 rounded-lg inline-flex items-center gap-1.5 hover:bg-white/10" title="Open original">
            <ExternalLink size={15} /> <span className="hidden sm:inline">Original</span>
          </a>
          <button type="button" onClick={onClose} className="h-9 w-9 rounded-lg inline-flex items-center justify-center hover:bg-white/10" aria-label="Close (Esc)">
            <X size={18} />
          </button>
        </div>
      </div>
      <div className="relative flex-1 min-h-0 flex items-center justify-center px-2 sm:px-14 pb-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={fullUrl(img.url)} alt={img.alt} className="max-h-full max-w-full object-contain rounded-md shadow-2xl select-none" draggable={false} />
        {count > 1 && (
          <>
            <button type="button" onClick={() => setI((x) => (x - 1 + count) % count)} className="absolute left-2 sm:left-4 h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center" aria-label="Previous image">
              <ChevronLeft size={20} />
            </button>
            <button type="button" onClick={() => setI((x) => (x + 1) % count)} className="absolute right-2 sm:right-4 h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center" aria-label="Next image">
              <ChevronRight size={20} />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
