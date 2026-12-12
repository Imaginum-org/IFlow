import Link from "next/link";
import { PLANS } from "@/lib/marketing/content";
import { Slab } from "./Slab";
import { siteButton } from "./button";

type Action = { label: string; href: string };

/**
 * The closing indigo slab that rests across the seam into the midnight footer (DESIGN §5.13).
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
}: {
  title?: React.ReactNode;
  sub?: React.ReactNode;
  primary?: Action;
  secondary?: Action;
}) {
  return (
    <section className="site-cta-band" aria-labelledby="site-cta-title">
      <Slab ribbon="cta" className="site-cta">
        <div className="site-cta-in">
          <div>
            <h2 className="site-d1 site-cta-title" id="site-cta-title">
              {title}
            </h2>
            <p className="site-cta-sub">{sub}</p>
          </div>
          <div className="site-ctas">
            <Link className={siteButton("paper")} href={primary.href}>
              {primary.label}
            </Link>
            <Link className={siteButton("outline-light")} href={secondary.href}>
              {secondary.label}
            </Link>
          </div>
        </div>
      </Slab>
    </section>
  );
}
