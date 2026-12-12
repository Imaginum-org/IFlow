"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImageUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, Input } from "@/components/ui";
import { CompanyMark } from "@/components/shared/CompanyMark";
import { BRAND_SWATCHES, companyNameProblem, logoProblem, MAX_LOGO_BYTES, normalizeBrandColor, type Branding } from "@/lib/branding";
import { updateWorkspaceBranding } from "@/server/actions/branding.actions";
import { cn } from "@/lib/utils";

/**
 * Admins set how their workspace looks: the company name, its logo and a colour. The
 * preview shows the sidebar's top-left corner exactly as everyone will see it.
 */
export function WorkspaceBrandingCard({ initial }: { initial: Branding }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState(initial.brandColor ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(initial.logoUrl);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    const bytes = new Uint8Array(await f.slice(0, Math.min(f.size, MAX_LOGO_BYTES + 1)).arrayBuffer());
    const problem = f.size > MAX_LOGO_BYTES ? "Logos must be 512 KB or smaller" : logoProblem(bytes);
    if (problem) return setError(problem);
    setFile(f);
    setRemoveLogo(false);
  };

  const brandColor = color ? normalizeBrandColor(color) : null;
  const dirty = name.trim() !== saved.name || (brandColor ?? null) !== (saved.brandColor ?? null) || !!file || (removeLogo && !!saved.logoUrl);

  const save = async () => {
    const nameProblem = companyNameProblem(name);
    if (nameProblem) return setError(nameProblem);
    if (color && !brandColor) return setError("Pick a colour like #2563EB");
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.set("name", name.trim());
    form.set("brandColor", brandColor ?? "");
    if (file) form.set("logo", file);
    if (removeLogo) form.set("removeLogo", "1");
    const res = await updateWorkspaceBranding(form).catch(() => ({ success: false as const, error: "Couldn't reach IFlow. Check your connection." }));
    setBusy(false);
    if (!res.success) return setError(res.error);
    setSaved(res.data);
    setFile(null);
    setRemoveLogo(false);
    setPreview(res.data.logoUrl);
    toast.success("Workspace updated", { description: "Everyone sees the new name and logo the next time a page loads." });
    router.refresh();
  };

  const shown: Branding = { name: name.trim() || saved.name, logoUrl: removeLogo ? null : preview, brandColor };

  return (
    <Card className="p-5">
      <div className="flex flex-col lg:flex-row gap-6">
        <div className="flex-1 min-w-0 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-foreground">Workspace</h2>
            <p className="text-sm text-muted-foreground mt-0.5">Your company&apos;s name and logo appear at the top of IFlow for everyone in it, and in the invites you send.</p>
          </div>

          <div>
            <label htmlFor="ws-name" className="block text-sm font-medium text-foreground mb-1.5">
              Company name
            </label>
            <Input id="ws-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="max-w-sm" />
          </div>

          <div>
            <p className="text-sm font-medium text-foreground mb-1.5">Logo</p>
            <div
              className="flex flex-wrap items-center gap-3"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void pick(e.dataTransfer.files?.[0]);
              }}
            >
              <CompanyMark branding={shown} size={48} />
              <Button onClick={() => inputRef.current?.click()}>
                <ImageUp size={15} /> {shown.logoUrl ? "Replace logo" : "Upload logo"}
              </Button>
              {shown.logoUrl && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setFile(null);
                    setPreview(null);
                    setRemoveLogo(true);
                  }}
                >
                  <Trash2 size={14} /> Remove
                </Button>
              )}
              <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                aria-label="Logo file"
                onChange={(e) => {
                  void pick(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
            <p className="text-xs text-muted-foreground mt-1.5">PNG, JPEG or WebP, up to 512 KB. A square image with some space around the mark looks best.</p>
          </div>

          <div>
            <p className="text-sm font-medium text-foreground mb-1.5">Colour</p>
            <p className="text-xs text-muted-foreground mb-2">Used behind your initials when there&apos;s no logo.</p>
            <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Company colour">
              {BRAND_SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={brandColor === c}
                  aria-label={c}
                  onClick={() => setColor(c)}
                  className={cn("h-7 w-7 rounded-md ring-offset-2 ring-offset-surface-elevated transition-shadow", brandColor === c ? "ring-2 ring-foreground" : "hover:ring-2 hover:ring-surface-border")}
                  style={{ background: c }}
                />
              ))}
              <Input value={color} onChange={(e) => setColor(e.target.value)} placeholder="#2563EB" className="!w-28 font-mono text-sm ml-1" aria-label="Custom colour" maxLength={7} />
              {color && (
                <button type="button" onClick={() => setColor("")} className="text-xs text-muted-foreground hover:text-foreground ml-1">
                  Use IFlow&apos;s
                </button>
              )}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
          <Button variant="primary" onClick={save} disabled={!dirty || busy}>
            {busy ? "Saving…" : "Save workspace"}
          </Button>
        </div>

        {/* What everyone will see */}
        <div className="lg:w-72 shrink-0">
          <p className="text-xs font-medium text-tertiary mb-2">Preview</p>
          <div className="rounded-xl border border-surface-border bg-surface-base p-3">
            <div className="flex items-center gap-2.5">
              <CompanyMark branding={shown} size={30} />
              <span className="min-w-0 leading-tight">
                <span className="block text-[15px] font-semibold text-foreground truncate">{shown.name}</span>
                <span className="block text-2xs text-muted-foreground">
                  on <span className="font-medium text-foreground/80">IFlow</span>
                </span>
              </span>
            </div>
            <div className="mt-3 space-y-1.5" aria-hidden>
              {[72, 56, 64].map((w) => (
                <div key={w} className="h-2 rounded bg-surface-border/70" style={{ width: `${w}%` }} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
