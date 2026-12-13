// Shared pieces for OG images (next/og): dark reel palette, diff lines, and the Geist fonts
// (bundled as TTF in src/app/_fonts, because the image renderer cannot read woff2).
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const fontDir = join(process.cwd(), "src/app/_fonts");
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 600; style: "normal" }[]> | undefined;

/** Options for ImageResponse: size plus Geist / Geist Mono. Loaded once per server process. */
export async function ogOptions() {
  fonts ??= Promise.all([
    readFile(join(fontDir, "Geist-Regular.ttf")).then((data) => ({ name: "Geist", data, weight: 400 as const, style: "normal" as const })),
    readFile(join(fontDir, "Geist-SemiBold.ttf")).then((data) => ({ name: "Geist", data, weight: 600 as const, style: "normal" as const })),
    readFile(join(fontDir, "GeistMono-Regular.ttf")).then((data) => ({ name: "Geist Mono", data, weight: 400 as const, style: "normal" as const })),
  ]);
  return { ...OG_SIZE, fonts: await fonts };
}

export const OG_SIZE = { width: 1200, height: 630 };
export const C = { bg: "#0d1117", ink: "#e6edf3", muted: "#9198a1", line: "#2a313c", green: "#3fb950", red: "#f85149" };

export function OgMark() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 30, fontWeight: 600, color: C.ink }}>
      <svg width="30" height="30" viewBox="0 0 18 18">
        <path d="M1 5h10V1h6v16H1z" fill={C.green} />
      </svg>
      Built
    </div>
  );
}

export function OgLine({ sign, children }: { sign: "+" | "−"; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", fontSize: 30, color: sign === "+" ? C.ink : C.muted, fontFamily: "Geist Mono" }}>
      <span style={{ width: 44, color: sign === "+" ? C.green : C.red }}>{sign}</span>
      {children}
    </div>
  );
}
