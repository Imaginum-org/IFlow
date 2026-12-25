"use client";

/** A picture of the app. Press it to see it at full size. */
import { useRef, useState } from "react";
import { Maximize2, X } from "lucide-react";
import { PICTURES } from "@/lib/help/pictures";

export function HelpPicture({ name, alt }: { name: string; alt: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [large, setLarge] = useState(false);
  const [width, height] = PICTURES[name] ?? [1440, 900];
  const src = `/site/help/${name}.webp`;
  return (
    // Small pictures (a menu, a dialog) keep their own size instead of being blown up.
    <figure className="site-help-pic" style={{ maxWidth: Math.round(width / 1.5) }}>
      <button
        type="button"
        onClick={() => {
          setLarge(true);
          dialog.current?.showModal();
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" />
        <span className="site-help-pic-zoom">
          <Maximize2 size={16} aria-hidden="true" />
          <span className="sr-only">Show larger</span>
        </span>
      </button>
      <dialog ref={dialog} className="site-clip-dialog site-help-pic-large" style={{ width: `min(${width}px, calc(100vw - 32px))` }} aria-label={alt} onClose={() => setLarge(false)} onClick={() => dialog.current?.close()}>
        <button type="button" className="site-clip-close" aria-label="Close">
          <X size={20} aria-hidden="true" />
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {large && <img src={src} alt={alt} width={width} height={height} />}
      </dialog>
    </figure>
  );
}
