import type { Metadata } from "next";
import { ArrowRightLeft, BarChart3, BookOpen, Github, KeyRound, Layers, ListTodo, Receipt, ScrollText, SquareKanban, Upload, Users, UsersRound, Video, type LucideIcon } from "lucide-react";
import { CtaSlab } from "@/components/site/CtaSlab";
import { SectionNav } from "@/components/site/ScrollSpy";
import { Slab } from "@/components/site/Slab";
import { Crumb, Frame } from "@/components/site/mini/atoms";
import { PersonView } from "@/components/site/mini/answers";
import { VIEWS } from "@/components/site/mini/views";

export const metadata: Metadata = {
  title: "Product · IFlow",
  description: "Boards, Page Tracker, Meetings, Wiki, People and Reports: everything IFlow does, in one place.",
};

const MORE = [
  { icon: ListTodo, title: "My Tasks", body: "Everything assigned to you across projects, grouped by status, board or due date." },
  { icon: BarChart3, title: "Reports", body: "Throughput, on-time delivery and workload by person and board." },
  { icon: KeyRound, title: "Environments", body: "Project environment variables, encrypted at rest, with separate read and write access." },
  { icon: Receipt, title: "Project Expenses", body: "Log shared team costs and split them between people." },
  { icon: Github, title: "GitHub", body: "Pull requests, branches and commits show on the issues they mention. A merged pull request moves its issue to Done." },
  { icon: UsersRound, title: "Roles", body: "Admins, managers and members, with per-board access for each person and defaults for new people." },
  { icon: Upload, title: "Import from Jira and Trello", body: "Bring issues over with their statuses, people, labels, comments, epics and sub-tasks." },
  { icon: ArrowRightLeft, title: "Move issues between boards", body: "An issue keeps its comments and history, and its old key keeps working in links." },
  { icon: ScrollText, title: "Audit log", body: "Who invited whom, changed roles and access, or connected an integration, with a CSV export." },
];

/**
 * A label pinned beside the large miniature (≥ 1280px only; the points list covers smaller
 * screens). `anchor` names the element in the view that the leader ends on: its data-anchor
 * value (see mini/views.tsx and the anchor list in site.css).
 */
type Annotation = { side: "l" | "r"; anchor: string; text: string };

type Spread = {
  id: string;
  module: string;
  icon: LucideIcon;
  title: string;
  body: string;
  points: string[];
  visual: React.ReactNode;
  annotations: Annotation[];
  slab?: boolean;
};

const projectCrumb = (last: string) => <Crumb trail={["Website relaunch"]} last={last} />;

const SPREADS: Spread[] = [
  {
    id: "boards",
    module: "Boards",
    icon: SquareKanban,
    title: "Kanban and Scrum boards that match your workflow.",
    body: "Create boards per team or project. Name the columns how you like and tell IFlow what each one means, so reports and ‘my open tasks’ stay correct. Run a board as Kanban, or as Scrum with sprints.",
    points: [
      "Priorities, due dates, labels and several assignees per ticket",
      "Sprints planned from a ranked backlog, with story points, burndown and velocity",
      "A list view across boards, with shareable filters, saved filters, bulk edit and CSV export",
      "Epics, sub-tasks and linked issues, with watchers who hear about changes",
      "WIP limits that flag overloaded columns",
      "Drag and drop, quick add and keyboard-friendly panels",
      "Comments with @mentions and screenshots, and the full history of every ticket",
    ],
    visual: (
      <Frame flow avatars={["RS", "MJ", "AK"]} crumb={projectCrumb(VIEWS.board.crumb)}>
        <VIEWS.board.View />
      </Frame>
    ),
    annotations: [
      { side: "l", anchor: "board-todo", text: "Priorities, due dates, labels and several assignees per ticket" },
      { side: "r", anchor: "board-shipped", text: "Comments with @mentions and screenshots on every ticket" },
    ],
  },
  {
    id: "page-tracker",
    module: "Page Tracker",
    icon: Layers,
    title: "Track delivery page by page, with sign-off.",
    body: "Break a website or app into pages. Each page has design, development and testing work with an owner and a reviewer, plus the test cases and bugs that decide whether it can ship.",
    points: [
      "Reviews and approvals at every stage",
      "Test cases with pass/fail, and bugs that block completion",
      "Mirrored to board tickets so nothing is tracked twice",
      "A full audit trail of who changed what",
    ],
    visual: (
      <Frame flow avatars={["AK", "RS", "MJ"]} crumb={projectCrumb(VIEWS.tracker.crumb)}>
        <VIEWS.tracker.View />
      </Frame>
    ),
    annotations: [
      { side: "r", anchor: "tracker-review", text: "Reviews and approvals at every stage" },
      { side: "r", anchor: "tracker-bugs", text: "Test cases with pass/fail, and bugs that block completion" },
    ],
    slab: true,
  },
  {
    id: "meetings",
    module: "Meetings",
    icon: Video,
    title: "Schedule, run and remember meetings.",
    body: "Connect your workspace’s Google account once. Meetings created in IFlow go to everyone’s Google Calendar with a Meet link, and attendance comes back from Google Meet.",
    points: ["One-off and recurring meetings", "Move or cancel a single occurrence", "Who joined, when, and who didn’t"],
    visual: (
      <Frame flow avatars={["RS", "MJ", "DV"]} crumb={projectCrumb(VIEWS.meeting.crumb)}>
        <VIEWS.meeting.View />
      </Frame>
    ),
    annotations: [
      { side: "l", anchor: "meeting-head", text: "One-off and recurring meetings" },
      { side: "r", anchor: "meeting-missed", text: "Who joined, when, and who didn’t" },
      { side: "l", anchor: "meeting-earlier", text: "Move or cancel a single occurrence" },
    ],
  },
  {
    id: "wiki",
    module: "Wiki",
    icon: BookOpen,
    title: "A wiki the team keeps current.",
    body: "Write specs, onboarding guides and checklists together in real time. Each project has its own space, so docs sit next to the work they describe.",
    points: ["Live collaborative editing", "Headings, lists, quotes and code blocks", "Organised by project"],
    visual: (
      <Frame flow avatars={["AK", "RS"]} crumb={projectCrumb(VIEWS.wiki.crumb)}>
        <VIEWS.wiki.View />
      </Frame>
    ),
    annotations: [
      { side: "l", anchor: "wiki-tree", text: "Organised by project" },
      { side: "r", anchor: "wiki-live", text: "Live collaborative editing" },
      { side: "r", anchor: "wiki-code", text: "Headings, lists, quotes and code blocks" },
    ],
  },
  {
    id: "people",
    module: "People",
    icon: Users,
    title: "See workload before it becomes a problem.",
    body: "Profiles show what each person has open, what they finished this month and how often they deliver on time, so leads can rebalance work early.",
    points: ["Open and completed work per person", "On-time delivery rate", "Activity heatmap and presence"],
    visual: (
      <Frame flow crumb={<Crumb trail={["People"]} last="Meera Joshi" />}>
        <PersonView />
      </Frame>
    ),
    annotations: [
      { side: "l", anchor: "person-open", text: "Open and completed work per person" },
      { side: "r", anchor: "person-ontime", text: "On-time delivery rate" },
      { side: "l", anchor: "person-heat", text: "Activity heatmap and presence" },
    ],
  },
];

function SpreadContent({ s }: { s: Spread }) {
  const Icon = s.icon;
  return (
    <>
      <div className="site-spread-head">
        <div>
          <p className="site-module">
            <Icon size={15} aria-hidden="true" />
            {s.module}
          </p>
          <h2 className="site-d2" id={`${s.id}-title`}>
            {s.title}
          </h2>
        </div>
        <div>
          <p className="site-spread-body">{s.body}</p>
          <ul className="site-facts">
            {s.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="site-spread-stage" aria-hidden="true">
        <div className="site-spread-visual">
          {s.visual}
          {s.annotations.map((a) => (
            <span
              key={a.text}
              className={`site-annot site-annot-${a.side}`}
              style={{ "--anchor": `--site-a-${a.anchor}` } as React.CSSProperties}
            >
              <span className="site-annot-text">{a.text}</span>
              <span className="site-annot-line" />
              <span className="site-annot-dot" />
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

export default function FeaturesPage() {
  return (
    <>
      <section className="site-page-head" aria-labelledby="features-title">
        <div className="site-wrap">
          <h1 className="site-d1 site-page-title site-features-title" id="features-title">
            Everything your team needs to ship, in one workspace.
          </h1>
          <p className="site-lead">
            IFlow combines the planning of a tracker, the conversation of a chat app and the memory of a wiki, around the
            way agencies and product teams actually deliver work: page by page.
          </p>
        </div>
      </section>

      <SectionNav
        label="Product sections"
        items={[...SPREADS.map((s) => ({ id: s.id, label: s.module })), { id: "more", label: "And more" }]}
      />

      {SPREADS.map((s) =>
        s.slab ? (
          <section key={s.id} id={s.id} className="site-spread-slab" aria-labelledby={`${s.id}-title`}>
            <Slab ribbon="cta" id="tracker">
              <div className="site-spread-slab-in">
                <SpreadContent s={s} />
              </div>
            </Slab>
          </section>
        ) : (
          <section key={s.id} id={s.id} className="site-spread" aria-labelledby={`${s.id}-title`}>
            <div className="site-wrap">
              <SpreadContent s={s} />
            </div>
          </section>
        ),
      )}

      <section id="more" className="site-band" aria-labelledby="more-title">
        <div className="site-wrap">
          <h2 className="site-d2" id="more-title">
            The small things that save hours.
          </h2>
          <ul className="site-hair-grid">
            {MORE.map((m) => (
              <li key={m.title}>
                <m.icon size={20} aria-hidden="true" />
                <h3>{m.title}</h3>
                <p>{m.body}</p>
              </li>
            ))}
          </ul>
          <p className="site-roadmap">
            <b>On the roadmap:</b> Slack-style huddles and SSO.
          </p>
        </div>
      </section>

      <CtaSlab />
    </>
  );
}
