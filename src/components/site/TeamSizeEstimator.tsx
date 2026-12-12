"use client";

/**
 * Pricing page team-size estimator (DESIGN §5.11). The provider holds one number (people);
 * the estimator card sets it and each plan card's PlanEstimate reads it. It only multiplies
 * prices from PLANS; nothing is fetched or stored. Server render = the default of 40 people.
 */
import Link from "next/link";
import { createContext, useContext, useState } from "react";
import { Check } from "lucide-react";
import { PLANS, formatPrice, type Plan } from "@/lib/marketing/content";

const DEFAULT_PEOPLE = 40;
const MAX_PEOPLE = 5000;

const SizeContext = createContext<{ people: number; setPeople: (n: number) => void }>({
  people: DEFAULT_PEOPLE,
  setPeople: () => {},
});

export function PricingSizeProvider({ children }: { children: React.ReactNode }) {
  const [people, setPeople] = useState(DEFAULT_PEOPLE);
  return <SizeContext.Provider value={{ people, setPeople }}>{children}</SizeContext.Provider>;
}

/** Plan limits in order: [10, 100, 500]. The last plan (no limit) starts above the last of these. */
const LIMITS = PLANS.map((p) => p.maxPeople).filter((m): m is number => m !== null);
const TOP_LIMIT = LIMITS[LIMITS.length - 1];
/** The slider has one equal segment per plan, so small teams get as much travel as big ones. */
const SEGMENTS: [number, number][] = [...LIMITS, TOP_LIMIT * 2].map((max, i, all) => [i === 0 ? 1 : all[i - 1] + 1, max]);
const STEPS_PER_SEGMENT = 250;
const RANGE_MAX = STEPS_PER_SEGMENT * SEGMENTS.length;

const clamp = (n: number) => Math.max(1, Math.min(MAX_PEOPLE, Math.round(n) || 1));
const bandOf = (n: number) => {
  const i = LIMITS.findIndex((max) => n <= max);
  return i === -1 ? SEGMENTS.length - 1 : i;
};
const toPeople = (pos: number) => {
  const i = Math.min(SEGMENTS.length - 1, Math.floor(pos / STEPS_PER_SEGMENT));
  const [a, b] = SEGMENTS[i];
  return Math.round(a + ((pos - i * STEPS_PER_SEGMENT) / STEPS_PER_SEGMENT) * (b - a));
};
const toPos = (n: number) => {
  const i = bandOf(n);
  const [a, b] = SEGMENTS[i];
  return Math.round(i * STEPS_PER_SEGMENT + ((Math.min(n, b) - a) / (b - a)) * STEPS_PER_SEGMENT);
};
const teamOf = (n: number) => (n === 1 ? "1 person" : `${n} people`);

export function TeamSizeEstimator() {
  const { people, setPeople } = useContext(SizeContext);
  const [text, setText] = useState(String(people));
  const [pos, setPos] = useState(() => toPos(people));

  const band = bandOf(people);
  const plan = PLANS[band];
  const team = teamOf(people);
  const upgrade = PLANS.find((p) => p.highlighted) ?? PLANS[1];

  return (
    <div className="site-sizer">
      <label className="site-sizer-label" htmlFor="site-sizer-num">
        How many people will use IFlow?
      </label>
      <div className="site-sizer-row">
        <input
          className="site-sizer-range"
          type="range"
          min={0}
          max={RANGE_MAX}
          step={1}
          value={pos}
          aria-label="Team size"
          aria-valuetext={team}
          aria-describedby="site-sizer-out"
          style={{ "--fill": `${(pos / RANGE_MAX) * 100}%` } as React.CSSProperties}
          onChange={(e) => {
            const v = Number(e.target.value);
            const n = toPeople(v);
            setPos(v);
            setPeople(n);
            setText(String(n));
          }}
        />
        <input
          className="site-sizer-num"
          id="site-sizer-num"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_PEOPLE}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value) {
              const n = clamp(Number(e.target.value));
              setPeople(n);
              setPos(toPos(n));
            }
          }}
          onBlur={() => {
            const n = clamp(Number(text));
            setPeople(n);
            setPos(toPos(n));
            setText(String(n));
          }}
        />
      </div>
      <ol className="site-sizer-bands" aria-hidden="true">
        {PLANS.map((p, i) => (
          <li key={p.id} className={i === band ? "is-on" : undefined}>
            {p.name}
            <span>{p.maxPeople === null ? `${TOP_LIMIT}+` : `${SEGMENTS[i][0]} to ${p.maxPeople}`}</span>
          </li>
        ))}
      </ol>
      <p className="site-sizer-out" id="site-sizer-out" aria-live="polite">
        {plan.maxPeople === null ? (
          <>
            For <b>{team}</b>, {plan.name} pricing is set with you.{" "}
            <Link className="site-link" href={plan.cta.href}>
              Talk to us
            </Link>
          </>
        ) : plan.price ? (
          <>
            <b>{team}</b> on {plan.name}: {formatPrice(plan.price)} × {people} = <b>{formatPrice(plan.price * people)}</b> a month,
            before taxes.
          </>
        ) : (
          <>
            <b>{team}</b> fits the {plan.name} plan. Need Meetings, Reports or reviews in Page Tracker? {upgrade.name} is{" "}
            {formatPrice((upgrade.price ?? 0) * people)} a month.
          </>
        )}
      </p>
    </div>
  );
}

/** The "for N people" line inside one plan card. */
export function PlanEstimate({ id }: { id: Plan["id"] }) {
  const { people } = useContext(SizeContext);
  const plan = PLANS.find((p) => p.id === id);
  if (!plan) return null;
  const team = teamOf(people);
  let over = false;
  let text: string;
  if (plan.maxPeople === null) {
    over = people <= TOP_LIMIT;
    text = over ? `For teams of more than ${TOP_LIMIT}` : `Priced with you for ${team}`;
  } else if (people > plan.maxPeople) {
    over = true;
    text = `Fits up to ${plan.maxPeople} people`;
  } else if (!plan.price) {
    text = `Free for ${team}`;
  } else {
    text = `${formatPrice(plan.price * people)} a month for ${team}`;
  }
  return (
    <p className={over ? "site-plan-est is-over" : "site-plan-est"}>
      {!over && <Check size={16} aria-hidden="true" />}
      {text}
    </p>
  );
}
