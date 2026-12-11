"use client";

/** The chart's numbers as a table, one click away (screen readers, exact values, low vision). */
export function ChartTable({ caption, columns, rows }: { caption: string; columns: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-3 group/table">
      <summary className="inline-flex cursor-pointer select-none items-center gap-1 rounded text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:shadow-focus">
        <span className="group-open/table:hidden">Show as table</span>
        <span className="hidden group-open/table:inline">Hide table</span>
      </summary>
      <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-surface-border">
        <table className="w-full text-xs">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-surface-elevated text-muted-foreground">
            <tr>
              {columns.map((c, i) => (
                <th key={c} scope="col" className={`px-3 py-2 font-medium ${i === 0 ? "text-left" : "text-right"}`}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {rows.map((r, ri) => (
              <tr key={ri}>
                {r.map((cell, ci) =>
                  ci === 0 ? (
                    <th key={ci} scope="row" className="px-3 py-1.5 text-left font-normal text-foreground">
                      {cell}
                    </th>
                  ) : (
                    <td key={ci} className="px-3 py-1.5 text-right tabular-nums text-foreground">
                      {cell}
                    </td>
                  )
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
