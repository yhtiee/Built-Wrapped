import { ImageResponse } from "next/og";
import { createClient } from "@/lib/supabase/server";
import { C, OG_SIZE, ogOptions, OgLine, OgMark } from "@/lib/og";
import type { PublicWrap } from "@/lib/wrap";

export const alt = "A Built year-in-review";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ username: string; year: string }> }) {
  const { username, year } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("gw_get_wrap", { p_login: username, p_year: Number(year) });
  const wrap = data as PublicWrap | null;

  // Only published wraps get a personal card; anything else gets the generic one.
  if (!wrap?.published) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: C.bg, padding: 72 }}>
          <OgMark />
          <div style={{ display: "flex", fontSize: 84, fontWeight: 600, color: C.ink, letterSpacing: -3 }}>Your year in what you shipped.</div>
        </div>
      ),
    await ogOptions(),
  );
  }

  const r = wrap.result;
  const own = r.products.filter((p) => p.owned).slice(0, 3);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: C.bg, padding: 72 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <OgMark />
          <div style={{ display: "flex", fontSize: 26, color: C.muted, fontFamily: "Geist Mono" }}>
            @{wrap.login} · {wrap.year}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 72, fontWeight: 600, color: C.ink, letterSpacing: -2.5, lineHeight: 1.02, marginTop: 52 }}>
          {(r.profile.name ?? wrap.login) + "'s " + wrap.year}
        </div>
        <div style={{ display: "flex", fontSize: 32, color: C.muted, marginTop: 18, maxWidth: 1000 }}>{r.narrative.headline}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: "auto" }}>
          {own.map((p) => (
            <OgLine key={p.id} sign="+">
              {p.name}
            </OgLine>
          ))}
          <div style={{ display: "flex", fontSize: 24, color: C.muted, marginTop: 10, fontFamily: "Geist Mono" }}>
            {r.stats.productsShipped} products · {r.stats.featuresShipped} features
          </div>
        </div>
      </div>
    ),
    await ogOptions(),
  );
}
