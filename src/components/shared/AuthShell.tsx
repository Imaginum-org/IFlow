import { Marked, Sketch } from "@/components/sketch";
import Link from "next/link";
import { SiteBrand } from "@/components/site/Brand";
import { Slab } from "@/components/site/Slab";
import { TrackerAnswer } from "@/components/site/mini/answers";

/**
 * Shared frame for the sign-in, sign-up, password, verify-email and invite pages
 * (website v2, DESIGN §5.16). Left: the form column on paper. Right (≥ 1024px, decorative):
 * a sticky petrol field with the statement and the Page Tracker card from the homepage.
 * Uses the website's .site tokens and .site-form control styling (src/styles/site.css,
 * imported by the (auth) layout), so it looks the same whatever theme the app is in.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="site site-auth">
      <div className="site-auth-col">
        <header className="site-auth-top">
          <SiteBrand />
          <Link className="site-auth-back" href="/">
            Back to the website
          </Link>
        </header>

        <main className="site-auth-main" id="main">
          <div className="site-auth-card site-form">{children}</div>
        </main>

        <footer className="site-auth-foot">
          <span>© {new Date().getFullYear()} Imaginum</span>
          <span>
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
          </span>
        </footer>
      </div>

      <aside className="site-auth-panel" aria-hidden="true">
        <Slab className="site-auth-slab">
          <div className="site-auth-panel-in">
            <div>
              <p className="site-auth-panel-by">IFlow by Imaginum</p>
              <p className="site-auth-statement">
                Ship every page,
                <br />
                with <Marked>a name</Marked> on it.
              </p>
              <p className="site-auth-panel-lead">
                Boards for the day-to-day, a page-by-page tracker for delivery, and a wiki the team keeps current, in one
                place.
              </p>
            </div>
            <Sketch name="board" draw className="site-auth-art" />
            <div className="site-auth-preview">
              <div className="site-auth-preview-back" />
              <div className="site-ans-card site-auth-preview-card">
                <TrackerAnswer moment="approved" />
              </div>
            </div>
          </div>
        </Slab>
      </aside>
    </div>
  );
}
