// A product's "build": a skyline of stacked blocks, seeded from its name so it's always the same.
// More features make a taller build. The top block of the tallest column is the one green block.

export interface Skyline {
  cols: number;
  rows: number;
  heights: number[];
  /** Column whose top block is drawn in the accent colour. */
  peak: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32: small, fast, deterministic PRNG. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function skyline(seed: string, opts: { cols?: number; rows?: number; weight?: number } = {}): Skyline {
  const cols = opts.cols ?? 12;
  const rows = opts.rows ?? 10;
  // weight 0..1: how built-up the product is (feature count, size).
  const weight = Math.min(1, Math.max(0.15, opts.weight ?? 0.5));
  const rand = rng(hash(seed));
  const heights: number[] = [];
  let h = Math.max(1, Math.round(rows * weight * 0.5));
  for (let c = 0; c < cols; c++) {
    // A random walk keeps neighbouring columns related, so it reads as one structure, not noise.
    h += Math.round((rand() - 0.45) * 4);
    h = Math.min(rows, Math.max(1, Math.round(h * (0.85 + weight * 0.2))));
    heights.push(h);
  }
  const max = Math.max(...heights);
  const peak = heights.indexOf(max);
  return { cols, rows, heights, peak };
}
