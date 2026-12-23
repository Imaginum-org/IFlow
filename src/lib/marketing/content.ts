/**
 * Website copy that changes with the business: plans, prices, FAQ.
 * Prices here are PLACEHOLDERS: set real ones before launch.
 *
 * NOT ENFORCED YET: the app does not check any of this. Seat limits (`seats`, `maxPeople`),
 * per-plan features and the trial length are not applied to workspaces, and trials never
 * end (billing is the phase after the work-flow work; see docs/ROADMAP.md). Until then every
 * workspace gets every feature, so never promise a limit here as a protection, and mark a
 * feature the product doesn't have with " (on the roadmap)".
 */

/** Shown on the website. Contact-form leads are emailed to SALES_EMAIL (server-side). */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "imaginum.org@gmail.com";

export type Plan = {
  id: "FREE" | "TEAM" | "BUSINESS" | "ENTERPRISE";
  name: string;
  /** Monthly price per person in INR; null = "Talk to us". */
  price: number | null;
  blurb: string;
  seats: string;
  /** The seat limit in `seats` as a number, for the pricing estimator; null = no fixed limit. */
  maxPeople: number | null;
  cta: { label: string; href: string };
  highlighted?: boolean;
  features: string[];
};

export const PLANS: Plan[] = [
  {
    id: "FREE",
    name: "Free",
    price: 0,
    blurb: "For a small team getting organised.",
    seats: "Up to 10 people",
    maxPeople: 10,
    cta: { label: "Start free", href: "/signup" },
    features: ["Boards, My Tasks and Overview", "Page Tracker and team wiki", "Comments, mentions and notifications", "Email support"],
  },
  {
    id: "TEAM",
    name: "Team",
    price: 249,
    blurb: "For growing teams that ship every week.",
    seats: "Up to 100 people",
    maxPeople: 100,
    cta: { label: "Start 14-day trial", href: "/signup" },
    highlighted: true,
    features: [
      "Everything in Free",
      "Unlimited projects and boards",
      "Page Tracker with reviews, bugs and test cases",
      "Meetings with Google Calendar and Meet attendance",
      "Reports and workload views",
      "Invite by email, roles and board access",
    ],
  },
  {
    id: "BUSINESS",
    name: "Business",
    price: 449,
    blurb: "For companies running several teams.",
    seats: "Up to 500 people",
    maxPeople: 500,
    cta: { label: "Talk to us", href: "/contact?plan=business" },
    features: ["Everything in Team", "Audit log", "Environments with access control", "Priority support and onboarding call"],
  },
  {
    id: "ENTERPRISE",
    name: "Enterprise",
    price: null,
    blurb: "For larger rollouts with specific needs.",
    seats: "500+ people",
    maxPeople: null,
    cta: { label: "Contact sales", href: "/contact?plan=enterprise" },
    features: ["Everything in Business", "Dedicated database option", "SSO (on the roadmap)", "Custom contract and invoicing"],
  },
];

export const FAQ: { q: string; a: string }[] = [
  {
    q: "Is our data kept separate from other companies?",
    a: "Yes. Every record belongs to one workspace. The app checks this on every query, and the database itself refuses any link between two companies’ data. See the Security page for details.",
  },
  {
    q: "Can we move from Jira or Trello?",
    a: "Yes. Admins can import a Jira or Trello export, with statuses, people, labels, comments, epics and sub-tasks. On Team plans and above our team can help you do it.",
  },
  {
    q: "Do you have team chat like Slack?",
    a: "Yes. Channels, direct messages and @mentions are built in, in the same workspace as your boards.",
  },
  {
    q: "What happens when the trial ends?",
    a: "Nothing is deleted. Pick a plan to keep going, or talk to us if you need more time.",
  },
  {
    q: "Where is our data stored?",
    a: "In a managed PostgreSQL database with automated daily backups. Enterprise customers can ask for a dedicated database.",
  },
];

export const formatPrice = (n: number) => `₹${n.toLocaleString("en-IN")}`;
