import Link from "next/link";
import { Mark, Marked, Sketch, type ArtName } from "@/components/sketch";
import { BookOpen, Layers, Mail, ScrollText, ShieldCheck, SquareKanban, Video, type LucideIcon } from "lucide-react";
import { HeroSearchDemo } from "@/components/site/HeroSearchDemo";
import { LayersDiagram } from "@/components/site/LayersDiagram";
import { PriceStrip } from "@/components/site/PriceStrip";
import { ShortcutTabs } from "@/components/site/ShortcutTabs";
import { Slab } from "@/components/site/Slab";
import { StoryStage } from "@/components/site/StoryStage";
import { Faq } from "@/components/site/Faq";
import { CtaSlab } from "@/components/site/CtaSlab";
import { siteButton } from "@/components/site/button";
import { SHORTCUTS } from "@/components/site/shortcuts";
import { Pill } from "@/components/site/mini/atoms";
import { IssueAnswer, PersonAnswer, TrackerAnswer, WikiAnswer } from "@/components/site/mini/answers";
import { SHORTCUT_PANELS } from "@/components/site/mini/panels";
import { ProductVideo } from "@/components/site/ProductVideo";
import { TryBoard } from "@/components/site/TryBoard";
import type { VideoId } from "@/components/site/videos";
import { PLANS } from "@/lib/marketing/content";
import { TRIAL_DAYS } from "@/lib/signup-mode";

const SWAP: { was: string; now: string; art: ArtName }[] = [
  { was: "The ticket tracker", now: "Boards, sprints, My Tasks and Reports", art: "board" },
  { was: "The chat app", now: "Channels, direct messages and mentions, next to the work", art: "chat" },
  { was: "The docs tool", now: "Docs you write together, with Google and Word files beside them", art: "docs" },
  { was: "The QA spreadsheet", now: "Page Tracker, with reviews and test cases", art: "chart" },
];

const CHAPTERS: { id: VideoId; module: string; icon: LucideIcon; q: string; a: React.ReactNode; facts: string[] }[] = [
  {
    id: "board",
    module: "Boards",
    icon: SquareKanban,
    q: "Who has the payment step?",
    a: (
      <>
        Rahul, due Thursday. It just moved to <Pill tone="petrol">In Review</Pill> on the Engineering board, and a comment on
        the issue asks Meera to run the card tests.
      </>
    ),
    facts: [
      "Priorities, due dates, labels and several assignees per ticket",
      "WIP limits that flag overloaded columns",
      "Name columns your way, and reports still know what “done” means",
    ],
  },
  {
    id: "tracker",
    module: "Page Tracker",
    icon: Layers,
    q: "Can the checkout page ship?",
    a: (
      <>
        Not yet. Design is <Pill tone="ok">Done</Pill>, development is <Pill tone="petrol">In review</Pill> until Dev
        approves it, and testing is still <Pill tone="warn">In progress</Pill>.
      </>
    ),
    facts: [
      "Design, development and testing, each with an owner and a reviewer",
      "Test cases with pass or fail, and bugs that block completion",
      "Mirrored to board tickets, with a full history of who changed what",
    ],
  },
  {
    id: "meeting",
    module: "Meetings",
    icon: Video,
    q: "Who made it to weekly planning?",
    a: "Rahul, Meera and Dev joined. Anika didn’t. IFlow took the attendance from Google Meet, so nobody had to.",
    facts: [
      "Invites and Meet links go out through Google Calendar",
      "One-off and recurring meetings, and you can move or cancel a single date",
      "Who joined and when, read from Google Meet",
    ],
  },
  {
    id: "wiki",
    module: "Wiki",
    icon: BookOpen,
    q: "Where’s the release checklist?",
    a: "In the Engineering wiki. Anika and Rahul are editing it right now, and everyone sees each change as it’s typed.",
    facts: ["Live collaborative editing", "One wiki per project, next to the work it describes", "Headings, lists, quotes and code blocks"],
  },
];

const COMPANY: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Mail,
    title: "Invite by email",
    body: "Admins invite people in bulk, set roles (Admin, Manager, Member) and see every seat in use.",
  },
  { icon: ShieldCheck, title: "Your data stays yours", body: "Every workspace is separated in the app and in the database itself." },
  {
    icon: ScrollText,
    title: "An audit log of admin actions",
    body: "Invites, joins, role and access changes are recorded with who did them and when. Admins can open the log and export it as CSV.",
  },
];

const LAYERS = [
  { title: "Every query is scoped to your workspace", body: "The app adds your workspace to every read and write." },
  { title: "New records always land in your workspace", body: "Whatever a request contains, records are stamped with yours." },
  { title: "The database itself refuses cross-company links", body: "PostgreSQL triggers reject them, even if app code had a bug." },
];

/** Everything on the homepage. The signed-in version (welcome-back/page.tsx) shows the workspace card above it. */
export function HomeSections() {
  const freeSeats = PLANS[0].maxPeople;
  return (
    <>
      {/* Hero */}
      <section aria-labelledby="hero-title">
        <Slab>
          <div className="site-hero-grid">
            <Sketch name="plane" draw className="site-hero-art" />
            <div className="site-hero-copy">
              <h1 className="site-d1 site-hero-title" id="hero-title">
                <span className="site-hang">“</span>Where are we
                <br />
                <Marked as="circle">on this?</Marked>”
              </h1>
              <p className="site-hero-lead">
                IFlow keeps your boards, page-by-page delivery tracking, meetings and team wiki in one workspace, so the
                answer is always one search away.
              </p>
              <div className="site-ctas">
                <Link className={siteButton("marker")} href="/signup">
                  Get started free
                </Link>
                <Link className={siteButton("outline-light")} href="/contact">
                  Book a demo
                </Link>
              </div>
              <p className="site-hero-note">
                Free for up to {freeSeats} people. {TRIAL_DAYS}-day Team trial, no card needed.
                <br />
                In your browser, or as <Link href="/download">an app for Windows</Link>.
              </p>
            </div>
            <HeroSearchDemo
              answers={{
                tracker: <TrackerAnswer />,
                wiki: <WikiAnswer />,
                person: <PersonAnswer />,
                issue: <IssueAnswer />,
              }}
            />
          </div>
        </Slab>
      </section>

      <div className="site-desk">
      {/* Four tools, one workspace: each note is a tool you can cross out */}
      <section className="site-band-tight" aria-labelledby="swap-title">
        <div className="site-wrap">
          <h2 className="site-d2 site-swap-title" id="swap-title">
            Most teams stitch four tools together. IFlow is one workspace.
          </h2>
          <ul className="site-swap-grid">
            {SWAP.map((s) => (
              <li key={s.now} className="site-sticky">
                <Sketch name={s.art} />
                <s className="site-sticky-was">
                  {s.was}
                  <Mark name="zigzag" stretch width={2.6} />
                </s>
                <p className="site-sticky-now">{s.now}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Story: four versions of the question */}
      <section className="site-band site-band-story" aria-labelledby="story-title">
        <div className="site-wrap">
          <header className="site-section-head">
            <h2 className="site-d2" id="story-title">
              The answer lives <Marked>with the work.</Marked>
            </h2>
            <p className="site-lead">
              Each part of IFlow answers its own version of the question, so nobody has to chase a status update.
            </p>
          </header>
          <StoryStage
            initial="board"
            chapters={CHAPTERS.map((c) => {
              const Icon = c.icon;
              return (
                <article key={c.id} className="site-chapter" data-chapter={c.id} aria-labelledby={`q-${c.id}`}>
                  <p className="site-module">
                    <Icon size={15} aria-hidden="true" />
                    {c.module}
                  </p>
                  <h3 className="site-d3 site-question" id={`q-${c.id}`}>
                    <span className="site-hang">“</span>
                    {c.q}”
                  </h3>
                  <p className="site-answer">{c.a}</p>
                  <ul className="site-facts">
                    {c.facts.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                  <div className="site-chapter-visual">
                    <ProductVideo id={c.id} />
                  </div>
                </article>
              );
            })}
            stage={
              <div className="site-stage">
                {CHAPTERS.map((c) => (
                  <div key={c.id} className="site-view" data-view={c.id}>
                    <ProductVideo id={c.id} />
                  </div>
                ))}
              </div>
            }
          />
        </div>
      </section>

      {/* Try it: a small working board */}
      <section className="site-band site-flush-top" aria-labelledby="try-title">
        <div className="site-wrap site-try-grid">
          <div>
            <h2 className="site-d2" id="try-title">
              Move a card. The answer changes.
            </h2>
            <p className="site-lead">
              Go on, try it. In IFlow the status is the work itself, so the moment someone moves an issue, everyone who was
              about to ask already knows.
            </p>
          </div>
          <div className="site-try-board">
            <p className="site-note site-try-note" aria-hidden="true">
              pick one up
              <Mark name="down" draw />
            </p>
            <TryBoard />
          </div>
        </div>
      </section>

      {/* ⌘K: everything else */}
      <section className="site-band site-flush-top" aria-labelledby="keys-title">
        <ShortcutTabs
          intro={
            <>
              <h2 className="site-d2" id="keys-title">
                Everything else is one shortcut away.
              </h2>
              <p className="site-lead">
                Press ⌘K, or Ctrl K on Windows, anywhere in IFlow to jump to a page, board or project, or to search
                issues, people, the wiki and the Page Tracker.
              </p>
            </>
          }
          after={
            <ul className="site-goto-m">
              {SHORTCUTS.map((s) => {
                const Icon = s.icon;
                return (
                  <li key={s.id}>
                    <Icon size={18} aria-hidden="true" />
                    <div>
                      <h3>{s.label}</h3>
                      <p>{s.short}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          }
          panels={SHORTCUT_PANELS}
        />
      </section>

      {/* Built for companies */}
      <section className="site-band site-mid site-on-midnight" aria-labelledby="co-title">
        <div className="site-wrap site-co">
          <div>
            <h2 className="site-d2" id="co-title">
              Ready for a team of 50 on day one.
            </h2>
            <ul className="site-co-list">
              {COMPANY.map((c) => {
                const Icon = c.icon;
                return (
                  <li key={c.title}>
                    <span className="site-co-ic" aria-hidden="true">
                      <Icon size={18} />
                    </span>
                    <div>
                      <h3>{c.title}</h3>
                      <p>{c.body}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <LayersDiagram captionId="home-layers-cap" layers={LAYERS} link />
        </div>
      </section>

      {/* Pricing strip */}
      <section className="site-band" aria-labelledby="price-title">
        <div className="site-wrap">
          <div className="site-head-row">
            <h2 className="site-d2" id="price-title">
              Free for small teams.
              <br />
              Then simple pricing, per person.
            </h2>
            <Link className="site-link" href="/pricing">
              Compare plans
            </Link>
          </div>
          <PriceStrip />
        </div>
      </section>

      {/* FAQ */}
      <section className="site-band site-flush-top" aria-labelledby="faq-title">
        <Faq id="faq-title" title="Questions teams ask us" />
      </section>

      <CtaSlab />
      </div>
    </>
  );
}
