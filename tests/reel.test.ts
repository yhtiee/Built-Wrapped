import { describe, expect, it } from "vitest";
import { initialReel, reelReducer, type ReelState } from "../src/components/reel/reel-state.ts";
import { skyline } from "../src/components/reel/pattern.ts";
import { carouselOffset } from "../src/components/reel/ReelCarousel.tsx";
import { DEMO_SLIDES } from "../src/lib/demo-wrap.ts";

const run = (s: ReelState, ...actions: Parameters<typeof reelReducer>[1][]) => actions.reduce(reelReducer, s);

describe("reel playback", () => {
  it("advances when a slide's time is up, and stops on the last slide", () => {
    let s = initialReel(3);
    s = run(s, { type: "tick", dt: 4000, duration: 5000 });
    expect([s.index, s.elapsed]).toEqual([0, 4000]);
    s = run(s, { type: "tick", dt: 1000, duration: 5000 });
    expect([s.index, s.elapsed]).toEqual([1, 0]);
    s = run(s, { type: "next" }, { type: "tick", dt: 6000, duration: 5000 });
    expect([s.index, s.playing]).toEqual([2, false]);
  });

  it("loops when asked", () => {
    const s = run(initialReel(2, { loop: true }), { type: "next" }, { type: "tick", dt: 9000, duration: 5000 });
    expect([s.index, s.playing]).toEqual([0, true]);
  });

  it("keeps elapsed time while paused or held", () => {
    let s = run(initialReel(3), { type: "tick", dt: 2000, duration: 5000 }, { type: "pause" }, { type: "tick", dt: 9000, duration: 5000 });
    expect([s.index, s.elapsed]).toEqual([0, 2000]);
    s = run(s, { type: "play" }, { type: "hold" }, { type: "tick", dt: 9000, duration: 5000 }, { type: "release" });
    expect([s.index, s.elapsed]).toEqual([0, 2000]);
  });

  it("clamps navigation and restarts from a finished reel", () => {
    let s = run(initialReel(3), { type: "prev" });
    expect(s.index).toBe(0);
    s = run(s, { type: "goto", index: 99 });
    expect(s.index).toBe(2);
    s = run(s, { type: "tick", dt: 6000, duration: 5000 }, { type: "toggle" });
    expect([s.index, s.playing]).toEqual([0, true]);
  });

  it("can start paused (reduced motion)", () => {
    const s = run(initialReel(3, { autoplay: false }), { type: "tick", dt: 9000, duration: 5000 });
    expect([s.index, s.elapsed]).toEqual([0, 0]);
  });
});

describe("product skyline", () => {
  it("is deterministic per name and differs between names", () => {
    expect(skyline("Tally")).toEqual(skyline("Tally"));
    expect(skyline("Tally").heights).not.toEqual(skyline("Trailhead").heights);
  });

  it("stays inside the grid and marks the tallest column", () => {
    for (const name of ["a", "Church Life", "x".repeat(40)]) {
      const s = skyline(name, { cols: 12, rows: 10, weight: 1 });
      expect(s.heights).toHaveLength(12);
      expect(Math.min(...s.heights)).toBeGreaterThanOrEqual(1);
      expect(Math.max(...s.heights)).toBeLessThanOrEqual(10);
      expect(s.heights[s.peak]).toBe(Math.max(...s.heights));
    }
  });
});

describe("demo reel", () => {
  it("covers every slide type", () => {
    const types = new Set(DEMO_SLIDES.map((s) => s.type));
    for (const t of ["intro", "at_a_glance", "archetype", "product", "timeline", "tech", "open_source", "fix_that_mattered", "also_shipped", "outro"]) {
      expect(types.has(t as never)).toBe(true);
    }
  });
});

describe("landing carousel", () => {
  it("measures the shortest way round the ring", () => {
    expect(carouselOffset(1, 0, 12)).toBe(1);
    expect(carouselOffset(11, 0, 12)).toBe(-1); // slide 12 sits left of slide 1
    expect(carouselOffset(0, 11, 12)).toBe(1); // slide 1 sits right of slide 12
    expect(carouselOffset(5, 5, 12)).toBe(0);
    expect(carouselOffset(6, 0, 12)).toBe(6);
  });

  it("handles tiny rings", () => {
    expect(carouselOffset(0, 0, 1)).toBe(0);
    expect(carouselOffset(1, 0, 2)).toBe(1);
    expect(carouselOffset(0, 1, 2)).toBe(1);
  });
});
