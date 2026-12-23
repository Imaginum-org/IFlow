import Link from "next/link";
import { PLANS } from "@/lib/marketing/content";
import { Sketch, type ArtName } from "@/components/sketch";
import { siteButton } from "./button";

type Action = { label: string; href: string };

/**
 * The closing marigold block that rests across the edge of the sheet and the petrol footer.
 * Defaults are the home/product/pricing copy.
 */
export function CtaSlab({
  title = (
    <>
      Plan the work.
      <br />
      Ship every page.
    </>
  ),
  sub = `Free for up to ${PLANS[0].maxPeople} people. Set up in five minutes.`,
  primary = { label: "Get started free", href: "/signup" },
  secondary = { label: "Talk to sales", href: "/contact" },
  sketch = "people",
}: {
  title?: React.ReactNode;
  sub?: React.ReactNode;
  primary?: Action;
  secondary?: Action;
  sketch?: ArtName;
}) {
  return (
    <section className="site-cta-band" aria-labelledby="site-cta-title">
      <div className="site-cta">
        <Sketch name={sketch} className="site-cta-art" />
        <div className="site-cta-in">
          <div>
            <h2 className="site-d1 site-cta-title" id="site-cta-title">
              {title}
            </h2>
            <p className="site-cta-sub">{sub}</p>
          </div>
          <div className="site-ctas">
            <Link className={siteButton("primary")} href={primary.href}>
              {primary.label}
            </Link>
            <Link className={siteButton("secondary")} href={secondary.href}>
              {secondary.label}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
