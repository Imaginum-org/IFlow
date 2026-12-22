import { FileSpreadsheet, FileText, Image as ImageIcon, Link2, Paperclip, Presentation } from "lucide-react";
import { extensionOf } from "@/lib/attachments";
import { providerOf } from "@/lib/docs/rules";
import { cn } from "@/lib/utils";

type Doc = { kind: "PAGE" | "LINK" | "FILE"; icon?: string | null; url: string | null; title?: string };

/** "Page", "Google Doc", "Word", "PDF file"… */
export function docTypeLabel(doc: Doc): string {
  if (doc.kind === "PAGE") return "Page";
  if (doc.kind === "LINK") return providerOf(doc.url).label;
  const ext = extensionOf(doc.url ?? "");
  return { doc: "Word file", docx: "Word file", xls: "Excel file", xlsx: "Excel file", ppt: "PowerPoint file", pptx: "PowerPoint file" }[ext] ?? (ext ? `${ext.toUpperCase()} file` : "File");
}

export function DocIcon({ doc, size = 16, className }: { doc: Doc; size?: number; className?: string }) {
  if (doc.icon) return <span aria-hidden style={{ fontSize: size * 0.95, width: size, lineHeight: 1 }} className={cn("inline-flex justify-center shrink-0", className)}>{doc.icon}</span>;
  const label = docTypeLabel(doc);
  const [Icon, color] =
    doc.kind === "PAGE" ? ([FileText, "text-muted-foreground"] as const)
    : /Sheet|Excel|CSV/.test(label) ? ([FileSpreadsheet, "text-emerald-600 dark:text-emerald-400"] as const)
    : /Slides|PowerPoint/.test(label) ? ([Presentation, "text-orange-600 dark:text-orange-400"] as const)
    : /Google|Word|Microsoft/.test(label) ? ([FileText, "text-blue-600 dark:text-blue-400"] as const)
    : /PNG|JPE?G|GIF|WEBP/.test(label) ? ([ImageIcon, "text-muted-foreground"] as const)
    : doc.kind === "LINK" ? ([Link2, "text-muted-foreground"] as const)
    : ([Paperclip, "text-muted-foreground"] as const);
  return <Icon size={size} aria-hidden className={cn("shrink-0", color, className)} />;
}
