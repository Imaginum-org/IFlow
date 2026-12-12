import Link from "next/link";

export type Layer = { title: string; body: string };

/**
 * How a request passes the three separation layers (DESIGN §5.10). Used on midnight bands.
 * `numbered` adds the number badges (home). The Security page passes the full titles, which
 * already start with "1.", "2.", "3.", so it renders without badges.
 */
export function LayersDiagram({
  captionId,
  layers,
  numbered = true,
  link = false,
}: {
  captionId: string;
  layers: Layer[];
  numbered?: boolean;
  link?: boolean;
}) {
  return (
    <figure className="site-layers" aria-labelledby={captionId}>
      <figcaption className="site-layers-cap" id={captionId}>
        How a request stays inside your workspace
      </figcaption>
      <p className="site-req">
        <span className="site-dot" aria-hidden="true" />A request from your workspace
      </p>
      <ol className="site-stack">
        {layers.map((l, i) => (
          <li key={l.title} className={numbered ? "site-layer" : "site-layer site-layer-plain"}>
            {numbered && (
              <span className="site-layer-num" aria-hidden="true">
                {i + 1}
              </span>
            )}
            <div>
              <h3>{l.title}</h3>
              <p>{l.body}</p>
            </div>
          </li>
        ))}
      </ol>
      {link && (
        <Link className="site-link" href="/security">
          Read how IFlow keeps data separate
        </Link>
      )}
    </figure>
  );
}
