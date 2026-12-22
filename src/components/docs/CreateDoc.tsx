"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ExternalLink, FilePlus2, FileText, LayoutTemplate, Link2, Paperclip, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, Field, Input, Menu, MenuItem, MenuSeparator, Select } from "@/components/ui";
import { ATTACHMENT_FORMATS, attachmentProblem } from "@/lib/attachments";
import { MAX_DOC_CONTENT, MAX_DOC_TITLE, ancestorsOf, normalizeDocUrl, providerOf, subtreeIds, childrenByParent } from "@/lib/docs/rules";
import type { DocRow } from "@/lib/docs/select";
import { DOC_TEMPLATES } from "@/lib/docs/templates";
import { addDocFile, addDocLink, createPage } from "@/server/actions/doc.actions";
import { cn } from "@/lib/utils";
import { isWordFile, nameWithoutExtension, uploadDocFile, wordToHtml } from "./upload";

export type CreateKind = "blank" | "template" | "word" | "google" | "microsoft" | "file" | "link";
export type CreateRequest = { kind: CreateKind; parentId: string | null };

/** The Create button and its menu. */
export function CreateMenu({ onCreate, compact }: { onCreate: (kind: CreateKind) => void; compact?: boolean }) {
  return (
    <Menu
      label="Create"
      align="end"
      trigger={(p) => (
        <Button {...p} variant="primary" size={compact ? "sm" : "md"}>
          <Plus size={16} /> Create <ChevronDown size={14} />
        </Button>
      )}
    >
      <MenuItem icon={<FilePlus2 size={16} />} onSelect={() => onCreate("blank")}>Blank page</MenuItem>
      <MenuItem icon={<LayoutTemplate size={16} />} onSelect={() => onCreate("template")}>Page from a template</MenuItem>
      <MenuSeparator />
      <MenuItem icon={<FileText size={16} className="text-blue-600 dark:text-blue-400" />} onSelect={() => onCreate("google")}>Google Doc, Sheet or Slides</MenuItem>
      <MenuItem icon={<FileText size={16} className="text-blue-600 dark:text-blue-400" />} onSelect={() => onCreate("microsoft")}>Word, Excel or PowerPoint online</MenuItem>
      <MenuSeparator />
      <MenuItem icon={<Upload size={16} />} onSelect={() => onCreate("word")}>Import a Word file</MenuItem>
      <MenuItem icon={<Paperclip size={16} />} onSelect={() => onCreate("file")}>Upload a file</MenuItem>
      <MenuItem icon={<Link2 size={16} />} onSelect={() => onCreate("link")}>Any other link</MenuItem>
    </Menu>
  );
}

/** Where a document sits: "Top level" or under a page. `movingId` leaves out itself and what's under it. */
export function ParentSelect({ docs, value, onChange, movingId, id }: { docs: DocRow[]; value: string | null; onChange: (id: string | null) => void; movingId?: string; id?: string }) {
  const banned = movingId ? subtreeIds(docs, movingId) : new Set<string>();
  const tree = childrenByParent(docs);
  const options: DocRow[] = [];
  const walk = (parent: string | null) => {
    for (const d of tree.get(parent) ?? []) {
      if (banned.has(d.id)) continue;
      options.push(d);
      walk(d.id);
    }
  };
  walk(null);
  return (
    <Select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} aria-label="Location">
      <option value="">Top level</option>
      {options.map((d) => (
        <option key={d.id} value={d.id}>
          {"\u00a0\u00a0\u00a0".repeat(ancestorsOf(docs, d.id).length) + d.title}
        </option>
      ))}
    </Select>
  );
}

const NEW_IN = {
  google: [["Google Doc", "https://docs.new"], ["Google Sheet", "https://sheets.new"], ["Google Slides", "https://slides.new"]],
  microsoft: [["Word", "https://word.new"], ["Excel", "https://excel.new"], ["PowerPoint", "https://powerpoint.new"]],
} as const;

const TITLES: Record<CreateKind, [string, string]> = {
  blank: ["New page", ""],
  template: ["Start from a template", "You can change everything afterwards."],
  google: ["Add a Google document", "It stays in Google Docs; IFlow keeps it with your other documents."],
  microsoft: ["Add a Microsoft 365 document", "It stays in Word, Excel or PowerPoint; IFlow keeps it with your other documents."],
  word: ["Import a Word file", "Turns a .docx into a page your team can edit here together."],
  file: ["Upload a file", "Word, Excel, PowerPoint, PDF, images and more, up to 10 MB."],
  link: ["Add a link", "Figma, Notion or any other web page."],
};

export function CreateDialog({ request, projectId, docs, onClose }: { request: CreateRequest; projectId: string; docs: DocRow[]; onClose: () => void }) {
  const router = useRouter();
  const { kind } = request;
  const [parentId, setParentId] = useState(request.parentId);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [templateId, setTemplateId] = useState(DOC_TEMPLATES[0]!.id);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const isLink = kind === "google" || kind === "microsoft" || kind === "link";
  const isFile = kind === "word" || kind === "file";
  const [heading, description] = TITLES[kind];
  const cleanUrl = isLink ? normalizeDocUrl(url) : null;

  const pick = (f: File | null | undefined) => {
    if (!f) return;
    const problem = kind === "word" && !isWordFile(f) ? `${f.name} isn't a .docx file. ${/\.doc$/i.test(f.name) ? "Open it in Word and save it as .docx first." : ""}` : attachmentProblem(f);
    setError(problem);
    if (problem) return;
    setFile(f);
    if (!title.trim()) setTitle(nameWithoutExtension(f));
  };

  const submit = async () => {
    if (busy) return;
    setError(null);
    const name = title.trim();
    if (isLink && !cleanUrl) return setError("Paste the document's web address, starting with https://");
    if (isLink && !name) return setError("Give it a title, so people can find it");
    if (isFile && !file) return setError("Choose a file first");
    setBusy(true);
    try {
      const place = { projectId, parentId };
      let res;
      if (isLink) res = await addDocLink({ ...place, title: name, url });
      else if (kind === "file") res = await addDocFile({ ...place, title: name || nameWithoutExtension(file!), ...(await uploadDocFile(file!)) });
      else if (kind === "word") {
        const { html, lostImages } = await wordToHtml(file!).catch(() => {
          throw new Error("That file couldn't be read. Check that it opens in Word, then try again.");
        });
        if (html.length > MAX_DOC_CONTENT) throw new Error("That document is too long for one page. Split it, or upload it as a file.");
        res = await createPage({ ...place, title: name || nameWithoutExtension(file!), html });
        if (res.success && lostImages) toast.warning(`${lostImages} ${lostImages === 1 ? "picture" : "pictures"} couldn't be imported. Add them again from the file.`);
      } else res = await createPage({ ...place, title: name || undefined, templateId: kind === "template" ? templateId : undefined });
      if (!res.success) throw new Error(res.error);
      router.push(`/docs/${res.data.id}`);
      router.refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={heading}
      description={description || undefined}
      onClose={onClose}
      size={kind === "template" ? "lg" : "md"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={() => void submit()}>
            {isLink ? "Add" : kind === "word" ? "Import" : kind === "file" ? "Upload" : "Create"}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {kind === "template" && (
          <div role="radiogroup" aria-label="Template" className="grid gap-2 sm:grid-cols-2">
            {DOC_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={templateId === t.id}
                onClick={() => setTemplateId(t.id)}
                className={cn("flex items-start gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:shadow-focus", templateId === t.id ? "border-primary bg-primary/8" : "border-surface-border hover:bg-surface-hover")}
              >
                <span className="text-xl leading-none mt-0.5" aria-hidden>{t.icon}</span>
                <span>
                  <span className="block text-sm font-medium text-foreground">{t.name}</span>
                  <span className="block text-xs text-muted-foreground mt-0.5">{t.description}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {(kind === "google" || kind === "microsoft") && (
          <div>
            <p className="text-sm text-foreground mb-2">Starting a new one? Create it, then paste its address below.</p>
            <div className="flex flex-wrap gap-2">
              {NEW_IN[kind].map(([label, href]) => (
                <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-surface-border text-sm text-foreground hover:bg-surface-hover focus-visible:outline-none focus-visible:shadow-focus">
                  New {label} <ExternalLink size={13} className="text-muted-foreground" />
                </a>
              ))}
            </div>
          </div>
        )}
        {isLink && (
          <Field label="Web address" htmlFor="doc-url" hint={cleanUrl ? `This is a ${providerOf(cleanUrl).id === "other" ? "link" : providerOf(cleanUrl).label} on ${new URL(cleanUrl).hostname}` : "People also need access to it there; sharing it here doesn't change that."}>
            <Input id="doc-url" autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder={kind === "google" ? "https://docs.google.com/document/d/…" : kind === "microsoft" ? "https://yourcompany.sharepoint.com/…" : "https://…"} inputMode="url" maxLength={2000} />
          </Field>
        )}
        {isFile && (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pick(e.dataTransfer.files[0]);
            }}
            className="rounded-lg border border-dashed border-surface-border p-5 text-center"
          >
            <input
              ref={fileInput}
              type="file"
              hidden
              aria-label="File"
              accept={kind === "word" ? ".docx" : ATTACHMENT_FORMATS.split(",").map((f) => `.${f}`).join(",")}
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <p className="text-sm text-foreground break-all">{file ? file.name : "Drop a file here"}</p>
            <Button size="sm" className="mt-2" onClick={() => fileInput.current?.click()}>
              {file ? "Choose another" : "Choose a file"}
            </Button>
          </div>
        )}
        <Field label="Title" htmlFor="doc-title">
          <Input
            id="doc-title"
            autoFocus={kind === "blank"}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={MAX_DOC_TITLE}
            placeholder={kind === "template" ? DOC_TEMPLATES.find((t) => t.id === templateId)?.title : kind === "blank" ? "Untitled" : ""}
          />
        </Field>
        {docs.length > 0 && (
          <Field label="Location" htmlFor="doc-parent">
            <ParentSelect id="doc-parent" docs={docs} value={parentId} onChange={setParentId} />
          </Field>
        )}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
