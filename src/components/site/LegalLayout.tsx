import { ChevronDown } from "lucide-react";
import { LegalToc } from "./ScrollSpy";

export type LegalSection = { title: string; body: React.ReactNode };

/** "3. Acceptable use" → "3-acceptable-use", so the table of contents can link to each section. */
const slug = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * Privacy and Terms (DESIGN §5.15): large title, "Last updated", a sticky "On this page" list
 * beside the text (a details box above it below 1024px), and the text at 16/1.7 in full ink.
 * The wording is passed in unchanged by each page.
 */
export function LegalLayout({
  title,
  updated,
  intro,
  sections,
}: {
  title: string;
  updated: string;
  intro?: React.ReactNode;
  sections: LegalSection[];
}) {
  const items = sections.map((s) => ({ id: slug(s.title), label: s.title }));
  return (
    <>
      <header className="site-wrap site-legal-head site-on-petrol">
        <h1 className="site-d1 site-page-title">{title}</h1>
        <p className="site-legal-updated">Last updated {updated}</p>
      </header>
      <div className="site-desk">
      <div className="site-wrap site-legal-grid">
        <LegalToc items={items} />
        <div className="site-legal-main">
          <details className="site-toc-m">
            <summary>
              On this page
              <ChevronDown size={18} aria-hidden="true" />
            </summary>
            <ol>
              {items.map((i) => (
                <li key={i.id}>
                  <a href={`#${i.id}`}>{i.label}</a>
                </li>
              ))}
            </ol>
          </details>
          <div className="site-legal-body">
            {intro && <p>{intro}</p>}
            {sections.map((s, n) => (
              <section key={items[n].id} id={items[n].id} aria-labelledby={`${items[n].id}-h`}>
                <h2 id={`${items[n].id}-h`}>{s.title}</h2>
                {typeof s.body === "string" ? <p>{s.body}</p> : s.body}
              </section>
            ))}
          </div>
        </div>
      </div>
      </div>
    </>
  );
}
