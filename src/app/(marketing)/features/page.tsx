import type { Metadata } from "next";
import { BarChart3, Github, KeyRound, ListTodo, Receipt, UsersRound } from "lucide-react";
import { CtaBand, FeatureRow, SectionHeading } from "@/components/marketing/blocks";
import { ProductMock } from "@/components/marketing/ProductMock";
import { MeetingsVisual, PageTrackerVisual, UpdatesVisual, WikiVisual, WorkloadVisual } from "@/components/marketing/visuals";

export const metadata: Metadata = {
  title: "Product · IFlow",
  description: "Boards, Page Tracker, Meetings, Wiki, People and Reports: everything IFlow does, in one place.",
};

const MORE = [
  { icon: ListTodo, title: "My Tasks", body: "Everything assigned to you across projects, grouped by status, board or due date." },
  { icon: BarChart3, title: "Reports", body: "Throughput, on-time delivery and workload by person and board." },
  { icon: KeyRound, title: "Environments", body: "Project environment variables, encrypted at rest, with separate read and write access." },
  { icon: Receipt, title: "Expenses", body: "Log shared team costs and split them between people." },
  { icon: Github, title: "GitHub overview", body: "Recent commits, contributors and activity for each project's repository." },
  { icon: UsersRound, title: "Roles", body: "Admins, managers and members, with per-board access for each person." },
];

export default function FeaturesPage() {
  return (
    <>
      <section className="max-w-6xl mx-auto px-5 pt-20 pb-12">
        <SectionHeading
          eyebrow="Product"
          title="Everything your team needs to ship, in one workspace."
          intro="IFlow combines the planning of a tracker, the conversation of a chat app and the memory of a wiki, around the way agencies and product teams actually deliver work: page by page."
        />
        <div className="mt-12">
          <ProductMock />
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-5 py-16 space-y-28">
        <FeatureRow
          id="boards"
          eyebrow="Boards"
          title="Kanban boards that match your workflow."
          body="Create boards per team or project. Name the columns how you like and tell IFlow what each one means, so reports and 'my open tasks' stay correct."
          points={[
            "Priorities, due dates, labels and several assignees per ticket",
            "WIP limits that flag overloaded columns",
            "Drag and drop, quick add and keyboard-friendly panels",
            "Activity history and image attachments on every ticket",
          ]}
          visual={<UpdatesVisual />}
        />
        <FeatureRow
          id="page-tracker"
          flip
          eyebrow="Page Tracker"
          title="Track delivery page by page, with sign-off."
          body="Break a website or app into pages. Each page has design, development and testing work with an owner and a reviewer, plus the test cases and bugs that decide whether it can ship."
          points={[
            "Reviews and approvals at every stage",
            "Test cases with pass/fail, and bugs that block completion",
            "Mirrored to board tickets so nothing is tracked twice",
            "A full audit trail of who changed what",
          ]}
          visual={<PageTrackerVisual />}
        />
        <FeatureRow
          id="meetings"
          eyebrow="Meetings"
          title="Schedule, run and remember meetings."
          body="Connect your workspace's Google account once. Meetings created in IFlow go to everyone's Google Calendar with a Meet link, and attendance comes back from Google Meet."
          points={["One-off and recurring meetings", "Move or cancel a single occurrence", "Joined, late and missed, per person"]}
          visual={<MeetingsVisual />}
        />
        <FeatureRow
          id="wiki"
          flip
          eyebrow="Wiki"
          title="A wiki the team keeps current."
          body="Write specs, onboarding guides and checklists together in real time. Each project has its own space, so docs sit next to the work they describe."
          points={["Live collaborative editing", "Headings, lists, quotes and code blocks", "Organised by project"]}
          visual={<WikiVisual />}
        />
        <FeatureRow
          id="people"
          eyebrow="People"
          title="See workload before it becomes a problem."
          body="Profiles show what each person has open, what they finished this month and how often they deliver on time, so leads can rebalance work early."
          points={["Open and completed work per person", "On-time delivery rate", "Activity heatmap and presence"]}
          visual={<WorkloadVisual />}
        />
      </div>

      <section className="border-t border-surface-border bg-surface-base">
        <div className="max-w-6xl mx-auto px-5 py-20">
          <SectionHeading eyebrow="And more" title="The small things that save hours." />
          <div className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {MORE.map((m) => (
              <div key={m.title}>
                <m.icon size={20} className="text-primary" />
                <h3 className="text-[16px] font-semibold mt-3">{m.title}</h3>
                <p className="text-[14px] text-muted-foreground mt-1.5 leading-relaxed">{m.body}</p>
              </div>
            ))}
          </div>
          <p className="mt-14 text-[14px] text-muted-foreground">
            <b className="text-foreground font-medium">On the roadmap:</b> team chat channels and direct messages, Slack-style
            huddles, SSO, and imports from Jira and Trello.
          </p>
        </div>
      </section>

      <CtaBand />
    </>
  );
}
