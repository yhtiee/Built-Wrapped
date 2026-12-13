import { skyline } from "./pattern";

/** A product's block "build" (see pattern.ts). Grey blocks, one green block on the highest column. */
export function SkylineArt({
  seed,
  weight,
  cols = 12,
  rows = 10,
  className = "",
  animate = true,
}: {
  seed: string;
  weight?: number;
  cols?: number;
  rows?: number;
  className?: string;
  animate?: boolean;
}) {
  const s = skyline(seed, { cols, rows, weight });
  const gap = 0.12;
  return (
    <svg viewBox={`0 0 ${cols} ${rows}`} preserveAspectRatio="xMidYMax meet" aria-hidden className={className}>
      {s.heights.map((h, c) => (
        <g
          key={c}
          style={animate ? { transformOrigin: `${c}px ${rows}px`, animationDelay: `${c * 30}ms` } : undefined}
          className={animate ? "animate-grow" : undefined}
        >
          {Array.from({ length: h }, (_, r) => {
            const top = c === s.peak && r === h - 1;
            return (
              <rect
                key={r}
                x={c + gap / 2}
                y={rows - r - 1 + gap / 2}
                width={1 - gap}
                height={1 - gap}
                className={top ? "fill-reel-accent" : r % 3 === 0 ? "fill-[#3a4350]" : "fill-[#262d37]"}
              />
            );
          })}
        </g>
      ))}
    </svg>
  );
}
