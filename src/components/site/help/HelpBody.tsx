import Link from "next/link";
import { Lightbulb } from "lucide-react";
import { ProductVideo } from "@/components/site/ProductVideo";
import type { VideoId } from "@/components/site/videos";
import type { Block, Inline } from "@/lib/help/markdown";
import { HelpPicture } from "./HelpPicture";

function Words({ of }: { of: Inline[] }) {
  return of.map((i, n) => {
    if (i.t === "bold") return <b key={n}>{i.v}</b>;
    if (i.t === "code") return <code key={n}>{i.v}</code>;
    if (i.t === "keys")
      return (
        <span key={n} className="site-help-keys">
          {i.v.map((k) => (
            <kbd key={k}>{k}</kbd>
          ))}
        </span>
      );
    if (i.t === "link")
      return (
        <Link key={n} className="site-link" href={i.href}>
          {i.v}
        </Link>
      );
    return i.v;
  });
}

/** An article of IFlow's docs (src/lib/help/markdown.ts), drawn in the website's look. */
export function HelpBody({ blocks }: { blocks: Block[] }) {
  return (
    <div className="site-help-body">
      {blocks.map((b, n) => {
        switch (b.t) {
          case "h2":
            return (
              <h2 key={n} id={b.id}>
                {b.text}
              </h2>
            );
          case "h3":
            return (
              <h3 key={n} id={b.id}>
                {b.text}
              </h3>
            );
          case "p":
            return (
              <p key={n}>
                <Words of={b.in} />
              </p>
            );
          case "note":
            return (
              <p key={n} className="site-help-tip">
                <Lightbulb size={18} aria-hidden="true" />
                <span>
                  <Words of={b.in} />
                </span>
              </p>
            );
          case "ul":
            return (
              <ul key={n} className="site-legal-list">
                {b.items.map((item, i) => (
                  <li key={i}>
                    <Words of={item} />
                  </li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={n} className="site-help-steps">
                {b.items.map((item, i) => (
                  <li key={i}>
                    <Words of={item} />
                  </li>
                ))}
              </ol>
            );
          case "table":
            return (
              <div key={n} className="site-help-table" tabIndex={0} role="group" aria-label="Table">
                <table>
                  <thead>
                    <tr>
                      {b.head.map((c, i) => (
                        <th key={i} scope="col">
                          <Words of={c} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, i) => (
                      <tr key={i}>
                        {r.map((c, j) => (
                          <td key={j}>
                            <Words of={c} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "picture":
            return <HelpPicture key={n} name={b.name} alt={b.alt} />;
          case "video":
            return <ProductVideo key={n} id={b.id as VideoId} />;
        }
      })}
    </div>
  );
}
