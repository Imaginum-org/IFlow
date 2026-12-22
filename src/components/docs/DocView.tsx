"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { ArrowLeft, ChevronRight, Copy, Download, ExternalLink, FileInput, FileText, History, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button, IconButton, Menu, MenuItem, MenuSeparator } from "@/components/ui";
import { EditorSkeleton } from "@/components/shared/Skeletons";
import { extensionOf, formatBytes, IMAGE_FORMATS } from "@/lib/attachments";
import { ancestorsOf, embedUrlOf, MAX_DOC_TITLE, providerOf, startsWithTitle } from "@/lib/docs/rules";
import type { DocRow } from "@/lib/docs/select";
import { createPage, updateDoc } from "@/server/actions/doc.actions";
import { DocMenu, useDocs } from "./DocActions";
import type { DocEditorHandle } from "./DocEditor";
import { DocIcon, docTypeLabel } from "./DocIcon";
import { downloadForWord, printPage, standaloneHtml } from "./export";
import { wordToHtml } from "./upload";

const DocEditor = dynamic(() => import("./DocEditor"), { ssr: false, loading: () => <EditorSkeleton /> });
const HistoryDialog = dynamic(() => import("./HistoryDialog"), { ssr: false });

type Props = {
  doc: DocRow;
  projectId: string;
  content: string;
  currentUser: { id: string; name: string; color: string };
  realtimeUrl: string | null;
};

export function DocView({ doc, projectId, content, currentUser, realtimeUrl }: Props) {
  const { docs } = useDocs();
  const router = useRouter();
  const editor = useRef<DocEditorHandle | null>(null);
  const [history, setHistory] = useState(false);
  const above = ancestorsOf(docs, doc.id);
  // Older pages have their title as the first heading of the text.
  const [titleInText] = useState(() => doc.kind === "PAGE" && startsWithTitle(content, doc.title));

  const page = () => standaloneHtml(doc.title, editor.current?.html() ?? "", { titleInBody: titleInText });
  const copy = async () => {
    const res = await createPage({ projectId, parentId: doc.parentId, title: `${doc.title.slice(0, MAX_DOC_TITLE - 7)} (copy)`, html: editor.current?.html() ?? "" }).catch(() => null);
    if (!res?.success) return void toast.error(res?.error ?? "Couldn't make a copy");
    router.push(`/docs/${res.data.id}`);
    router.refresh();
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
      <div className="h-14 shrink-0 border-b border-surface-border bg-surface-elevated flex items-center gap-2 px-3 sm:px-5">
        <Link href="/docs" aria-label="All docs" className="lg:hidden p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover">
          <ArrowLeft size={18} />
        </Link>
        <nav aria-label="Location" className="flex-1 min-w-0 flex items-center gap-1 text-sm">
          {above.map((a) => (
            <span key={a.id} className="hidden md:flex items-center gap-1 min-w-0 shrink">
              <Link href={`/docs/${a.id}`} prefetch={false} className="truncate max-w-40 text-muted-foreground hover:text-foreground">{a.title}</Link>
              <ChevronRight size={13} className="shrink-0 text-tertiary" />
            </span>
          ))}
          <DocIcon doc={doc} size={16} className="mr-1" />
          <span className="truncate font-medium text-foreground">{doc.title}</span>
        </nav>
        {doc.kind === "PAGE" && (
          <>
            <IconButton label="Version history" onClick={() => setHistory(true)}><History size={16} /></IconButton>
            <Menu
              label="Download or print"
              align="end"
              trigger={(p) => (
                <IconButton {...p} label="Download or print"><Download size={16} /></IconButton>
              )}
            >
              <MenuItem icon={<FileText size={15} />} onSelect={() => downloadForWord(doc.title, page())}>Download for Word or Google Docs</MenuItem>
              <MenuItem icon={<Printer size={15} />} onSelect={() => printPage(page())}>Print or save as PDF</MenuItem>
            </Menu>
          </>
        )}
        <DocMenu
          doc={doc}
          extra={
            doc.kind === "PAGE" ? (
              <>
                <MenuItem icon={<Copy size={15} />} onSelect={() => void copy()}>Make a copy</MenuItem>
                <MenuSeparator />
              </>
            ) : undefined
          }
        />
      </div>
      <div className="flex-1 min-h-0">
        {doc.kind === "PAGE" ? (
          <div className="h-full flex">
            <PageBody doc={doc} content={content} currentUser={currentUser} realtimeUrl={realtimeUrl} editor={editor} titleInText={titleInText} />
          </div>
        ) : (
          <Elsewhere doc={doc} projectId={projectId} />
        )}
      </div>
      {history && <HistoryDialog docId={doc.id} editor={editor} onClose={() => setHistory(false)} />}
    </div>
  );
}

type Heading = { text: string; level: number; el: HTMLElement };

function PageBody({ doc, content, currentUser, realtimeUrl, editor, titleInText }: Omit<Props, "projectId"> & { editor: React.RefObject<DocEditorHandle | null>; titleInText: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [outline, setOutline] = useState<Heading[]>([]);
  const readOutline = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const found = [...(box.current?.querySelectorAll<HTMLElement>(".ProseMirror h1, .ProseMirror h2, .ProseMirror h3") ?? [])];
      setOutline(found.map((el) => ({ el, level: Number(el.tagName[1]), text: el.innerText.trim() })).filter((h) => h.text));
    }, 300);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const top = Math.min(...outline.map((h) => h.level));

  return (
    <>
      <div ref={box} className="flex-1 min-w-0">
        <DocEditor docId={doc.id} initialContent={content} currentUser={currentUser} realtimeUrl={realtimeUrl} handleRef={editor} onChanged={readOutline}>
          {!titleInText && <TitleField doc={doc} />}
          <p className="text-xs text-muted-foreground mb-6" suppressHydrationWarning>
            By {doc.createdBy.displayName} · edited {formatDistanceToNow(new Date(doc.updatedAt), { addSuffix: true })}
            {doc.updatedBy && doc.updatedBy.displayName !== doc.createdBy.displayName && ` by ${doc.updatedBy.displayName}`}
          </p>
        </DocEditor>
      </div>
      {outline.length > 1 && (
        <nav aria-label="On this page" className="hidden xl:block w-56 shrink-0 border-l border-surface-border overflow-y-auto custom-scrollbar p-4">
          <p className="text-xs font-semibold text-muted-foreground mb-2">On this page</p>
          <ul className="space-y-0.5">
            {outline.map((h, i) => (
              <li key={i} style={{ paddingLeft: (h.level - top) * 12 }}>
                <button type="button" onClick={() => h.el.scrollIntoView({ behavior: "smooth", block: "center" })} className="w-full text-left text-sm text-muted-foreground hover:text-foreground py-1 truncate rounded focus-visible:outline-none focus-visible:shadow-focus" title={h.text}>
                  {h.text}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </>
  );
}

/** The page's title, edited in place. Saved on Enter or when leaving the field. */
function TitleField({ doc }: { doc: DocRow }) {
  const router = useRouter();
  const [value, setValue] = useState(doc.title);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setValue(doc.title), [doc.title]);
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  const save = async () => {
    const title = value.trim();
    if (!title) return setValue(doc.title);
    if (title === doc.title) return;
    const res = await updateDoc({ id: doc.id, title }).catch(() => ({ success: false as const, error: "Couldn't save the title. Please try again." }));
    if (!res.success) return void toast.error(res.error);
    router.refresh();
  };
  return (
    <textarea
      ref={field}
      rows={1}
      value={value}
      maxLength={MAX_DOC_TITLE}
      aria-label="Title"
      placeholder="Title"
      onChange={(e) => setValue(e.target.value.replace(/\n/g, " "))}
      onBlur={() => void save()}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.currentTarget.closest("[data-doc-scroll]")?.querySelector<HTMLElement>(".ProseMirror")?.focus();
      }}
      className="block w-full resize-none overflow-hidden bg-transparent !text-3xl sm:!text-4xl font-bold leading-tight text-foreground placeholder:text-tertiary outline-none mb-2"
    />
  );
}

/** A document that isn't written in IFlow: a link to it, and a preview where there is one. */
function Elsewhere({ doc, projectId }: { doc: DocRow; projectId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const url = doc.url ?? "";
  const embed = doc.kind === "LINK" ? embedUrlOf(url) : null;
  const ext = doc.kind === "FILE" ? extensionOf(url) : "";
  const isImage = (IMAGE_FORMATS as readonly string[]).includes(ext);
  const label = docTypeLabel(doc);
  const provider = providerOf(url);

  const convert = async () => {
    setBusy(true);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("The file couldn't be downloaded.");
      const { html, lostImages } = await wordToHtml(new File([await res.arrayBuffer()], "file.docx"));
      const made = await createPage({ projectId, parentId: doc.id, title: doc.title, html });
      if (!made.success) throw new Error(made.error);
      if (lostImages) toast.warning(`${lostImages} ${lostImages === 1 ? "picture" : "pictures"} couldn't be brought over.`);
      router.push(`/docs/${made.data.id}`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "That file couldn't be read");
      setBusy(false);
    }
  };

  return (
    <div className="h-full flex flex-col overflow-y-auto custom-scrollbar">
      <div className="flex flex-wrap items-center gap-3 px-4 sm:px-6 py-4 border-b border-surface-border">
        <DocIcon doc={{ ...doc, icon: null }} size={28} />
        <div className="flex-1 min-w-48">
          <p className="text-sm font-medium text-foreground">{label}{doc.bytes ? ` · ${formatBytes(doc.bytes)}` : ""}</p>
          <p className="text-xs text-muted-foreground" suppressHydrationWarning>
            Added by {doc.createdBy.displayName} {formatDistanceToNow(new Date(doc.createdAt), { addSuffix: true })}
          </p>
        </div>
        {ext === "docx" && <Button loading={busy} onClick={() => void convert()}><FileInput size={15} /> Make an editable page</Button>}
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 focus-visible:outline-none focus-visible:shadow-focus">
          {doc.kind === "FILE" ? "Open the file" : provider.id === "other" ? "Open the link" : `Open in ${provider.id === "google" ? "Google" : "Microsoft 365"}`} <ExternalLink size={14} />
        </a>
      </div>
      {embed ? (
        <>
          <p className="px-4 sm:px-6 py-2 text-xs text-muted-foreground">Preview from Google. If it asks you to sign in or stays empty, open it in Google instead.</p>
          <iframe src={embed} title={`Preview of ${doc.title}`} className="flex-1 w-full min-h-[60vh] border-0 bg-white" loading="lazy" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms" />
        </>
      ) : isImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={doc.title} className="m-4 sm:m-6 max-w-[calc(100%-2rem)] rounded-lg self-start" />
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-16">
          <DocIcon doc={{ ...doc, icon: null }} size={44} />
          <p className="mt-4 text-sm text-muted-foreground max-w-sm">
            {doc.kind === "FILE" ? "This kind of file opens on your computer." : `This document lives on ${provider.id === "other" ? provider.label : provider.label === "Google Drive" ? "Google Drive" : "Microsoft 365"}, which only shows it on its own site.`}
          </p>
        </div>
      )}
    </div>
  );
}
