/**
 * Static recreations of real IFlow screens (DESIGN §5.6, §5.8): the board, a Page Tracker
 * page, a meeting with Meet attendance, and a wiki page. Each returns the frame body only,
 * so the same view fills the sticky story stage, the inline phone visuals and the large
 * Product page spreads. Labels match the app (statuses, workstreams, severities, roles).
 *
 * data-anchor marks the elements the Product page's annotations point at (site.css turns
 * them into CSS anchors inside .site-spread-visual only).
 */
import { Video } from "lucide-react";
import { Avatar, Avatars, PEOPLE, Pill, Ring, Tag, type PillTone, type TagKind, type Who } from "./atoms";

function BoardCard({
  id,
  title,
  tag,
  who,
  due,
  progress,
  focus,
  anchor,
}: {
  id: string;
  title: string;
  tag: TagKind;
  who: Who[];
  due?: string;
  progress?: number;
  focus?: boolean;
  anchor?: string;
}) {
  return (
    <div className={focus ? "site-bcard is-focus" : "site-bcard"} data-anchor={anchor}>
      <span className="site-mono">{id}</span>
      <p>{title}</p>
      {progress !== undefined && (
        <div className="site-pbar">
          <i style={{ width: `${progress}%` }} />
        </div>
      )}
      <div className="site-bcard-f">
        <Tag kind={tag} />
        {due && <span className="site-due">{due}</span>}
        <Avatars who={who} />
      </div>
    </div>
  );
}

export function BoardView() {
  return (
    <div className="site-frame-body site-board">
      <div className="site-board-head">
        <b>Engineering</b>
        <span>Kanban board</span>
      </div>
      <div className="site-cols">
        <div className="site-col">
          <div className="site-col-h">
            <Ring kind="todo" />
            To Do<em>2</em>
          </div>
          <BoardCard id="WEB-41" title="Pricing page copy" tag="content" who={["AK"]} anchor="board-todo" />
          <BoardCard id="WEB-44" title="Invite flow emails" tag="feat" who={["DV"]} />
        </div>
        <div className="site-col">
          <div className="site-col-h">
            <Ring kind="prog" />
            In Progress
            <em className="site-over" title="WIP limit 3">
              3/3
            </em>
          </div>
          <BoardCard focus id="WEB-38" title="Checkout · payment step" progress={60} tag="feat" due="Thu" who={["RS", "MJ"]} />
          <BoardCard id="WEB-36" title="Fix Safari date picker" tag="bug" who={["RS"]} />
          <BoardCard id="WEB-40" title="Coupon field states" tag="design" who={["AK"]} />
        </div>
        <div className="site-col">
          <div className="site-col-h">
            <Ring kind="rev" />
            In Review<em>1</em>
          </div>
          <BoardCard id="WEB-33" title="Onboarding checklist" progress={90} tag="design" who={["DV"]} />
        </div>
        <div className="site-col">
          <div className="site-col-h">
            <Ring kind="done" />
            Shipped<em>2</em>
          </div>
          <BoardCard id="WEB-29" title="Team wiki templates" tag="content" who={["RS"]} />
          <BoardCard id="WEB-27" title="Audit log export" tag="feat" who={["AK"]} anchor="board-shipped" />
        </div>
      </div>
      <div className="site-bubble">
        <Avatar who="RS" />
        <div>
          <b>Rahul</b> <span className="site-t">on WEB-38, 2 min ago</span>
          <br />
          Payment step is ready. <span className="site-mention">@Meera</span> can you run the card tests before Thursday’s release?
        </div>
      </div>
    </div>
  );
}

const PAGES: { name: string; dot: "ok" | "warn" | "idle"; sel?: boolean }[] = [
  { name: "Home", dot: "ok" },
  { name: "Pricing", dot: "ok" },
  { name: "Checkout · payment step", dot: "warn", sel: true },
  { name: "Account settings", dot: "warn" },
  { name: "Order history", dot: "idle" },
  { name: "Help centre", dot: "idle" },
];

const STAGES: { name: string; owner: Who; reviewer: Who; status: [PillTone, string]; anchor?: string }[] = [
  { name: "Design", owner: "AK", reviewer: "DV", status: ["ok", "Approved"] },
  { name: "Development", owner: "RS", reviewer: "AK", status: ["indigo", "Ready for review"], anchor: "tracker-review" },
  { name: "Testing", owner: "MJ", reviewer: "DV", status: ["bad", "Blocked"] },
];

/** The page's change history, newest first. */
const HISTORY: { who: Who; what: React.ReactNode; when: string }[] = [
  { who: "MJ", what: <>logged a Critical bug: Total ignores coupon</>, when: "12 min ago" },
  { who: "RS", what: <>set Development to Ready for review</>, when: "40 min ago" },
  { who: "DV", what: <>approved Design</>, when: "2 hours ago" },
  { who: "MJ", what: <>added 6 test cases</>, when: "Yesterday" },
];

export function TrackerView() {
  return (
    <div className="site-frame-body">
      <div className="site-pt">
        <div className="site-pt-list">
          <p>Pages</p>
          {PAGES.map((p) => (
            <div key={p.name} className={p.sel ? "site-pt-item is-sel" : "site-pt-item"}>
              <span className={p.dot === "idle" ? "site-dot" : `site-dot site-dot-${p.dot}`} />
              <span className="site-pt-label">{p.name}</span>
            </div>
          ))}
        </div>
        <div className="site-pt-detail">
          <div className="site-pt-title">
            <b>Checkout · payment step</b>
            <Pill tone="warn">In progress</Pill>
          </div>
          <div className="site-pt-rows">
            <div className="site-pt-row site-pt-row-h">
              <span>Stage</span>
              <span>Owner</span>
              <span>Reviewer</span>
              <span>Status</span>
            </div>
            {STAGES.map((s) => (
              <div key={s.name} className="site-pt-row">
                <span className="site-stage-name">{s.name}</span>
                <span className="site-pt-who">
                  <Avatar who={s.owner} title={`Owner: ${PEOPLE[s.owner].name}`} />
                </span>
                <span className="site-pt-who">
                  <Avatar who={s.reviewer} title={`Reviewer: ${PEOPLE[s.reviewer].name}`} />
                </span>
                <Pill tone={s.status[0]} anchor={s.anchor}>
                  {s.status[1]}
                </Pill>
              </div>
            ))}
          </div>
          <div className="site-pt-sub">
            <div className="site-pt-box">
              <h5>
                Test cases <b className="site-num">18 / 24</b>
              </h5>
              <div className="site-bar">
                <i style={{ width: "75%" }} />
              </div>
              <p className="site-caption">18 pass, 2 fail, 4 not run</p>
            </div>
            <div className="site-pt-box" data-anchor="tracker-bugs">
              <h5>
                Bugs <b>2 open</b>
              </h5>
              <div className="site-bug">
                <span className="site-sev">High</span>
                <span>Card error hidden on Safari</span>
              </div>
              <div className="site-bug">
                <span className="site-sev">Critical</span>
                <span>Total ignores coupon</span>
              </div>
            </div>
          </div>
          <div className="site-pt-box site-pt-history">
            <h5>History</h5>
            <ul>
              {HISTORY.map((h) => (
                <li key={h.when}>
                  <Avatar who={h.who} />
                  <span className="site-grow">
                    <b>{PEOPLE[h.who].name}</b> {h.what}
                  </span>
                  <span className="site-t">{h.when}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MeetingView() {
  return (
    <div className="site-frame-body site-mt">
      <div className="site-mt-head" data-anchor="meeting-head">
        <span className="site-mt-ic">
          <Video size={16} aria-hidden="true" />
        </span>
        <div>
          <b>Weekly planning</b>
          <span>Weekly on Tuesday, 10:00 to 10:30, Google Meet</span>
        </div>
        <Pill tone="ok">Synced</Pill>
      </div>
      <div className="site-mt-session">
        <div className="site-mt-s-h">
          <span>
            <b>Tue 9 Dec</b>, 30 min
          </span>
          <span className="site-num">3 of 4 invited joined</span>
        </div>
        <div className="site-mt-p">
          <Avatar who="RS" />
          <span className="site-mt-nm">Rahul</span>
          <span className="site-mt-tm site-num">10:01 to 10:30</span>
        </div>
        <div className="site-mt-p">
          <Avatar who="MJ" />
          <span className="site-mt-nm">Meera</span>
          <span className="site-mt-tm site-num">10:03 to 10:30</span>
        </div>
        <div className="site-mt-p">
          <Avatar who="DV" />
          <span className="site-mt-nm">Dev</span>
          <span className="site-mt-tm site-num">10:00 to 10:24</span>
        </div>
        <div className="site-mt-p" data-anchor="meeting-missed">
          <Avatar who="AK" />
          <span className="site-mt-nm">Anika</span>
          <span className="site-mt-no">Didn’t join</span>
        </div>
      </div>
      <div className="site-mt-session" data-anchor="meeting-earlier">
        <div className="site-mt-s-h">
          <span>
            <b>Tue 2 Dec</b>, 30 min
          </span>
          <span className="site-num">4 of 4 invited joined</span>
        </div>
      </div>
      <div className="site-mt-session">
        <div className="site-mt-s-h">
          <span>
            <b>Tue 25 Nov</b>, 30 min
          </span>
          <span className="site-num">3 of 4 invited joined</span>
        </div>
      </div>
      <div className="site-mt-session">
        <div className="site-mt-s-h">
          <span>
            <b>Tue 18 Nov</b>, 30 min
          </span>
          <span className="site-num">4 of 4 invited joined</span>
        </div>
      </div>
      <p className="site-mt-next">Next: Tue 16 Dec. Invites and the Meet link are already in everyone’s Google Calendar.</p>
    </div>
  );
}

const WIKI_PAGES = ["How we release", "Checkout test plan", "Release notes: v2.4", "API conventions", "Design review checklist", "Onboarding"];

export function WikiView() {
  return (
    <div className="site-frame-body">
      <div className="site-wk-wrap">
        <div className="site-wk-tree">
          <p data-anchor="wiki-tree">Engineering</p>
          {WIKI_PAGES.map((t, i) => (
            <div key={t} className={i === 0 ? "site-pt-item is-sel" : "site-pt-item"}>
              <span className="site-pt-label">{t}</span>
            </div>
          ))}
        </div>
        <div className="site-wk">
          <span className="site-wk-crumb">Engineering</span>
          <h4>How we release</h4>
          <p>We ship on Thursdays. Anything not approved in Page Tracker by Wednesday evening waits for the next release.</p>
          <h5>Release checklist</h5>
          <ol>
            <li>
              Freeze the release branch
              <span className="site-cur" data-c="coral" data-name="Anika" /> on Wednesday
            </li>
            <li>Run the checkout test cases in Page Tracker</li>
            <li>Post the release notes in this wiki</li>
          </ol>
          <pre data-anchor="wiki-code">
            {"git tag v2.4.0 && git push --tags"}
            <span className="site-cur" data-name="Rahul" />
          </pre>
          <blockquote>If a checkout test fails, the release waits for the next Thursday.</blockquote>
          <h5>Rolling back</h5>
          <p>Redeploy the previous tag, then add a line to the release notes saying why.</p>
          <div className="site-live" data-anchor="wiki-live">
            2 people editing, all changes saved
          </div>
        </div>
      </div>
    </div>
  );
}

export type ViewId = "board" | "tracker" | "meeting" | "wiki";

/** Each view with the last crumb its frame shows ("Website relaunch / <b>…</b>"). */
export const VIEWS: Record<ViewId, { crumb: string; View: () => React.JSX.Element }> = {
  board: { crumb: "Engineering board", View: BoardView },
  tracker: { crumb: "Page Tracker", View: TrackerView },
  meeting: { crumb: "Meetings", View: MeetingView },
  wiki: { crumb: "Wiki", View: WikiView },
};
