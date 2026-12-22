"use client";

import { useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  AlignCenter, AlignLeft, AlignRight, Bold, CheckSquare, ChevronDown, Code, Eraser, ExternalLink, Highlighter, ImagePlus, Italic, Link2, List, ListOrdered,
  Plus, Redo2, Strikethrough, Table as TableIcon, Trash2, Underline as UnderlineIcon, Undo2, Unlink,
} from "lucide-react";
import { Button, Input, Menu, MenuItem, MenuSeparator, Popover, useCloseOverlay } from "@/components/ui";
import { normalizeDocUrl } from "@/lib/docs/rules";
import { cn } from "@/lib/utils";
import { INSERT_COMMANDS } from "./commands";
import { IMAGE_WIDTHS } from "./extensions";

const BTN = "h-8 min-w-8 px-1.5 inline-flex items-center justify-center gap-1 rounded-md text-sm transition-colors focus-visible:outline-none focus-visible:shadow-focus disabled:opacity-40";
const tone = (on: boolean) => (on ? "bg-primary/12 text-primary" : "text-muted-foreground hover:bg-surface-hover hover:text-foreground");

function Tool({ label, on = false, disabled, run, children }: { label: string; on?: boolean; disabled?: boolean; run: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={run} disabled={disabled} aria-pressed={on} aria-label={label} title={label} className={cn(BTN, tone(on))}>
      {children}
    </button>
  );
}
const Gap = () => <span className="mx-0.5 h-5 w-px bg-surface-border shrink-0" aria-hidden />;

export default function Toolbar({ editor, onPickImage }: { editor: Editor; onPickImage: () => void }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: e.isActive("heading", { level: 1 }) ? "Heading 1" : e.isActive("heading", { level: 2 }) ? "Heading 2" : e.isActive("heading", { level: 3 }) ? "Heading 3" : e.isActive("codeBlock") ? "Code" : "Text",
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      mark: e.isActive("highlight"),
      link: e.isActive("link") ? String(e.getAttributes("link").href ?? "") : null,
      ul: e.isActive("bulletList"),
      ol: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      center: e.isActive({ textAlign: "center" }),
      right: e.isActive({ textAlign: "right" }),
      table: e.isActive("table"),
      image: e.isActive("image") ? String(e.getAttributes("image").width ?? "100") : null,
      callout: e.isActive("callout"),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();

  return (
    <div role="toolbar" aria-label="Formatting" className="sticky top-0 z-sticky border-b border-surface-border bg-surface-elevated">
      <div className="flex flex-wrap items-center gap-0.5 px-2 sm:px-3 py-1.5">
        <Tool label="Undo (Ctrl+Z)" disabled={!s.undo} run={() => run().undo().run()}><Undo2 size={16} /></Tool>
        <Tool label="Redo (Ctrl+Y)" disabled={!s.redo} run={() => run().redo().run()}><Redo2 size={16} /></Tool>
        <Gap />
        <Menu
          label="Text style"
          align="start"
          trigger={(p) => (
            <button {...p} type="button" className={cn(BTN, "px-2 w-[6.75rem] shrink-0 justify-between text-foreground hover:bg-surface-hover")} title="Text style">
              <span className="whitespace-nowrap">{s.style}</span> <ChevronDown size={14} className="text-muted-foreground" />
            </button>
          )}
        >
          <MenuItem onSelect={() => run().setParagraph().run()}>Text</MenuItem>
          {([1, 2, 3] as const).map((level) => (
            <MenuItem key={level} onSelect={() => run().setHeading({ level }).run()} className={["text-xl font-bold", "text-lg font-bold", "text-base font-semibold"][level - 1]}>
              Heading {level}
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuItem icon={<Eraser size={15} />} onSelect={() => run().unsetAllMarks().clearNodes().run()}>Clear formatting</MenuItem>
        </Menu>
        <Gap />
        <Tool label="Bold (Ctrl+B)" on={s.bold} run={() => run().toggleBold().run()}><Bold size={16} /></Tool>
        <Tool label="Italic (Ctrl+I)" on={s.italic} run={() => run().toggleItalic().run()}><Italic size={16} /></Tool>
        <Tool label="Underline (Ctrl+U)" on={s.underline} run={() => run().toggleUnderline().run()}><UnderlineIcon size={16} /></Tool>
        <Tool label="Strikethrough" on={s.strike} run={() => run().toggleStrike().run()}><Strikethrough size={16} /></Tool>
        <Tool label="Highlight" on={s.mark} run={() => run().toggleHighlight().run()}><Highlighter size={16} /></Tool>
        <Tool label="Code (Ctrl+E)" on={s.code} run={() => run().toggleCode().run()}><Code size={16} /></Tool>
        <Popover
          label="Link"
          align="start"
          className="w-[300px] max-w-[88vw] p-3"
          trigger={(p) => (
            <button {...p} type="button" className={cn(BTN, tone(s.link !== null))} aria-label="Link" title="Link">
              <Link2 size={16} />
            </button>
          )}
        >
          <LinkForm editor={editor} current={s.link} />
        </Popover>
        <Gap />
        <Tool label="Bulleted list" on={s.ul} run={() => run().toggleBulletList().run()}><List size={16} /></Tool>
        <Tool label="Numbered list" on={s.ol} run={() => run().toggleOrderedList().run()}><ListOrdered size={16} /></Tool>
        <Tool label="Checklist" on={s.task} run={() => run().toggleTaskList().run()}><CheckSquare size={16} /></Tool>
        <Gap />
        <Tool label="Align left" on={!s.center && !s.right} run={() => run().unsetTextAlign().run()}><AlignLeft size={16} /></Tool>
        <Tool label="Centre" on={s.center} run={() => run().setTextAlign("center").run()}><AlignCenter size={16} /></Tool>
        <Tool label="Align right" on={s.right} run={() => run().setTextAlign("right").run()}><AlignRight size={16} /></Tool>
        <Gap />
        <Tool label="Insert an image" run={onPickImage}><ImagePlus size={16} /></Tool>
        <Tool label="Insert a table" on={s.table} disabled={s.table} run={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><TableIcon size={16} /></Tool>
        <Menu
          label="Insert"
          align="end"
          className="max-h-80 overflow-y-auto"
          trigger={(p) => (
            <button {...p} type="button" className={cn(BTN, "px-2 text-muted-foreground hover:bg-surface-hover hover:text-foreground")} title="Insert more (or type / in the page)">
              <Plus size={16} /> Insert <ChevronDown size={14} />
            </button>
          )}
        >
          {INSERT_COMMANDS.map((c) => (
            <MenuItem key={c.id} icon={c.icon} onSelect={() => c.run(editor, onPickImage)}>
              {c.label}
            </MenuItem>
          ))}
        </Menu>
      </div>
      {/* Tools for what the cursor is in, on a row of their own so the others stay where they are. */}
      {(s.callout || s.table || s.image !== null) && (
      <div className="flex flex-wrap items-center gap-0.5 px-2 sm:px-3 pb-1.5">
        {s.callout && (
          <Tool label="Remove the box" run={() => run().lift("callout").run()}>
            <Trash2 size={15} /> <span className="text-xs">Remove box</span>
          </Tool>
        )}
        {s.table && (
          <Menu
            label="Table"
            align="start"
            trigger={(p) => (
              <button {...p} type="button" className={cn(BTN, "px-2 bg-primary/12 text-primary")}>
                Table <ChevronDown size={14} />
              </button>
            )}
          >
            <MenuItem onSelect={() => run().addRowAfter().run()}>Add a row below</MenuItem>
            <MenuItem onSelect={() => run().addRowBefore().run()}>Add a row above</MenuItem>
            <MenuItem onSelect={() => run().addColumnAfter().run()}>Add a column to the right</MenuItem>
            <MenuItem onSelect={() => run().addColumnBefore().run()}>Add a column to the left</MenuItem>
            <MenuItem onSelect={() => run().toggleHeaderRow().run()}>Header row on or off</MenuItem>
            <MenuItem onSelect={() => run().mergeOrSplit().run()}>Merge or split cells</MenuItem>
            <MenuSeparator />
            <MenuItem danger onSelect={() => run().deleteRow().run()}>Delete the row</MenuItem>
            <MenuItem danger onSelect={() => run().deleteColumn().run()}>Delete the column</MenuItem>
            <MenuItem danger onSelect={() => run().deleteTable().run()}>Delete the table</MenuItem>
          </Menu>
        )}
        {s.image !== null &&
          IMAGE_WIDTHS.map((w, i) => (
            <Tool key={w} label={`Image width ${w}%`} on={s.image === w} run={() => run().updateAttributes("image", { width: w }).run()}>
              <span className="text-xs px-1">{["Small", "Medium", "Full"][i]}</span>
            </Tool>
          ))}
      </div>
      )}
    </div>
  );
}

function LinkForm({ editor, current }: { editor: Editor; current: string | null }) {
  const close = useCloseOverlay();
  const [value, setValue] = useState(current ?? "");
  const [error, setError] = useState(false);
  const save = () => {
    const url = /^mailto:[^\s@]+@[^\s@]+$/i.test(value.trim()) ? value.trim() : normalizeDocUrl(value);
    if (!url) return setError(true);
    close(false);
    const chain = editor.chain().focus();
    if (current !== null) chain.extendMarkRange("link").setLink({ href: url }).run();
    else if (editor.state.selection.empty) chain.insertContent([{ type: "text", text: value.trim(), marks: [{ type: "link", attrs: { href: url } }] }, { type: "text", text: " " }]).run();
    else chain.setLink({ href: url }).run();
  };
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Input autoFocus value={value} onChange={(e) => { setValue(e.target.value); setError(false); }} placeholder="Paste a web address" aria-label="Web address" aria-invalid={error || undefined} />
      {error && <p className="text-xs text-danger">That isn&apos;t a web address.</p>}
      <div className="flex items-center gap-1.5">
        <Button type="submit" size="sm" variant="primary" disabled={!value.trim()}>
          {current === null ? "Add link" : "Save"}
        </Button>
        {current !== null && (
          <>
            <Button size="sm" variant="ghost" onClick={() => { close(false); editor.chain().focus().extendMarkRange("link").unsetLink().run(); }}>
              <Unlink size={14} /> Remove
            </Button>
            {/^(https?|mailto):/i.test(current) && (
              <a href={current} target="_blank" rel="noopener noreferrer nofollow" className="ml-auto inline-flex items-center gap-1 text-xs text-primary hover:underline">
                <ExternalLink size={12} /> Open
              </a>
            )}
          </>
        )}
      </div>
    </form>
  );
}
