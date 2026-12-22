import type { Editor } from "@tiptap/react";
import { CheckSquare, CircleAlert, CircleCheck, Code2, Heading1, Heading2, Heading3, ImagePlus, Info, List, ListOrdered, Minus, Quote, Table as TableIcon, TriangleAlert } from "lucide-react";
import type { CalloutTone } from "./extensions";

/** What can be inserted: the "/" menu and the toolbar's Insert menu. */
export type InsertCommand = { id: string; label: string; hint: string; words: string; icon: React.ReactNode; run: (editor: Editor, pickImage: () => void) => void };

const S = 16;
const callout = (tone: CalloutTone) => (e: Editor) => {
  if (e.isActive("callout")) e.chain().focus().updateAttributes("callout", { tone }).run();
  else e.chain().focus().wrapIn("callout", { tone }).run();
};

export const INSERT_COMMANDS: InsertCommand[] = [
  { id: "h1", label: "Heading 1", hint: "A big section title", words: "title h1", icon: <Heading1 size={S} />, run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run() },
  { id: "h2", label: "Heading 2", hint: "A section title", words: "title h2", icon: <Heading2 size={S} />, run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  { id: "h3", label: "Heading 3", hint: "A small title", words: "title h3", icon: <Heading3 size={S} />, run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run() },
  { id: "ul", label: "Bulleted list", hint: "A simple list", words: "bullet unordered", icon: <List size={S} />, run: (e) => e.chain().focus().toggleBulletList().run() },
  { id: "ol", label: "Numbered list", hint: "Steps in order", words: "ordered steps", icon: <ListOrdered size={S} />, run: (e) => e.chain().focus().toggleOrderedList().run() },
  { id: "task", label: "Checklist", hint: "Things to tick off", words: "todo task action", icon: <CheckSquare size={S} />, run: (e) => e.chain().focus().toggleTaskList().run() },
  { id: "table", label: "Table", hint: "3 columns, with a header", words: "grid rows columns", icon: <TableIcon size={S} />, run: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { id: "image", label: "Image", hint: "Upload a picture", words: "photo screenshot picture", icon: <ImagePlus size={S} />, run: (_e, pick) => pick() },
  { id: "info", label: "Info box", hint: "Something to notice", words: "callout panel note", icon: <Info size={S} />, run: callout("info") },
  { id: "success", label: "Success box", hint: "A decision or good news", words: "callout panel tip done", icon: <CircleCheck size={S} />, run: callout("success") },
  { id: "warning", label: "Warning box", hint: "Something to be careful with", words: "callout panel caution", icon: <TriangleAlert size={S} />, run: callout("warning") },
  { id: "danger", label: "Danger box", hint: "Something that must not happen", words: "callout panel error", icon: <CircleAlert size={S} />, run: callout("danger") },
  { id: "quote", label: "Quote", hint: "Someone else's words", words: "blockquote", icon: <Quote size={S} />, run: (e) => e.chain().focus().toggleBlockquote().run() },
  { id: "code", label: "Code block", hint: "Code or a command", words: "pre snippet", icon: <Code2 size={S} />, run: (e) => e.chain().focus().toggleCodeBlock().run() },
  { id: "hr", label: "Divider", hint: "A line across the page", words: "line separator rule", icon: <Minus size={S} />, run: (e) => e.chain().focus().setHorizontalRule().run() },
];

export function matchCommands(query: string): InsertCommand[] {
  const q = query.trim().toLowerCase();
  return q ? INSERT_COMMANDS.filter((c) => c.label.toLowerCase().includes(q) || c.words.split(" ").some((w) => w.startsWith(q))) : INSERT_COMMANDS;
}
