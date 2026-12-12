/**
 * The folded ribbon behind every indigo slab, drawn from the IFlow mark: two front faces and
 * the darker back of the fold (DESIGN §5.3). Gradient ids are per instance because a page can
 * hold two slabs. Colours come from site.css (.site-rb-*), so no values live here.
 */
export function Ribbon({ id, className }: { id: string; className: string }) {
  const front = `site-rb-front-${id}`;
  const back = `site-rb-back-${id}`;
  return (
    <svg className={`site-ribbon ${className}`} viewBox="0 0 420 800" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={front} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="site-rb-front-a" />
          <stop offset="1" className="site-rb-front-b" />
        </linearGradient>
        <linearGradient id={back} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="site-rb-back-a" />
          <stop offset=".55" className="site-rb-back-b" />
          <stop offset="1" className="site-rb-back-c" />
        </linearGradient>
      </defs>
      <path d="M78 0H342Q380 0 380 38V206L40 352V38Q40 0 78 0Z" fill={`url(#${front})`} />
      <path d="M40 352 380 206V452L40 598Z" fill={`url(#${back})`} />
      <path d="M40 598 380 452V762Q380 800 342 800H78Q40 800 40 762Z" fill={`url(#${front})`} />
      <path d="M40 352 380 206" className="site-rb-crease" strokeWidth="1.5" />
    </svg>
  );
}

/**
 * An indigo field with grain and the ribbon (white text, white focus rings). Callers wrap it
 * in their own <section> so they control the landmark and its label.
 * `ribbon` picks the placement; pass `id` when one page holds two slabs with the same placement.
 */
export function Slab({
  ribbon,
  id,
  className,
  children,
}: {
  ribbon: "hero" | "cta" | "auth";
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`site-slab site-on-indigo${className ? ` ${className}` : ""}`}>
      <Ribbon id={id ?? ribbon} className={`site-ribbon-${ribbon}`} />
      {children}
    </div>
  );
}
