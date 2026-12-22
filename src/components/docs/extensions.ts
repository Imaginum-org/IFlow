import { mergeAttributes, Node, type Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import Table from "@tiptap/extension-table";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import TableRow from "@tiptap/extension-table-row";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";

export const CALLOUT_TONES = ["info", "success", "warning", "danger"] as const;
export type CalloutTone = (typeof CALLOUT_TONES)[number];

/** A coloured box around some text: information, success, warning, danger (Confluence's panels). */
const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return {
      tone: {
        default: "info",
        parseHTML: (el) => {
          const tone = el.getAttribute("data-callout");
          return (CALLOUT_TONES as readonly (string | null)[]).includes(tone) ? tone : "info";
        },
        renderHTML: (a) => ({ "data-callout": a.tone }),
      },
    };
  },
  parseHTML: () => [{ tag: "div[data-callout]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes), 0],
});

export const IMAGE_WIDTHS = ["40", "70", "100"] as const;

/** Only images served over https (pasted `data:` and `file:` ones would bloat or break the page), in three widths. */
const DocImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: "100",
        parseHTML: (el) => {
          const w = el.getAttribute("data-width");
          return (IMAGE_WIDTHS as readonly (string | null)[]).includes(w) ? w : "100";
        },
        renderHTML: (a) => ({ "data-width": a.width }),
      },
    };
  },
  parseHTML: () => [{ tag: 'img[src^="https://"]' }],
});

/** Everything a page can contain. Used by the editor and by read-only views, so both accept the same things. */
export function docExtensions(opts: { history: boolean }): Extensions {
  return [
    StarterKit.configure(opts.history ? {} : { history: false }),
    Underline,
    Highlight,
    Link.configure({ autolink: true, openOnClick: true, defaultProtocol: "https", protocols: ["mailto"], HTMLAttributes: { target: "_blank", rel: "noopener noreferrer nofollow" } }),
    DocImage,
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: opts.history === false }),
    TableRow,
    TableHeader,
    TableCell,
    Callout,
  ];
}
