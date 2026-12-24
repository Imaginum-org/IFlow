import type { Metadata } from "next";
import { CtaSlab } from "@/components/site/CtaSlab";
import { PageHead } from "@/components/site/PageHead";
import { RELEASES } from "@/lib/releases";
import { APP_VERSION } from "@/lib/version";

export const metadata: Metadata = {
  title: "What’s new in IFlow",
  description: "Every IFlow version and what changed in it.",
};

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default function WhatsNewPage() {
  return (
    <>
      <PageHead id="new-title" title="What’s new in IFlow" lead={`You’re using version ${APP_VERSION}. New versions arrive by themselves.`} sketch="mug" />
      <div className="site-desk">
        <div className="site-band">
          <div className="site-wrap site-rel">
            {RELEASES.map((r) => (
              <section key={r.version} id={`v${r.version}`} aria-labelledby={`v${r.version}-title`}>
                <p className="site-rel-when">
                  <b>{r.version}</b>
                  <time dateTime={r.date}>{day.format(new Date(r.date))}</time>
                </p>
                <div>
                  <h2 className="site-d4" id={`v${r.version}-title`}>
                    {r.title}
                  </h2>
                  <ul className="site-legal-list">
                    {r.changes.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </div>
              </section>
            ))}
          </div>
        </div>
        <CtaSlab />
      </div>
    </>
  );
}
