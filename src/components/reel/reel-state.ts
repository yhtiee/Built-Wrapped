// Pure reel state (no React), so playback rules are unit-testable.

export interface ReelState {
  index: number;
  /** ms spent on the current slide while playing. */
  elapsed: number;
  playing: boolean;
  /** Paused by press-and-hold (resumes on release); separate from the play/pause toggle. */
  held: boolean;
  count: number;
  loop: boolean;
}

export type ReelAction =
  | { type: "tick"; dt: number; duration: number }
  | { type: "next" }
  | { type: "prev" }
  | { type: "goto"; index: number }
  | { type: "toggle" }
  | { type: "play" }
  | { type: "pause" }
  | { type: "hold" }
  | { type: "release" };

export function initialReel(count: number, opts: { autoplay?: boolean; loop?: boolean } = {}): ReelState {
  return { index: 0, elapsed: 0, playing: opts.autoplay ?? true, held: false, count, loop: opts.loop ?? false };
}

const clamp = (i: number, count: number) => Math.max(0, Math.min(count - 1, i));

export function reelReducer(s: ReelState, a: ReelAction): ReelState {
  switch (a.type) {
    case "tick": {
      if (!s.playing || s.held) return s;
      const elapsed = s.elapsed + a.dt;
      if (elapsed < a.duration) return { ...s, elapsed };
      // End of slide: advance; at the end either loop or stop on the last slide.
      if (s.index < s.count - 1) return { ...s, index: s.index + 1, elapsed: 0 };
      return s.loop ? { ...s, index: 0, elapsed: 0 } : { ...s, elapsed: a.duration, playing: false };
    }
    case "next":
      if (s.index >= s.count - 1) return s.loop ? { ...s, index: 0, elapsed: 0 } : { ...s, elapsed: 0 };
      return { ...s, index: s.index + 1, elapsed: 0 };
    case "prev":
      return { ...s, index: clamp(s.index - 1, s.count), elapsed: 0 };
    case "goto":
      return { ...s, index: clamp(a.index, s.count), elapsed: 0 };
    case "toggle":
      // Replaying from a finished last slide starts over.
      if (!s.playing && s.index === s.count - 1 && s.elapsed > 0 && !s.loop) return { ...s, index: 0, elapsed: 0, playing: true };
      return { ...s, playing: !s.playing };
    case "play":
      return { ...s, playing: true };
    case "pause":
      return { ...s, playing: false };
    case "hold":
      return { ...s, held: true };
    case "release":
      return { ...s, held: false };
  }
}
