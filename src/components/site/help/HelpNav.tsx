import Link from "next/link";
import { HELP, helpHref } from "@/lib/help/articles";

/** Every article, by section. Beside the text on wide screens, folded above it on small ones. */
export function HelpNav({ current }: { current: string }) {
  return HELP.map((s) => (
    <div key={s.title}>
      <p>{s.title}</p>
      <ul>
        {s.articles.map((a) => (
          <li key={a.slug}>
            <Link href={helpHref(a.slug)} aria-current={a.slug === current ? "page" : undefined}>
              {a.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  ));
}
