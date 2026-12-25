import type { Metadata } from "next";
import Link from "next/link";
import { CtaSlab } from "@/components/site/CtaSlab";
import { PageHead } from "@/components/site/PageHead";
import { LegalToc } from "@/components/site/ScrollSpy";
import { HelpPicture } from "@/components/site/help/HelpPicture";
import { findArticle, helpHref } from "@/lib/help/articles";
import { RELEASES, releaseParts } from "@/lib/releases";
import { APP_VERSION } from "@/lib/version";

export const metadata: Metadata = {
  title: "What’s new in IFlow",
  description: "Every release of IFlow: what is new, what works better and what was fixed, with a guide for each feature.",
};

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default function WhatsNewPage() {
  return (
    <>
      <PageHead id="new-title" title="What’s new in IFlow" lead={`You’re using version ${APP_VERSION}. New versions arrive by themselves, with nothing to install.`} sketch="mug" />
      <div className="site-desk">
        <div className="site-wrap site-rel-grid">
          <LegalToc title="Releases" items={RELEASES.map((r) => ({ id: `v${r.version}`, label: `${r.version} ${r.title}` }))} />
          <div className="site-rel">
            {RELEASES.map((r) => (
              <section key={r.version} id={`v${r.version}`} aria-labelledby={`v${r.version}-title`}>
                <p className="site-rel-when">
                  <b>{r.version}</b>
                  <time dateTime={r.date}>{day.format(new Date(r.date))}</time>
                </p>
                <h2 className="site-d4" id={`v${r.version}-title`}>
                  {r.title}
                </h2>
                {r.picture && <HelpPicture {...r.picture} />}
                <dl>
                  {releaseParts(r).map((part) => (
                    <div key={part.kind}>
                      <dt data-kind={part.kind}>{part.label}</dt>
                      <dd>
                        <ul className="site-legal-list">
                          {part.changes.map((c) => {
                            const doc = c.doc && findArticle(c.doc);
                            return (
                              <li key={c.text}>
                                {c.text}
                                {doc && (
                                  <>
                                    {" "}
                                    <Link className="site-link" href={helpHref(doc.slug)}>
                                      Guide: {doc.title}
                                    </Link>
                                  </>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>
        <CtaSlab />
      </div>
    </>
  );
}
