"use client";

import { useEffect, useReducer, useRef } from "react";
import { initialReel, reelReducer } from "./reel-state";

/** Playback for a reel: a rAF clock feeding the pure reducer. Starts paused with reduced motion. */
export function useReel(durations: number[], opts: { autoplay?: boolean; loop?: boolean } = {}) {
  const [state, dispatch] = useReducer(reelReducer, durations.length, (n) => initialReel(n, opts));
  const duration = durations[state.index] ?? 6000;
  const durationRef = useRef(duration);
  durationRef.current = duration;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) dispatch({ type: "pause" });
  }, []);

  useEffect(() => {
    if (!state.playing || state.held) return;
    let raf = 0;
    let last = performance.now();
    const loop = (t: number) => {
      dispatch({ type: "tick", dt: t - last, duration: durationRef.current });
      last = t;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [state.playing, state.held]);

  // Pause while the tab is hidden so nobody comes back to the end of the reel.
  useEffect(() => {
    const onVis = () => dispatch({ type: document.hidden ? "hold" : "release" });
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  return { ...state, progress: Math.min(1, state.elapsed / duration), dispatch };
}
