import { Check } from "lucide-react";
import { PLANS, formatPrice } from "@/lib/marketing/content";
import { ComparePicker } from "./ComparePicker";

type Cell = string | boolean | "soon";
type Row = { name: string; cells: Cell[] };

const ROADMAP = " (on the roadmap)";
const isInherit = (f: string) => /^Everything in /.test(f);

/**
 * Rows derived mechanically from PLANS (DESIGN §5.11): "Everything in X" lines are dropped,
 * a plan includes its own features plus every earlier plan's, and "(on the roadmap)" becomes
 * a tag instead of a check. If a feature string in content.ts changes, the table follows.
 */
function buildRows(): Map<string, Row> {
  const rows = new Map<string, Row>();
  rows.set("Workspace size", { name: "Workspace size", cells: PLANS.map((p) => p.seats.replace(/ people$/, "")) });
  rows.set("Price per person / month", {
    name: "Price per person / month",
    cells: PLANS.map((p) => (p.price === null ? "Custom" : p.price === 0 ? "Free" : formatPrice(p.price))),
  });
  PLANS.forEach((plan, from) => {
    for (const f of plan.features) {
      if (isInherit(f)) continue;
      const soon = f.endsWith(ROADMAP);
      const name = soon ? f.slice(0, -ROADMAP.length) : f;
      rows.set(name, { name, cells: PLANS.map((_, i) => (i >= from ? (soon ? "soon" : true) : false)) });
    }
  });
  return rows;
}

function CellView({ cell }: { cell: Cell }) {
  if (cell === "soon") return <span className="site-soon">On the roadmap</span>;
  if (cell === true)
    return (
      <>
        <span className="site-yes" aria-hidden="true">
          <Check size={14} strokeWidth={2.5} />
        </span>
        <span className="sr-only">Included</span>
      </>
    );
  if (cell === false)
    return (
      <>
        <span className="site-no" aria-hidden="true" />
        <span className="sr-only">Not included</span>
      </>
    );
  return <>{cell}</>;
}

export function ComparisonTable({ groups }: { groups: { title: string; features: string[] }[] }) {
  const rows = buildRows();
  const placed = new Set(groups.flatMap((g) => g.features));
  // Anything new in content.ts that the group map doesn't know about still shows up.
  const extra = [...rows.keys()].filter((k) => !placed.has(k));
  const all = extra.length ? [...groups, { title: "More", features: extra }] : groups;
  const rec = PLANS.findIndex((p) => p.highlighted);
  const recCls = (i: number) => (i === rec ? "site-c-rec" : undefined);

  return (
    <ComparePicker plans={PLANS.map((p) => p.name)} initial={rec === -1 ? 0 : rec}>
      <table className="site-cmp">
        <caption className="sr-only">Features included in each IFlow plan</caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Feature</span>
            </th>
            {PLANS.map((p, i) => (
              <th key={p.id} scope="col" className={recCls(i)}>
                {p.name}
              </th>
            ))}
          </tr>
        </thead>
        {all.map((g) => (
          <tbody key={g.title}>
            <tr className="site-cmp-grp">
              <th scope="rowgroup" colSpan={PLANS.length + 1}>
                {g.title}
              </th>
            </tr>
            {g.features.map((name) => {
              const row = rows.get(name);
              if (!row) return null;
              return (
                <tr key={name}>
                  <th scope="row">{row.name}</th>
                  {row.cells.map((c, i) => (
                    <td key={PLANS[i].id} className={recCls(i)}>
                      <CellView cell={c} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </ComparePicker>
  );
}
