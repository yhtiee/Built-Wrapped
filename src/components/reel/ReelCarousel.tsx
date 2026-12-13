"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Slide } from "../../../supabase/functions/_shared/types.ts";
import { Stage } from "./Stage";
import { SlideView, slideLabel } from "./slides";

/** Shortest signed distance from the active slide to slide i on a ring of n (so 12 → 1 is +1, not −11). */
export function carouselOffset(i: number, active: number, n: number): number {
  if (n <= 1) return 0;
  let d = (((i - active) % n) + n) % n;
  if (d > n / 2) d -= n;
  return d;
}

const INTERVAL_MS = 4000;

/**
 * Three-up carousel of real reel slides: the active one in the centre, its neighbours smaller and dimmed.
 * The active segment's CSS fill animation is the timer: when it ends, the carousel moves on. Pausing the
 * animation (hover, focus, off-screen, hidden tab) pauses auto-advance; it is off under reduced motion.
 */
export function ReelCarousel({ slides, year, label }: { slides: Slide[]; year: number; label: string }) {
  const n = slides.length;
  const [active, setActive] = useState(0);
  const [cycle, setCycle] = useState(0); // restarts the timer after a manual move
  const [auto, setAuto] = useState(false);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [announce, setAnnounce] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const swipe = useRef<number | null>(null);

  const views = useMemo(() => slides.map((s, i) => <SlideView key={i} slide={s} year={year} />), [slides, year]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setAuto(!mq.matches);
    sync();
    mq.addEventListener("change", sync);
    const vis = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", vis);
    const io = new IntersectionObserver(([e]) => setOnScreen(e?.isIntersecting ?? true), { threshold: 0.25 });
    if (root.current) io.observe(root.current);
    return () => {
      mq.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", vis);
      io.disconnect();
    };
  }, []);

  const paused = hover || focus || !onScreen || !tabVisible;

  function go(to: number, manual = true) {
    const next = ((to % n) + n) % n;
    setActive(next);
    setCycle((c) => c + 1);
    if (manual) setAnnounce(`${next + 1} of ${n}: ${slideLabel(slides[next]!)}`);
  }

  return (
    <div
      ref={root}
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") (e.preventDefault(), go(active + 1));
        if (e.key === "ArrowLeft") (e.preventDefault(), go(active - 1));
      }}
      onFocus={(e) => setFocus(e.target.matches(":focus-visible"))}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setFocus(false)}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={() => setHover(false)}
      className="rounded-[10px] text-left outline-none focus-visible:ring-2 focus-visible:ring-reel-accent/60 focus-visible:ring-offset-8 focus-visible:ring-offset-reel"
    >
      <div
        className="relative mx-auto h-[calc(var(--w)*16/9)] touch-pan-y select-none [--step:calc(var(--w)*0.93+24px)] [--w:240px] md:[--w:300px]"
        onPointerDown={(e) => (swipe.current = e.clientX)}
        onPointerUp={(e) => {
          if (swipe.current === null) return;
          const dx = e.clientX - swipe.current;
          swipe.current = null;
          if (Math.abs(dx) > 40) go(active + (dx < 0 ? 1 : -1));
        }}
      >
        {views.map((view, i) => {
          const off = carouselOffset(i, active, n);
          const shown = Math.abs(off) <= 1;
          const pos = Math.max(-2, Math.min(2, off));
          return (
            <div
              key={i}
              aria-hidden={off !== 0}
              inert={off !== 0}
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${n}: ${slideLabel(slides[i]!)}`}
              onClick={off !== 0 && shown ? () => go(i) : undefined}
              className={
                "absolute left-1/2 top-0 w-[var(--w)] transition-[transform,opacity] duration-[450ms] ease-[var(--ease-out)] " +
                (off === 0 ? "z-20" : shown ? "z-10 cursor-pointer" : "pointer-events-none z-0")
              }
              style={{
                transform: `translateX(calc(-50% + ${pos} * var(--step))) scale(${off === 0 ? 1 : 0.86})`,
                opacity: off === 0 ? 1 : shown ? 0.45 : 0,
              }}
            >
              <Stage className="rounded-[10px] ring-1 ring-white/10">{view}</Stage>
            </div>
          );
        })}
      </div>

      <div className="mt-8 flex items-center justify-center gap-4">
        <NavButton label="Previous slide" onClick={() => go(active - 1)}>
          <path d="M10 3.5 5.5 8l4.5 4.5" />
        </NavButton>
        <div className="flex items-center gap-1 md:gap-1.5" role="group" aria-label="Choose a slide">
          {slides.map((s, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Show slide ${i + 1}: ${slideLabel(s)}`}
              aria-current={i === active}
              onClick={() => go(i)}
              className="group flex h-6 items-center"
            >
              <span className="block h-[3px] w-3 overflow-hidden rounded-full bg-white/15 group-hover:bg-white/30 md:w-5">
                {i === active && (
                  <span
                    key={cycle}
                    className="block h-full origin-left bg-reel-ink"
                    onAnimationEnd={() => go(active + 1, false)}
                    style={
                      auto
                        ? { animation: `carousel-fill ${INTERVAL_MS}ms linear forwards`, animationPlayState: paused ? "paused" : "running" }
                        : undefined
                    }
                  />
                )}
              </span>
            </button>
          ))}
        </div>
        <NavButton label="Next slide" onClick={() => go(active + 1)}>
          <path d="M6 3.5 10.5 8 6 12.5" />
        </NavButton>
      </div>
      <p data-counter className="mt-3 text-center font-mono text-xs tabular-nums text-reel-muted" aria-hidden>
        {String(active + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}
      </p>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}

function NavButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-reel-line text-reel-ink transition-colors hover:border-reel-muted hover:bg-white/5"
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}
