import { ImageResponse } from "next/og";
import { C, OG_SIZE, ogOptions, OgLine, OgMark } from "@/lib/og";

export const alt = "Built: your year in what you shipped";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: C.bg, padding: 72 }}>
        <OgMark />
        <div style={{ display: "flex", fontSize: 84, fontWeight: 600, color: C.ink, letterSpacing: -3, lineHeight: 1, marginTop: 64, maxWidth: 900 }}>
          Your year in what you shipped.
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: "auto" }}>
          <OgLine sign="−">1,284 commits</OgLine>
          <OgLine sign="+">4 products people can use</OgLine>
        </div>
      </div>
    ),
    await ogOptions(),
  );
}
