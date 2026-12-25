import type { Metadata } from "next";
import Link from "next/link";
import { AppWindow, BellRing, ExternalLink, MonitorDown, RefreshCw, Rocket } from "lucide-react";
import { Sketch } from "@/components/sketch";
import { siteButton } from "@/components/site/button";
import { CtaSlab } from "@/components/site/CtaSlab";
import { PageHead } from "@/components/site/PageHead";
import { WindowsLogo } from "@/components/site/WindowsLogo";
import { latestWindowsRelease } from "@/lib/desktop/release";

export const metadata: Metadata = {
  title: "Download IFlow for Windows",
  description: "IFlow in its own window on Windows, with notifications even when it’s closed. Mac and Linux versions are coming soon.",
};

// A new release shows up without a website deploy (RELEASE_CHECK_SECONDS).
export const revalidate = 600;

const POINTS = [
  { icon: BellRing, title: "Windows notifications", body: "Mentions, assigned issues and direct messages reach you while you work in something else. Click one to open it." },
  { icon: AppWindow, title: "Its own window", body: "No more hunting through browser tabs. The taskbar shows how much is unread." },
  { icon: Rocket, title: "There when you need it", body: "Close the window and IFlow waits next to the clock. Let it start with Windows if you like." },
  { icon: RefreshCw, title: "Always current", body: "It shows the same IFlow as the website, so new features arrive without installing anything." },
  { icon: ExternalLink, title: "Your browser stays yours", body: "Meet calls, Google Docs and other links open in your normal browser, where you’re signed in." },
  { icon: MonitorDown, title: "Same account, same data", body: "Sign in the way you always do. Your browser, phone and PC show the same work." },
];

export default async function DownloadPage() {
  const release = await latestWindowsRelease();
  return (
    <>
      <PageHead
        id="download-title"
        title="IFlow for Windows"
        lead="Your boards, chat and docs in their own window, with a notification when someone needs you."
        actions={
          <>
            {release ? (
              <>
                <div className="site-ctas">
                  <a className={siteButton("marker")} href="/api/desktop/download">
                    <WindowsLogo size={17} />
                    Download for Windows
                  </a>
                </div>
                <p className="site-hero-note">Version {release.version}. For Windows 10 and 11, 64-bit.</p>
              </>
            ) : (
              <>
                <p className="site-win-soon">The Windows app is almost ready. The download will appear here.</p>
                <div className="site-ctas">
                  <Link className={siteButton("marker")} href="/overview">
                    Open IFlow in your browser
                  </Link>
                </div>
              </>
            )}
            <p className="site-hero-note site-win-next">
              <b>Mac and Linux versions are coming soon.</b>
            </p>
          </>
        }
      >
        <div className="site-win" aria-hidden="true">
          <div className="site-win-bar">
            <span>IFlow</span>
            <i />
            <i />
            <i />
          </div>
          <Sketch name="board" draw className="site-win-art" />
          <div className="site-win-toast">
            <b>Meera mentioned you</b>
            <span>WEB-42: can you check the checkout page before lunch?</span>
          </div>
        </div>
      </PageHead>

      <div className="site-desk">
        <section className="site-band" aria-labelledby="download-why">
          <div className="site-wrap">
            <h2 className="site-d2" id="download-why">
              What the app adds
            </h2>
            <ul className="site-hair-grid">
              {POINTS.map((p) => (
                <li key={p.title}>
                  <p.icon size={20} aria-hidden="true" />
                  <h3>{p.title}</h3>
                  <p>{p.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="site-band site-flush-top" aria-labelledby="download-how">
          <div className="site-wrap site-faq">
            <div>
              <h2 className="site-d2" id="download-how">
                Install it
              </h2>
              <p className="site-lead site-win-gap">It takes a minute, and you don’t need to be an administrator of your PC.</p>
            </div>
            <div>
              <ol className="site-win-steps">
                <li>
                  <h3>Download and open the file</h3>
                  <p>Its name starts with IFlow and ends in setup.exe.</p>
                </li>
                <li>
                  <h3>If Windows shows a blue warning</h3>
                  <p>
                    Windows warns about apps it hasn’t seen often. If you downloaded the file from this page, choose
                    “More info”, then “Run anyway”.
                  </p>
                </li>
                <li>
                  <h3>Sign in</h3>
                  <p>Use the same email and password as on the website.</p>
                </li>
              </ol>
              <p className="site-roadmap">
                <b>On a Mac or Linux?</b> Those versions are coming soon. Until then, open IFlow in Chrome or Edge and choose
                “Install” from the browser’s menu. On a phone, choose “Add to Home Screen”.
              </p>
            </div>
          </div>
        </section>

        <CtaSlab
          title="New to IFlow?"
          sub="Create a workspace first, then sign in with the app."
          primary={{ label: "Get started free", href: "/signup" }}
          secondary={{ label: "See what’s new", href: "/whats-new" }}
        />
      </div>
    </>
  );
}
