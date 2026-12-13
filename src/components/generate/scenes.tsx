"use client";

// Illustrations for the generate page: one scene per step, drawn on a 240×150 grid and used at two sizes
// (the live panel and the step list). A scene animates only while its step is active; live progress changes
// the drawing itself (tiles lit, pages read, trays filled, stacks built). Green appears only in active and
// done frames and means "shipped/added", as everywhere else in Built.
import { useId } from "react";
import type { SceneData, StageStatus } from "@/lib/wrap";

export type SceneMode = "todo" | "active" | "done";
export interface SceneProps {
  mode: SceneMode;
  data?: SceneData;
  size?: "lg" | "sm";
}

const GREEN = "var(--color-accent)";

function palette(mode: SceneMode) {
  return mode === "todo"
    ? { paper: "#f6f8fa", block: "#eef1f4", dark: "#d8dee4", line: "#d8dee4", ink: "#b6bec7", green: "#d8dee4", red: "#d8dee4" }
    : { paper: "#ffffff", block: "#eaeef2", dark: "#8c959f", line: "#afb8c1", ink: "#57606a", green: GREEN, red: "#cf222e" };
}

/** Animation class only while active. */
const anim = (mode: SceneMode, cls: string) => (mode === "active" ? cls : "");

function Frame({ children, size = "lg" }: { children: React.ReactNode; size?: "lg" | "sm" }) {
  return (
    <svg
      viewBox="0 0 240 150"
      aria-hidden
      className={"scene block " + (size === "lg" ? "h-auto w-full" : "h-10 w-16")}
      shapeRendering="geometricPrecision"
    >
      {children}
    </svg>
  );
}

const ns = { vectorEffect: "non-scaling-stroke" } as const;

// 01 In the queue: blocks step toward the worker's gate; yours waits at the back, outlined.
function QueueScene({ mode, size }: SceneProps) {
  const c = palette(mode);
  const clip = useId();
  return (
    <Frame size={size}>
      <defs>
        <clipPath id={clip}>
          <rect x="66" y="40" width="160" height="80" />
        </clipPath>
      </defs>
      <line x1="20" y1="112" x2="222" y2="112" stroke={c.line} strokeWidth="1.25" style={ns} />
      {/* The gate: the worker that picks wraps up. */}
      <rect x="22" y="40" width="42" height="72" rx="4" fill={c.paper} stroke={c.ink} strokeWidth="1.25" style={ns} />
      <rect x="30" y="52" width="26" height="11" rx="2" fill={mode === "todo" ? c.dark : "#0d1117"} />
      <rect x="35" y="55.5" width="4" height="4" fill={mode === "todo" ? c.paper : "#e6edf3"} className={anim(mode, "animate-[scene-pulse_1.2s_ease-in-out_infinite]")} />
      <rect x="47" y="55.5" width="4" height="4" fill={mode === "todo" ? c.paper : "#e6edf3"} className={anim(mode, "animate-[scene-pulse_1.2s_ease-in-out_infinite]")} />
      <g clipPath={`url(#${clip})`}>
        <g className={anim(mode, "animate-[scene-conveyor_2.4s_ease-in-out_infinite]")}>
          {[0, 1, 2, 3, 4].map((k) => (
            <rect key={k} x={72 + k * 28} y="88" width="22" height="22" rx="3" fill={c.block} stroke={c.line} strokeWidth="1" style={ns} />
          ))}
        </g>
      </g>
      {mode === "done" ? (
        <rect x="32" y="86" width="22" height="22" rx="3" fill={GREEN} />
      ) : (
        <rect
          x="200"
          y="88"
          width="22"
          height="22"
          rx="3"
          fill={c.paper}
          stroke={mode === "active" ? GREEN : c.ink}
          strokeWidth="1.5"
          strokeDasharray="3 2.5"
          style={ns}
          className={anim(mode, "animate-[scene-pulse_1.6s_ease-in-out_infinite]")}
        />
      )}
    </Frame>
  );
}

// 02 Finding your work: a magnifier sweeps a grid of repo tiles, which light up as they're found.
function DiscoverScene({ mode, data, size }: SceneProps) {
  const c = palette(mode);
  const cols = 7;
  const rows = 4;
  const n = cols * rows;
  const found = mode === "done" ? Math.min(n, data?.count ?? 17) : Math.min(n, data?.count ?? 0);
  const looping = mode === "active" && !data?.count;
  return (
    <Frame size={size}>
      {Array.from({ length: n }, (_, i) => {
        const x = 36 + (i % cols) * 24;
        const y = 26 + Math.floor(i / cols) * 20;
        const lit = i < found;
        return (
          <rect
            key={i}
            x={x}
            y={y}
            width="20"
            height="15"
            rx="2.5"
            fill={mode !== "todo" && lit && i === 0 ? GREEN : lit ? c.dark : c.block}
            className={looping ? "animate-[scene-light_3.6s_ease-in-out_infinite]" : ""}
            style={looping ? { animationDelay: `${(i % cols) * 0.18 + Math.floor(i / cols) * 0.5}s` } : undefined}
          />
        );
      })}
      {mode !== "done" && (
        <g className={anim(mode, "animate-[scene-sweep_4.8s_ease-in-out_infinite]")}>
          <circle cx="78" cy="58" r="19" fill="#ffffff" fillOpacity={mode === "todo" ? 0 : 0.35} stroke={c.ink} strokeWidth="2" style={ns} />
          <line x1="92" y1="72" x2="106" y2="86" stroke={c.ink} strokeWidth="3" strokeLinecap="round" style={ns} />
        </g>
      )}
    </Frame>
  );
}

// 03 Reading the changes: a diff scrolls past a scan line; the stack of pages beside it fills as PRs are read.
function ReadScene({ mode, data, size }: SceneProps) {
  const c = palette(mode);
  const clip = useId();
  const pages = 10;
  const read = mode === "done" ? pages : mode === "active" ? Math.round((data?.fraction ?? 0.35) * pages) : 0;
  const widths = [62, 44, 70, 36];
  const signs = ["+", " ", "−", "+"];
  return (
    <Frame size={size}>
      <defs>
        <clipPath id={clip}>
          <rect x="34" y="34" width="118" height="92" />
        </clipPath>
      </defs>
      <rect x="34" y="20" width="118" height="108" rx="5" fill={c.paper} stroke={c.line} strokeWidth="1.25" style={ns} />
      <line x1="34" y1="34" x2="152" y2="34" stroke={c.line} strokeWidth="1" style={ns} />
      {[44, 52, 60].map((x) => (
        <circle key={x} cx={x} cy="27" r="2" fill={c.block} />
      ))}
      <g clipPath={`url(#${clip})`}>
        <g className={anim(mode, "animate-[scene-scroll_2.4s_linear_infinite]")}>
          {Array.from({ length: 12 }, (_, i) => {
            const y = 42 + i * 12;
            const s = signs[i % 4];
            return (
              <g key={i}>
                {s === "+" && <rect x="42" y={y + 1.5} width="5" height="1.6" fill={c.green} />}
                {s === "+" && <rect x="43.7" y={y - 0.2} width="1.6" height="5" fill={c.green} />}
                {s === "−" && <rect x="42" y={y + 1.5} width="5" height="1.6" fill={c.red} />}
                <rect x="53" y={y} width={widths[i % 4]} height="5" rx="1.5" fill={c.block} />
              </g>
            );
          })}
        </g>
      </g>
      {mode === "active" && (
        <rect x="34" y="40" width="118" height="1.5" fill="#57606a" opacity="0.35" className="animate-[scene-scan_2.4s_ease-in-out_infinite]" />
      )}
      {Array.from({ length: pages }, (_, k) => (
        <rect
          key={k}
          x="170"
          y={120 - k * 9}
          width="42"
          height="7"
          rx="1.5"
          fill={k < read ? c.dark : c.block}
          className={mode === "active" && k === read ? "animate-[scene-pulse_1.2s_ease-in-out_infinite]" : ""}
        />
      ))}
      {mode === "done" && (
        <g fill={GREEN}>
          <rect x="185" y="22" width="12" height="3" rx="1" />
          <rect x="189.5" y="17.5" width="3" height="12" rx="1" />
        </g>
      )}
    </Frame>
  );
}

// 04 Understanding each change: changes drop into feat / fix / chore trays; the trays fill as units are read.
function SummarizeScene({ mode, data, size }: SceneProps) {
  const c = palette(mode);
  const f = mode === "done" ? 1 : mode === "active" ? Math.max(0.12, data?.fraction ?? 0.4) : 0;
  const trays = [
    { x: 28, level: 0.75, fill: c.green, label: "feat" },
    { x: 94, level: 0.5, fill: c.dark, label: "fix" },
    { x: 160, level: 0.9, fill: c.block, label: "chore" },
  ];
  return (
    <Frame size={size}>
      {trays.map((t, i) => {
        const h = 32 * t.level * f;
        return (
          <g key={t.label}>
            <rect
              x={t.x}
              y="86"
              width="54"
              height="36"
              rx="4"
              fill={c.paper}
              stroke={c.line}
              strokeWidth="1.25"
              strokeDasharray={t.label === "chore" ? "3 3" : undefined}
              style={ns}
            />
            <rect x={t.x + 3} y={120 - h} width="48" height={h} rx="2" fill={t.fill} className="transition-all duration-500" />
            {size !== "sm" && (
              <text x={t.x + 27} y="138" textAnchor="middle" fontSize="9" fontFamily="var(--font-geist-mono)" fill={c.ink}>
                {t.label}
              </text>
            )}
            {mode === "active" && (
              <rect
                x={t.x + 15}
                y="20"
                width="24"
                height="10"
                rx="3"
                fill="#ffffff"
                stroke={c.ink}
                strokeWidth="1.25"
                style={{ ...ns, animationDelay: `${i * 0.8}s` }}
                className="animate-[scene-drop_2.4s_ease-in_infinite] opacity-0"
              />
            )}
          </g>
        );
      })}
    </Frame>
  );
}

// 05 Finding the features: loose blocks snap into stacks, one stack per feature; stacks complete as repos finish.
const STACKS = [
  { x: 56, h: 4 },
  { x: 108, h: 3 },
  { x: 160, h: 5 },
];
const SCATTER: [number, number][] = [
  [-34, -52], [22, -70], [-10, -88], [38, -40], [-46, -20],
];
function SynthesizeScene({ mode, data, size }: SceneProps) {
  const c = palette(mode);
  const built = mode === "done" ? 3 : mode === "active" ? Math.min(2, Math.floor((data?.fraction ?? 0.34) * 3)) : 0;
  return (
    <Frame size={size}>
      <line x1="30" y1="124" x2="212" y2="124" stroke={c.line} strokeWidth="1.25" style={ns} />
      {STACKS.map((s, i) =>
        Array.from({ length: s.h }, (_, k) => {
          const x = s.x;
          const y = 106 - k * 18;
          const placed = i < built;
          const building = mode === "active" && i === built;
          const [fx, fy] = SCATTER[(k + i) % SCATTER.length]!;
          const top = k === s.h - 1;
          return (
            <rect
              key={`${i}-${k}`}
              x={x}
              y={y}
              width="26"
              height="16"
              rx="2.5"
              fill={mode === "done" && i === 2 && top ? GREEN : placed || building ? c.dark : "none"}
              stroke={placed || building || mode === "done" ? undefined : c.line}
              strokeWidth={1}
              strokeDasharray="3 2.5"
              className={building ? "animate-[scene-snap_3.2s_ease-in-out_infinite]" : ""}
              style={
                building
                  ? ({ "--fx": `${fx}px`, "--fy": `${fy}px`, animationDelay: `${k * 0.15}s`, ...ns } as React.CSSProperties)
                  : ns
              }
            />
          );
        }),
      )}
    </Frame>
  );
}

// 06 Grouping into products: stacks slide together under one bracket and become a product skyline.
const SKY = [3, 4, 2, 5, 4, 6, 3, 5, 4];
function ProductsScene({ mode, size }: SceneProps) {
  const c = palette(mode);
  const peak = SKY.indexOf(Math.max(...SKY));
  const spread = mode === "todo" ? [-18, 0, 18] : [0, 0, 0];
  return (
    <Frame size={size}>
      <line x1="30" y1="126" x2="210" y2="126" stroke={c.line} strokeWidth="1.25" style={ns} />
      {[0, 1, 2].map((g) => (
        <g
          key={g}
          className={g !== 1 ? anim(mode, "animate-[scene-merge_3.2s_ease-in-out_infinite]") : ""}
          style={{ "--mx": `${g === 0 ? -26 : 26}px`, transform: spread[g] ? `translateX(${spread[g]}px)` : undefined } as React.CSSProperties}
        >
          {SKY.slice(g * 3, g * 3 + 3).map((h, j) => {
            const col = g * 3 + j;
            return Array.from({ length: h }, (_, k) => (
              <rect
                key={`${col}-${k}`}
                x={58 + col * 14}
                y={112 - k * 14}
                width="12"
                height="12"
                rx="2"
                fill={mode !== "todo" && col === peak && k === h - 1 ? GREEN : mode === "todo" ? (k % 2 ? c.block : c.dark) : k % 2 ? "#afb8c1" : c.dark}
              />
            ));
          })}
        </g>
      ))}
      <path
        d="M56 34 v-8 h128 v8"
        fill="none"
        stroke={c.ink}
        strokeWidth="1.5"
        style={ns}
        className={anim(mode, "animate-[scene-bracket_3.2s_ease-in-out_infinite]")}
        opacity={mode === "todo" ? 0.6 : 1}
      />
    </Frame>
  );
}

// 07 Writing your story: a reel card writes itself; segments fill and lines type in.
function NarrateScene({ mode, size }: SceneProps) {
  const c = palette(mode);
  const dark = mode === "todo" ? "#eef1f4" : "#0d1117";
  const ink = mode === "todo" ? "#d8dee4" : "#e6edf3";
  const lines = [56, 46, 58, 34];
  return (
    <Frame size={size}>
      <rect x="82" y="8" width="76" height="134" rx="7" fill={dark} />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x={90 + i * 15.5} y="16" width="13" height="2" rx="1" fill={ink} opacity="0.25" />
          <rect
            x={90 + i * 15.5}
            y="16"
            width="13"
            height="2"
            rx="1"
            fill={ink}
            className={anim(mode, "animate-[scene-type_3.2s_ease-out_infinite]")}
            style={{ animationDelay: `${i * 0.7}s` }}
            opacity={mode === "todo" ? 0 : 1}
          />
        </g>
      ))}
      {lines.map((w, i) => (
        <rect
          key={i}
          x="90"
          y={38 + i * 10}
          width={w}
          height="5"
          rx="1.5"
          fill={ink}
          opacity={i === 0 ? 0.95 : 0.6}
          className={anim(mode, "animate-[scene-type_3.2s_ease-out_infinite]")}
          style={{ animationDelay: `${i * 0.35}s` }}
        />
      ))}
      {[3, 5, 4, 6, 4].map((h, col) =>
        Array.from({ length: h }, (_, k) => (
          <rect
            key={`${col}-${k}`}
            x={92 + col * 11}
            y={118 - k * 7}
            width="9"
            height="5.5"
            rx="1"
            fill={mode !== "todo" && col === 3 && k === h - 1 ? "#3fb950" : mode === "todo" ? "#d8dee4" : "#3a4350"}
          />
        )),
      )}
      <g fill={mode === "todo" ? "#d8dee4" : "#3fb950"}>
        <rect x="90" y="129.5" width="6" height="1.8" />
        <rect x="92.1" y="127.4" width="1.8" height="6" />
      </g>
      <rect x="100" y="128" width="30" height="4" rx="1.5" fill={ink} opacity="0.6" />
    </Frame>
  );
}

const SCENES: Record<StageStatus, (p: SceneProps) => React.ReactNode> = {
  queued: QueueScene,
  discovering: DiscoverScene,
  reading: ReadScene,
  summarizing: SummarizeScene,
  synthesizing: SynthesizeScene,
  products: ProductsScene,
  narrating: NarrateScene,
};

/** The illustration for one step. */
export function Scene({ status, ...props }: SceneProps & { status: StageStatus }) {
  const S = SCENES[status];
  return <S {...props} />;
}
