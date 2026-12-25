import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { LegalToc } from "@/components/site/ScrollSpy";
import { HelpBody } from "@/components/site/help/HelpBody";
import { HelpNav } from "@/components/site/help/HelpNav";
import { HelpSearch } from "@/components/site/help/HelpSearch";
import { ARTICLES, HELP, findArticle, helpHref } from "@/lib/help/articles";
import { articleBody, releasesAbout } from "@/lib/help/content";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => ARTICLES.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = findArticle((await params).slug);
  return article ? { title: `${article.title} · IFlow docs`, description: article.summary } : {};
}

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const article = findArticle(slug);
  if (!article) notFound();
  const section = HELP.find((s) => s.articles.includes(article))!;
  const blocks = articleBody(slug);
  const toc = blocks.flatMap((b) => (b.t === "h2" ? [{ id: b.id, label: b.text }] : []));
  const at = ARTICLES.indexOf(article);
  const [before, after] = [ARTICLES[at - 1], ARTICLES[at + 1]];
  const releases = releasesAbout(slug);
  return (
    <>
      <header className="site-help-head site-on-petrol">
        <div className="site-wrap">
          <div>
            <nav aria-label="Breadcrumb">
              <Link href="/help">IFlow docs</Link>
              <span aria-hidden="true">/</span>
              <span>{section.title}</span>
            </nav>
            <h1 className="site-d2">{article.title}</h1>
            <p className="site-lead">{article.summary}</p>
            {article.who && <p className="site-help-who">{article.who}</p>}
          </div>
          <HelpSearch />
        </div>
      </header>
      <div className="site-desk">
        <div className="site-wrap site-help-grid">
          <nav className="site-help-nav" aria-label="All guides">
            <HelpNav current={slug} />
          </nav>
          <article className="site-help-main" aria-label={article.title}>
            <details className="site-toc-m site-help-nav-m">
              <summary>
                All guides
                <ChevronDown size={18} aria-hidden="true" />
              </summary>
              <HelpNav current={slug} />
            </details>
            <HelpBody blocks={blocks} />
            {releases.length > 0 && (
              <section className="site-help-changes" aria-labelledby="help-changes">
                <h2 id="help-changes">Changed in</h2>
                <ul>
                  {releases.map((r) => (
                    <li key={r.version}>
                      <Link className="site-link" href={`/whats-new#v${r.version}`}>
                        {r.version}
                      </Link>{" "}
                      {r.title}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <nav className="site-help-next" aria-label="More guides">
              {before ? (
                <Link href={helpHref(before.slug)}>
                  <span>Previous</span>
                  {before.title}
                </Link>
              ) : (
                <span />
              )}
              {after && (
                <Link href={helpHref(after.slug)}>
                  <span>Next</span>
                  {after.title}
                </Link>
              )}
            </nav>
            <p className="site-help-ask">
              Something missing or not right?{" "}
              <Link className="site-link" href="/contact">
                Tell us
              </Link>
              .
            </p>
          </article>
          {toc.length > 1 && <LegalToc items={toc} />}
        </div>
      </div>
    </>
  );
}
