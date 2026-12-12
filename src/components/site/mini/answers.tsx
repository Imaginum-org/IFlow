/**
 * The four answer cards the hero's ⌘K demo opens (DESIGN §5.7), plus the Page Tracker card
 * reused by the auth panel and the full-size person card on the Product page.
 * Content is copied from the prototype's .answer blocks.
 */
import { Bug, Layers } from "lucide-react";
import { Avatar, Avatars, HEAT_FULL, HEAT_HERO, Heat, Pill, type PillTone, type Who } from "./atoms";

const WORKSTREAMS: { name: string; who: Who; person: string }[] = [
  { name: "Design", who: "AK", person: "Anika" },
  { name: "Development", who: "RS", person: "Rahul" },
  { name: "Testing", who: "MJ", person: "Meera" },
];

/**
 * "Checkout · payment step" with its three sign-offs. The hero shows testing blocked by two
 * bugs; the auth panel shows the earlier moment, design just approved and testing not started.
 */
export function TrackerAnswer({ moment = "blocked" }: { moment?: "blocked" | "approved" }) {
  const status: [PillTone, string][] =
    moment === "blocked"
      ? [["ok", "Approved"], ["indigo", "Ready for review"], ["bad", "Blocked"]]
      : [["ok", "Approved"], ["indigo", "Ready for review"], ["plain", "Not started"]];
  return (
    <>
      <div className="site-ans-head">
        <Layers size={16} aria-hidden="true" />
        <b>Checkout · payment step</b>
        <Pill tone="warn">In progress</Pill>
      </div>
      <ol className="site-ws">
        {WORKSTREAMS.map((w, i) => (
          <li key={w.name}>
            <span className="site-ws-name">{w.name}</span>
            <span className="site-ws-who">
              <Avatar who={w.who} />
              {w.person}
            </span>
            <span>
              <Pill tone={status[i][0]}>{status[i][1]}</Pill>
            </span>
          </li>
        ))}
      </ol>
      {moment === "blocked" ? (
        <div className="site-ans-foot">
          <span>Test cases</span>
          <span className="site-bar">
            <i style={{ width: "75%" }} />
          </span>
          <b className="site-num">18 of 24 passed</b>
          <span className="site-ans-bad">
            <Bug size={14} aria-hidden="true" />2 open bugs block completion
          </span>
        </div>
      ) : (
        <div className="site-live">Design approved by Dev, 2 hours ago</div>
      )}
    </>
  );
}

export function WikiAnswer() {
  return (
    <div className="site-ans-doc">
      <span className="site-ans-crumb">Wiki / Engineering</span>
      <h4>How we release</h4>
      <div className="site-doc-lines">
        <span>
          1. Freeze the release branch on Wednesday
          <span className="site-cur" data-c="coral" data-name="Anika" />
        </span>
        <span>2. Run the checkout test cases in Page Tracker</span>
        <span>
          3. Post the release notes
          <span className="site-cur" data-name="Rahul" /> in this wiki
        </span>
      </div>
      <div className="site-live">2 people editing, all changes saved</div>
    </div>
  );
}

function PersonHead() {
  return (
    <div className="site-person">
      <Avatar who="MJ" size="lg" />
      <div>
        <b>Meera Joshi</b>
        <span className="site-person-sub">@meera, Development</span>
      </div>
      <span className="site-live">Active now</span>
    </div>
  );
}

function PersonStats() {
  return (
    <div className="site-stats">
      <div data-anchor="person-open">
        <b className="site-num">4</b>
        <span>Open</span>
      </div>
      <div>
        <b className="site-num">15</b>
        <span>Done this month</span>
      </div>
      <div data-anchor="person-ontime">
        <b className="site-num">93%</b>
        <span>On time</span>
      </div>
    </div>
  );
}

export function PersonAnswer() {
  return (
    <>
      <PersonHead />
      <PersonStats />
      <Heat levels={HEAT_HERO} />
    </>
  );
}

/** Meera's profile at full size: presence, workload numbers and 26 weeks of activity. */
export function PersonView() {
  return (
    <div className="site-frame-body site-person-full">
      <PersonHead />
      <PersonStats />
      <div data-anchor="person-heat">
        <Heat levels={HEAT_FULL} />
      </div>
      <div className="site-heat-cap">
        <span>26 weeks ago</span>
        <span>This week</span>
      </div>
    </div>
  );
}

export function IssueAnswer() {
  return (
    <>
      <div className="site-ans-head">
        <span className="site-mono">WEB-36</span>
        <b>Fix Safari date picker</b>
        <Pill tone="warn">In Progress</Pill>
      </div>
      <div className="site-meta">
        <span className="site-tag site-tag-bug">Bug</span>
        <Pill tone="plain">High priority</Pill>
        <Pill tone="plain">Due Thu</Pill>
        <Avatars who={["RS"]} />
      </div>
      <div className="site-comment">
        <Avatar who="RS" />
        <div>
          <b>Rahul</b> <span className="site-t">2 min ago</span>
          <br />
          Fix is up. <span className="site-mention">@Meera</span> can you retest on iPhone before the release?
        </div>
      </div>
    </>
  );
}
