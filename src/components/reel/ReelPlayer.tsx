"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Slide } from "../../../supabase/functions/_shared/types.ts";
import { Stage } from "./Stage";
import { SlideView, slideDuration, slideLabel } from "./slides";
import { useReel } from "./useReel";

interface Props {
  slides: Slide[];
  year: number;
  /** Who the reel is about, for screen readers. */
  title: string;
  /** Rendered at the bottom of the last slide (share/publish actions). */
  outroFooter?: React.ReactNode;
  autoplay?: boolean;
  loop?: boolean;
  /** Page-level arrow/space keys. Off for embedded previews. */
  keyboard?: boolean;
  /** Hide the controls row (landing preview). */
  bare?: boolean;
  className?: string;
}

const HOLD_MS = 220;
const SWIPE_PX = 40;

export function ReelPlayer({ slides, year, title, outroFooter, autoplay = true, loop = false, keyboard = true, bare = false, className = "" }: Props) {
  const durations = useMemo(() => slides.map(slideDuration), [slides]);
  const reel = useReel(durations, { autoplay, loop });
  const { index, playing, progress, dispatch } = reel;
  const slide = slides[index]!;
  const press = useRef<{ x: number; y: number; timer: number; held: boolean } | null>(null);

  // The slide only re-renders when it changes (the clock ticks every frame).
  const view = useMemo(
    () => <SlideView key={index} slide={slide} year={year} footer={index === slides.length - 1 ? outroFooter : undefined} />,
    [index, slide, year, outroFooter, slides.length],
  );

  useEffect(() => {
    if (!keyboard) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowRight") dispatch({ type: "next" });
      else if (e.key === "ArrowLeft") dispatch({ type: "prev" });
      else if (e.key === " " && !t.closest("button, a")) {
        e.preventDefault();
        dispatch({ type: "toggle" });
      } else return;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyboard, dispatch]);

  const interactive = (e: React.PointerEvent) => !!(e.target as HTMLElement).closest("a, button, [data-interactive]");

  const onPointerDown = (e: React.PointerEvent) => {
    if (interactive(e) || e.button !== 0) return;
    const timer = window.setTimeout(() => {
      if (press.current) press.current.held = true;
      dispatch({ type: "hold" });
    }, HOLD_MS);
    press.current = { x: e.clientX, y: e.clientY, timer, held: false };
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    clearTimeout(p.timer);
    if (p.held) return dispatch({ type: "release" });
    const dx = e.clientX - p.x;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(e.clientY - p.y)) return dispatch({ type: dx < 0 ? "next" : "prev" });
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    dispatch({ type: e.clientX - rect.left < rect.width / 3 ? "prev" : "next" });
  };

  const onPointerCancel = () => {
    if (press.current) clearTimeout(press.current.timer);
    if (press.current?.held) dispatch({ type: "release" });
    press.current = null;
  };

  return (
    <div className={"flex flex-col items-center " + className}>
      <div className="w-full">
        <Stage label={`${title}: ${slideLabel(slide)}`} className="select-none touch-pan-y rounded-[10px] ring-1 ring-white/10">
          <div
            className="absolute inset-0 cursor-pointer"
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onPointerLeave={onPointerCancel}
            onContextMenu={(e) => e.preventDefault()}
          >
            {view}
          </div>
          <div className="pointer-events-none absolute inset-x-[4cqw] top-[4cqw] flex gap-[1cqw]" aria-hidden>
            {slides.map((_, i) => (
              <div key={i} className="h-[0.7cqw] min-h-[2px] flex-1 overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full origin-left bg-reel-ink"
                  style={{ transform: `scaleX(${i < index ? 1 : i === index ? progress : 0})` }}
                />
              </div>
            ))}
          </div>
        </Stage>
      </div>

      <p className="sr-only" aria-live="polite">
        Slide {index + 1} of {slides.length}: {slideLabel(slide)}
      </p>

      {!bare && (
        <div className="mt-4 flex w-full items-center justify-between font-mono text-xs text-muted">
          <span className="tnum">
            {String(index + 1).padStart(2, "0")} / {String(slides.length).padStart(2, "0")}
          </span>
          <div className="flex items-center gap-1">
            <Control label="Previous slide" onClick={() => dispatch({ type: "prev" })} disabled={index === 0}>
              <path d="M10 3 5 8l5 5" />
            </Control>
            <Control label={playing ? "Pause" : "Play"} onClick={() => dispatch({ type: "toggle" })}>
              {playing ? <path d="M5.5 3v10M10.5 3v10" /> : <path d="M5 3l8 5-8 5z" />}
            </Control>
            <Control label="Next slide" onClick={() => dispatch({ type: "next" })} disabled={index === slides.length - 1 && !loop}>
              <path d="m6 3 5 5-5 5" />
            </Control>
          </div>
          <span className="hidden sm:inline">← → to move · space to pause</span>
        </div>
      )}
    </div>
  );
}

function Control({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex size-9 items-center justify-center rounded-[6px] text-ink hover:bg-subtle disabled:opacity-30"
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}
