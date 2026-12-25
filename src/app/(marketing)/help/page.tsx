import type { Metadata } from "next";
import Link from "next/link";
import { CtaSlab } from "@/components/site/CtaSlab";
import { PageHead } from "@/components/site/PageHead";
import { HelpSearch } from "@/components/site/help/HelpSearch";
import { HELP, helpHref } from "@/lib/help/articles";
import { RELEASES } from "@/lib/releases";

export const metadata: Metadata = {
  title: "IFlow docs",
  description: "Short guides to every part of IFlow: boards, issues, sprints, chat, docs, Page Tracker, meetings and admin.",
};

export default function HelpPage() {
  const newest = RELEASES[0]!;
  return (
    <>
      <PageHead id="help-title" title="IFlow docs" lead="Short guides to every part of IFlow, with pictures of the real thing." sketch="docs" actions={<HelpSearch />} />
      <div className="site-desk">
        <div className="site-band site-band-tight">
          <div className="site-wrap site-help-home">
            {HELP.map((s) => (
              <section key={s.title} aria-label={s.title}>
                <h2 className="site-d4">{s.title}</h2>
                <ul>
                  {s.articles.map((a) => (
                    <li key={a.slug}>
                      <Link href={helpHref(a.slug)}>{a.title}</Link>
                      <p>{a.summary}</p>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <section aria-label="What’s new">
              <h2 className="site-d4">What’s new</h2>
              <ul>
                <li>
                  <Link href="/whats-new">
                    {newest.version}: {newest.title}
                  </Link>
                  <p>Every release of IFlow, with what is new, better and fixed.</p>
                </li>
              </ul>
            </section>
          </div>
        </div>
        <CtaSlab title={<>Can’t find what<br />you’re looking for?</>} sub="Ask us. We answer, and then we write it down here." primary={{ label: "Ask a question", href: "/contact" }} secondary={{ label: "See what’s new", href: "/whats-new" }} sketch="mug" />
      </div>
    </>
  );
}
