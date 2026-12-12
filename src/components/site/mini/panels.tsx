/**
 * The small screens shown in the homepage's ⌘K tab panels (DESIGN §5.9). Server-rendered and
 * passed into the ShortcutTabs island as props, so they add no client JavaScript.
 */
import { ChevronDown } from "lucide-react";
import type { ShortcutId } from "../shortcuts";
import { Avatar, Crumb, Frame, HEAT_PANEL, Heat, Pill, Ring, type Who } from "./atoms";

function Panel({ crumb, children }: { crumb: React.ReactNode; children: React.ReactNode }) {
  return (
    <Frame crumb={crumb} flow decorative>
      <div className="site-frame-body">{children}</div>
    </Frame>
  );
}

function Tasks() {
  const soon: [Parameters<typeof Ring>[0]["kind"], string, string, string][] = [
    ["prog", "Checkout · payment step", "Engineering", "Thu"],
    ["todo", "Invite flow emails", "Engineering", "Fri"],
    ["rev", "Pricing page copy", "Marketing", "Fri"],
  ];
  const later: [string, string, string][] = [
    ["Order history empty state", "Design", "22 Dec"],
    ["Help centre search", "Engineering", "5 Jan"],
  ];
  return (
    <Panel crumb={<Crumb last="My Tasks" />}>
      <p className="site-mini-h">
        <span>Due this week</span>
        <span>3</span>
      </p>
      <ul className="site-mini-list">
        {soon.map(([ring, t, board, due]) => (
          <li key={t}>
            <Ring kind={ring} />
            <span className="site-grow">{t}</span>
            <span className="site-caption">{board}</span>
            <Pill tone="plain">{due}</Pill>
          </li>
        ))}
      </ul>
      <p className="site-mini-h site-mini-gap">
        <span>Later</span>
        <span>2</span>
      </p>
      <ul className="site-mini-list">
        {later.map(([t, board, due]) => (
          <li key={t}>
            <Ring kind="todo" />
            <span className="site-grow">{t}</span>
            <span className="site-caption">{board}</span>
            <Pill tone="plain">{due}</Pill>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Reviews() {
  const rows: [Who, string, string][] = [
    ["RS", "Checkout · payment step", "Development"],
    ["AK", "Account settings", "Design"],
    ["MJ", "Pricing", "Testing"],
  ];
  return (
    <Panel crumb={<Crumb trail={["Page Tracker"]} last="Reviews" />}>
      <p className="site-mini-h">
        <span>Waiting for you</span>
        <span>3</span>
      </p>
      <ul className="site-mini-list">
        {rows.map(([who, page, stage]) => (
          <li key={page}>
            <Avatar who={who} />
            <span className="site-grow">{page}</span>
            <span className="site-caption">{stage}</span>
            <Pill tone="indigo">Review</Pill>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function People() {
  return (
    <Panel crumb={<Crumb trail={["People"]} last="Meera Joshi" />}>
      <div className="site-person">
        <Avatar who="MJ" size="lg" />
        <div>
          <b>Meera Joshi</b>
          <span className="site-person-sub">@meera, Development</span>
        </div>
        <span className="site-live">Active now</span>
      </div>
      <div className="site-stats">
        <div>
          <b className="site-num">4</b>
          <span>Open</span>
        </div>
        <div>
          <b className="site-num">15</b>
          <span>Done this month</span>
        </div>
        <div>
          <b className="site-num">93%</b>
          <span>On time</span>
        </div>
      </div>
      <Heat levels={HEAT_PANEL} />
    </Panel>
  );
}

function Reports() {
  const rows: [string, number, number][] = [
    ["Rahul", 44, 75],
    ["Meera", 25, 94],
    ["Anika", 56, 38],
    ["Dev", 19, 56],
  ];
  return (
    <Panel crumb={<Crumb last="Reports" />}>
      <div className="site-legend">
        <span>
          <i />
          Open
        </span>
        <span>
          <i />
          Done this month
        </span>
      </div>
      <div className="site-bars">
        {rows.map(([name, open, done]) => (
          <div key={name} className="site-bars-r">
            <span>{name}</span>
            <span className="site-bars-t">
              <i style={{ width: `${open}%` }} />
              <i style={{ width: `${done}%` }} />
            </span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Environments() {
  return (
    <Panel crumb={<Crumb trail={["Environments"]} last="Production" />}>
      <p className="site-mini-h">
        <span>Variables</span>
        <span>Read: Managers. Write: Admins.</span>
      </p>
      <ul className="site-mini-list site-env">
        {["DATABASE_URL", "PAYMENTS_SECRET_KEY", "NEXT_PUBLIC_APP_URL", "SMTP_PASSWORD"].map((k) => (
          <li key={k}>
            <span className="site-grow">{k}</span>
            <span className="site-env-v">••••••••••••</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function GithubTracker() {
  const commits: [string, string, Who][] = [
    ["a41c9e2", "Fix Safari date picker on checkout", "RS"],
    ["7be0d13", "Coupon field: error and disabled states", "AK"],
    ["c2f8a70", "Card tests for the payment step", "MJ"],
    ["19d4b5f", "Release notes v2.4", "DV"],
  ];
  return (
    <Panel crumb={<Crumb last="GitHub Tracker" />}>
      <p className="site-mini-h">
        <span>Recent commits</span>
        <span>main</span>
      </p>
      <ul className="site-mini-list">
        {commits.map(([sha, msg, who]) => (
          <li key={sha}>
            <span className="site-mono site-sha">{sha}</span>
            <span className="site-grow">{msg}</span>
            <Avatar who={who} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Expenses() {
  return (
    <Panel crumb={<Crumb last="Project Expenses" />}>
      <div className="site-split">
        <span>Design tool licences, December</span>
        <span className="site-split-tot site-num">₹3,600</span>
        <span className="site-caption">Split between 4 people</span>
        <span className="site-caption site-num">₹900 each</span>
      </div>
      <ul className="site-mini-list site-mini-gap">
        <li>
          <Avatar who="AK" />
          <span className="site-grow">Anika paid</span>
          <span className="site-num">₹3,600</span>
        </li>
        <li>
          <Avatar who="RS" />
          <span className="site-grow">Rahul owes Anika</span>
          <span className="site-num">₹900</span>
        </li>
        <li>
          <Avatar who="MJ" />
          <span className="site-grow">Meera owes Anika</span>
          <span className="site-num">₹900</span>
        </li>
      </ul>
    </Panel>
  );
}

function Admin() {
  const people: [Who, string, string][] = [
    ["DV", "Dev", "Admin"],
    ["AK", "Anika", "Manager"],
    ["RS", "Rahul", "Member"],
    ["MJ", "Meera", "Member"],
  ];
  return (
    <Panel crumb={<Crumb trail={["Admin"]} last="People" />}>
      <ul className="site-mini-list">
        {people.map(([who, name, role]) => (
          <li key={who}>
            <Avatar who={who} />
            <span className="site-grow">{name}</span>
            <span className="site-select">
              {role}
              <ChevronDown size={12} aria-hidden="true" />
            </span>
          </li>
        ))}
      </ul>
      <p className="site-mini-h site-mini-gap">
        <span>Meera can open</span>
      </p>
      <div className="site-meta">
        <Pill tone="indigo">Engineering</Pill>
        <Pill tone="indigo">Design</Pill>
        <Pill tone="plain">Marketing (no access)</Pill>
      </div>
    </Panel>
  );
}

export const SHORTCUT_PANELS: Record<ShortcutId, React.ReactNode> = {
  tasks: <Tasks />,
  reviews: <Reviews />,
  people: <People />,
  reports: <Reports />,
  env: <Environments />,
  github: <GithubTracker />,
  expenses: <Expenses />,
  admin: <Admin />,
};
