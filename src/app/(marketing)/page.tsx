import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, CalendarCheck2, KanbanSquare, MessagesSquare, ShieldCheck, Users } from "lucide-react";
import { buttonStyles } from "@/components/ui/styles";
import { ProductMock } from "@/components/marketing/ProductMock";
import { CtaBand, FeatureRow, SectionHeading } from "@/components/marketing/blocks";
import { MeetingsVisual, PageTrackerVisual, UpdatesVisual, WikiVisual } from "@/components/marketing/visuals";
import { FAQ } from "@/lib/marketing/content";

export const metadata: Metadata = {
  title: "IFlow: plan the work, track every page to done",
  description:
    "Boards, page-by-page delivery tracking, meetings and a team wiki in one workspace. Built for product and agency teams of 10 to 500.",
};

const PILLARS = [
  { icon: KanbanSquare, title: "Plan", body: "Boards, priorities, due dates and WIP limits. Everyone sees what's next." },
  { icon: MessagesSquare, title: "Talk", body: "Comments, @mentions and notifications on the work itself, not in a side channel." },
  { icon: CalendarCheck2, title: "Meet", body: "Google Calendar sync with Meet attendance for every recurring meeting." },
  { icon: BookOpen, title: "Write", body: "A wiki the whole team edits together, live, next to the work it describes." },
];

const SPLIT = [
  { tool: "A ticket tracker", what: "for tasks and sprints", ours: "Boards, My Tasks, Reports" },
  { tool: "A chat app", what: "to ask who's doing what", ours: "Comments, mentions, notifications" },
  { tool: "A docs tool", what: "for specs and how-tos", ours: "Live team wiki" },
  { tool: "A spreadsheet", what: "to track pages and QA", ours: "Page Tracker with reviews and test cases" },
];

export default function HomePage() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          className="absolute inset-0 -z-10 opacity-70"
          style={{
            backgroundImage:
              "linear-gradient(hsl(var(--surface-border)) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--surface-border)) 1px, transparent 1px)",
            backgroundSize: "64px 64px",
            maskImage: "radial-gradient(ellipse at top, black 20%, transparent 70%)",
            WebkitMaskImage: "radial-gradient(ellipse at top, black 20%, transparent 70%)",
          }}
        />
        <div className="max-w-6xl mx-auto px-5 pt-20 sm:pt-28 pb-16 text-center">
          <Link
            href="/features#page-tracker"
            className="inline-flex items-center gap-2 h-8 pl-1.5 pr-3 rounded-full border border-surface-border bg-surface-elevated text-[12.5px] text-muted-foreground hover:text-foreground transition-colors"
          >
            <span className="px-2 h-5 inline-flex items-center rounded-full bg-primary/10 text-primary font-semibold text-[11.5px]">New</span>
            Page Tracker: design, build and test every page with sign-off
            <ArrowRight size={13} />
          </Link>
          <h1 className="text-display text-[52px] sm:text-[76px] lg:text-[88px] mt-8 max-w-4xl mx-auto">
            Plan the work.
            <br />
            <em className="text-muted-foreground">Ship every page.</em>
          </h1>
          <p className="text-[17px] sm:text-[19px] text-muted-foreground mt-6 max-w-2xl mx-auto leading-relaxed">
            IFlow puts your boards, delivery tracking, meetings and team wiki in one workspace, so nobody has to ask
            &ldquo;where are we on this?&rdquo; again.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Link href="/signup" className={buttonStyles("primary", "lg", "px-6 h-11 text-[15px]")}>
              Get started free
            </Link>
            <Link href="/contact" className={buttonStyles("secondary", "lg", "px-6 h-11 text-[15px]")}>
              Book a demo
            </Link>
          </div>
          <p className="text-[12.5px] text-muted-foreground mt-4">Free for up to 10 people · 14-day trial of Team · No card needed</p>
        </div>
        <div className="max-w-6xl mx-auto px-5 pb-20">
          <ProductMock />
        </div>
      </section>

      {/* Pillars */}
      <section className="border-y border-surface-border bg-surface-base">
        <div className="max-w-6xl mx-auto px-5 py-16 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((p) => (
            <div key={p.title}>
              <p.icon size={20} className="text-primary" />
              <h3 className="text-[17px] font-semibold mt-4">{p.title}</h3>
              <p className="text-[14px] text-muted-foreground mt-1.5 leading-relaxed">{p.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Feature rows */}
      <div className="max-w-6xl mx-auto px-5 py-24 space-y-28">
        <FeatureRow
          eyebrow="Page Tracker"
          title="Know exactly where every page stands."
          body="Each page moves through design, development and testing with a named owner and a reviewer at every step. Bugs and test cases live on the page, so 'done' means done."
          points={["Review and sign-off at each stage", "Test cases and bugs that block release", "Linked to board tickets automatically"]}
          visual={<PageTrackerVisual />}
        />
        <FeatureRow
          flip
          eyebrow="Updates"
          title="Conversations that stay with the work."
          body="Ask, answer and decide on the ticket itself. Mentions reach the right person, and the history is there when someone new picks it up."
          points={["@mentions and in-app notifications", "Activity history on every ticket", "Image attachments and comments"]}
          visual={<UpdatesVisual />}
        />
        <FeatureRow
          eyebrow="Meetings"
          title="Meetings with a memory."
          body="Schedule in IFlow and the invite, Meet link and updates go out through Google Calendar. Attendance comes back from Google Meet, so you can see who joined and who missed it."
          points={["Events and Meet links created in Google Calendar", "Recurring series with per-occurrence changes", "Attendance from Google Meet"]}
          visual={<MeetingsVisual />}
        />
        <FeatureRow
          flip
          eyebrow="Wiki"
          title="Write it down, together."
          body="Specs, onboarding notes and release checklists in a wiki the whole team edits at the same time, right next to the projects they describe."
          points={["Live collaborative editing", "One wiki per project", "Headings, lists, quotes and code blocks"]}
          visual={<WikiVisual />}
        />
      </div>

      {/* One place */}
      <section className="border-y border-surface-border bg-surface-base">
        <div className="max-w-6xl mx-auto px-5 py-20 grid gap-12 lg:grid-cols-[1fr_1.2fr] items-center">
          <SectionHeading
            eyebrow="One workspace"
            title="Stop stitching four tools together."
            intro="Most teams run a tracker, a chat app, a docs tool and a spreadsheet, then spend their day copying status between them. IFlow keeps it in one place."
          />
          <div className="rounded-2xl border border-surface-border bg-surface-elevated divide-y divide-surface-border">
            {SPLIT.map((s) => (
              <div key={s.tool} className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-5 py-4 text-[14px]">
                <div>
                  <div className="font-medium">{s.tool}</div>
                  <div className="text-[12.5px] text-muted-foreground">{s.what}</div>
                </div>
                <ArrowRight size={16} className="text-muted-foreground" />
                <div className="font-medium text-primary">{s.ours}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Built for companies */}
      <section className="max-w-6xl mx-auto px-5 py-24">
        <SectionHeading center eyebrow="Built for companies" title="Ready for a team of 50 on day one." />
        <div className="mt-14 grid gap-6 sm:grid-cols-3">
          {[
            { icon: Users, title: "Invite by email", body: "Admins invite people in bulk, set roles (Admin, Manager, Member) and see every seat in use." },
            { icon: ShieldCheck, title: "Your data stays yours", body: "Every workspace is separated in the app and in the database itself. Admin actions are recorded in an audit log." },
            { icon: KanbanSquare, title: "Your workflow", body: "Name columns your way and tell IFlow what each one means, so reports stay right when 'Done' becomes 'Shipped'." },
          ].map((c) => (
            <div key={c.title} className="rounded-2xl border border-surface-border bg-surface-elevated p-6">
              <c.icon size={20} className="text-primary" />
              <h3 className="text-[16px] font-semibold mt-4">{c.title}</h3>
              <p className="text-[14px] text-muted-foreground mt-2 leading-relaxed">{c.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-3xl mx-auto px-5 pb-8">
        <SectionHeading center title="Questions teams ask us" />
        <div className="mt-10 divide-y divide-surface-border border-y border-surface-border">
          {FAQ.map((f) => (
            <details key={f.q} className="group py-5">
              <summary className="flex items-center justify-between cursor-pointer list-none text-[15.5px] font-medium">
                {f.q}
                <span className="text-muted-foreground transition-transform group-open:rotate-45 text-[20px] leading-none">+</span>
              </summary>
              <p className="text-[14.5px] text-muted-foreground mt-3 leading-relaxed">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <CtaBand />
    </>
  );
}
