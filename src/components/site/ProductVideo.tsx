"use client";

/**
 * A silent, looping product clip. It loads and plays only while it is on screen (and, inside the
 * story stage, only while its chapter is the active one), so a visitor never downloads clips they
 * don't reach. It can always be paused (WCAG 2.2.2): the buttons appear when the pointer or the
 * keyboard is on the clip, and sit under it on a touch screen, so they never cover the picture
 * while it plays. With reduced motion nothing plays until asked. "Watch larger" opens the same
 * clip in a dialog with the browser's own controls.
 */
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Maximize2, Pause, Play, X } from "lucide-react";
import { VIDEO_SIZE, VIDEOS, posterSrc, videoSrc, type VideoId } from "./videos";

/** The story stage's active chapter; null outside a stage. */
export const ActiveClip = createContext<string | null>(null);

export function ProductVideo({ id }: { id: VideoId }) {
  const active = useContext(ActiveClip);
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [inView, setInView] = useState(false);
  const [wanted, setWanted] = useState(true); // false once the visitor pauses, or with reduced motion
  const [large, setLarge] = useState(false);
  const play = inView && wanted && !large && (active === null || active === id);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setWanted(false);
    const el = video.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // A chapter's clip starts from the beginning each time the story reaches it.
  useEffect(() => {
    if (active === id && video.current?.readyState) video.current.currentTime = 0;
  }, [active, id]);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (!play) {
      el.pause();
      return;
    }
    el.play().catch((e: DOMException) => {
      // Autoplay refused (data saver, battery saver): show the play button instead.
      if (e.name === "NotAllowedError") setWanted(false);
    });
    let raf = 0;
    const tick = () => {
      if (bar.current && el.duration) bar.current.style.transform = `scaleX(${el.currentTime / el.duration})`;
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [play]);

  return (
    <figure className="site-clip" data-paused={!wanted || undefined}>
      <video
        ref={video}
        src={videoSrc(id)}
        poster={posterSrc(id)}
        width={VIDEO_SIZE.width}
        height={VIDEO_SIZE.height}
        aria-label={VIDEOS[id]}
        muted
        loop
        playsInline
        preload="none"
        onClick={() => setWanted((w) => !w)}
      />
      <span className="site-clip-bar" aria-hidden="true">
        <span ref={bar} />
      </span>
      <button
        type="button"
        className="site-clip-btn site-clip-toggle"
        aria-label={wanted ? "Pause the video" : "Play the video"}
        onClick={() => setWanted((w) => !w)}
      >
        {wanted ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      </button>
      <button
        type="button"
        className="site-clip-btn site-clip-large"
        aria-label="Watch larger"
        onClick={() => {
          setLarge(true);
          dialog.current?.showModal();
        }}
      >
        <Maximize2 aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        className="site-clip-dialog"
        aria-label="Product video"
        onClose={() => setLarge(false)}
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      >
        <button type="button" className="site-clip-close" aria-label="Close" onClick={() => dialog.current?.close()}>
          <X size={20} aria-hidden="true" />
        </button>
        {large && <video src={videoSrc(id)} poster={posterSrc(id)} aria-label={VIDEOS[id]} width={VIDEO_SIZE.width} height={VIDEO_SIZE.height} controls autoPlay muted loop playsInline />}
      </dialog>
    </figure>
  );
}
