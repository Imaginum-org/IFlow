/**
 * Atoms for the product miniatures (DESIGN §5.6). Server-safe and decorative: every
 * miniature sits inside an aria-hidden container and the page text carries the meaning.
 *
 * People and data are fictional and stay the same across the site: Anika (design),
 * Rahul (development), Meera Joshi (testing), Dev (lead and reviewer).
 */
import { FrameLogo } from "../Brand";

export const PEOPLE = {
  AK: { name: "Anika", c: "coral" },
  RS: { name: "Rahul", c: "indigo" },
  MJ: { name: "Meera", c: "green" },
  DV: { name: "Dev", c: "plum" },
} as const;
export type Who = keyof typeof PEOPLE;

export function Avatar({ who, size, title }: { who: Who; size?: "lg"; title?: string }) {
  return (
    <span className={size === "lg" ? "site-av site-av-lg" : "site-av"} data-c={PEOPLE[who].c} title={title}>
      {who}
    </span>
  );
}

export function Avatars({ who }: { who: Who[] }) {
  return (
    <span className="site-avs">
      {who.map((w) => (
        <Avatar key={w} who={w} />
      ))}
    </span>
  );
}

export type PillTone = "ok" | "warn" | "bad" | "indigo" | "plain";
export function Pill({ tone, anchor, children }: { tone: PillTone; anchor?: string; children: React.ReactNode }) {
  return (
    <span className={`site-pill site-pill-${tone}`} data-anchor={anchor}>
      {children}
    </span>
  );
}

export type TagKind = "feat" | "bug" | "content" | "design";
const TAG_LABEL: Record<TagKind, string> = { feat: "Feature", bug: "Bug", content: "Content", design: "Design" };
export function Tag({ kind }: { kind: TagKind }) {
  return <span className={`site-tag site-tag-${kind}`}>{TAG_LABEL[kind]}</span>;
}

/** Column meaning: todo = dashed grey, in progress = half, in review = three quarters, done = solid. */
export function Ring({ kind }: { kind: "todo" | "prog" | "rev" | "done" }) {
  return <span className={`site-ring site-ring-${kind}`} />;
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <span className="site-kbd">{children}</span>;
}

/** "Website relaunch / <b>Page Tracker</b>" */
export function Crumb({ trail = [], last }: { trail?: string[]; last: string }) {
  return (
    <>
      {trail.map((t) => `${t} / `)}
      <b>{last}</b>
    </>
  );
}

/** White product frame: 44px title bar (logo, breadcrumb, optional avatars) above the view. */
export function Frame({
  crumb,
  avatars,
  flow,
  decorative,
  className,
  children,
}: {
  crumb: React.ReactNode;
  avatars?: Who[];
  /** Normal document flow (inline visuals, spreads) instead of a fixed-height stage. */
  flow?: boolean;
  /** Hide the whole frame, title bar included, from assistive tech. */
  decorative?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const cls = ["site-frame", flow && "site-frame-flow", className].filter(Boolean).join(" ");
  return (
    <div className={cls} aria-hidden={decorative || undefined}>
      <div className="site-frame-bar">
        <FrameLogo />
        <span className="site-crumbs">{crumb}</span>
        {avatars && <Avatars who={avatars} />}
      </div>
      {children}
    </div>
  );
}

/** Activity heatmap levels: one digit (0 to 3) per cell. */
export function Heat({ levels, className }: { levels: string; className?: string }) {
  return (
    <div className={className ? `site-heat ${className}` : "site-heat"}>
      {Array.from(levels, (l, i) => (
        <i key={i} data-l={l === "0" ? undefined : l} />
      ))}
    </div>
  );
}

const HEAT_ROW_A = "01201320112302103210233102";
const HEAT_ROW_B = "10210231021013201203102130";
/** Two rows of 26 weeks, as in the hero's person card. */
export const HEAT_HERO = HEAT_ROW_A + HEAT_ROW_B;
/** The same weeks in the other order, for the ⌘K People panel. */
export const HEAT_PANEL = HEAT_ROW_B + HEAT_ROW_A;
/** 7 days × 26 weeks (column-major), a fixed pattern so server and client agree. */
export const HEAT_FULL = Array.from({ length: 26 * 7 }, (_, i) => {
  const week = Math.floor(i / 7);
  const day = i % 7;
  const h = (week * 37 + day * 101 + week * day * 11 + week * week * 5) % 17;
  if (day === 0 || day === 6) return h < 14 ? "0" : "1"; // weekends stay quiet
  return h < 4 ? "0" : h < 9 ? "1" : h < 13 ? "2" : "3";
}).join("");
