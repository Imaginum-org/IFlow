import { Fragment } from "react";
import Link from "next/link";
import { splitBodyByMentions } from "@/lib/mentions";
import { parseBlocks, parseInline, type Inline } from "@/lib/chat/format";
import { EVERYONE_HANDLES } from "@/lib/chat/rules";
import type { ChatMessage, ChatUser } from "@/lib/chat/types";
import { cn } from "@/lib/utils";

type IssuePreview = ChatMessage["issues"][number];
type Context = {
  issues: IssuePreview[];
  viewerUsername?: string;
  people: ChatUser[];
  /** Opens a direct message with someone who was @mentioned. */
  onOpenPerson?: (userId: string) => void;
};

/** @mentions highlighted and issue keys the viewer can open turned into links. */
function plain(text: string, ctx: Context) {
  const byKey = new Map(ctx.issues.map((i) => [i.key, i]));
  const keyRe = byKey.size ? new RegExp(`\\b(${[...byKey.keys()].map((k) => k.replace(/[-]/g, "\\-")).join("|")})\\b`, "g") : null;
  return splitBodyByMentions(text).map((p, i) => {
    if (p.isMention) {
      const at = p.text.indexOf("@");
      const handle = p.text.slice(at);
      const name = handle.slice(1).toLowerCase();
      const person = ctx.people.find((u) => u.username?.toLowerCase() === name);
      const me = name === ctx.viewerUsername?.toLowerCase() || (!person && (EVERYONE_HANDLES as readonly string[]).includes(name));
      const cls = cn("font-medium rounded px-0.5", me ? "bg-amber-400/25 text-foreground" : "text-primary bg-primary/10");
      return (
        <Fragment key={i}>
          {p.text.slice(0, at)}
          {person && ctx.onOpenPerson ? (
            <button type="button" onClick={() => ctx.onOpenPerson!(person.id)} className={cn(cls, "hover:bg-primary/20")} title={`Message ${person.displayName}`}>
              {handle}
            </button>
          ) : (
            <span className={cls}>{handle}</span>
          )}
        </Fragment>
      );
    }
    if (!keyRe) return <Fragment key={i}>{p.text}</Fragment>;
    return (
      <Fragment key={i}>
        {p.text.split(keyRe).map((piece, j) => {
          const issue = byKey.get(piece);
          return issue ? (
            <Link key={j} href={issue.href} className="font-mono text-[0.92em] font-medium text-primary hover:underline" title={issue.title}>
              {piece}
            </Link>
          ) : (
            piece
          );
        })}
      </Fragment>
    );
  });
}

function inline(nodes: Inline[], ctx: Context): React.ReactNode {
  return nodes.map((n, i) => {
    switch (n.t) {
      case "text":
        return <Fragment key={i}>{plain(n.text, ctx)}</Fragment>;
      case "code":
        return (
          <code key={i} className="font-mono text-[0.88em] rounded border border-surface-border bg-surface-elevated px-1 py-px">
            {n.text}
          </code>
        );
      case "link":
        return (
          <a key={i} href={n.url} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-2 decoration-primary/40 hover:decoration-primary break-all">
            {n.url}
          </a>
        );
      case "bold":
        return (
          <strong key={i} className="font-semibold text-foreground">
            {inline(n.children, ctx)}
          </strong>
        );
      case "italic":
        return <em key={i}>{inline(n.children, ctx)}</em>;
      case "strike":
        return <s key={i}>{inline(n.children, ctx)}</s>;
    }
  });
}

/** A chat message's text: formatting, links, mentions and issue keys. Images are handled around it by RichText. */
export function renderChatText(text: string, ctx: Context) {
  return parseBlocks(text).map((b, i) => {
    if (b.t === "pre") {
      return (
        <pre key={i} className="my-1 max-w-full overflow-x-auto rounded-lg border border-surface-border bg-surface-elevated px-3 py-2 font-mono text-xs leading-5 text-foreground">
          {b.text}
        </pre>
      );
    }
    if (b.t === "quote") {
      return (
        <blockquote key={i} className="my-0.5 border-l-[3px] border-surface-border pl-3 text-muted-foreground">
          {inline(parseInline(b.text), ctx)}
        </blockquote>
      );
    }
    if (b.t === "list") {
      return (
        <ul key={i} className="list-disc pl-5 marker:text-tertiary">
          {b.items.map((item, j) => (
            <li key={j}>{inline(parseInline(item), ctx)}</li>
          ))}
        </ul>
      );
    }
    return <div key={i}>{inline(parseInline(b.text), ctx)}</div>;
  });
}
