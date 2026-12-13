// Reel slides, "Poster" direction: one idea per slide, one hero element, huge type, generous space.
// Everything is sized in container units (cqw) so a slide scales to any stage (player, landing, future export).
import type { RankedFeature, RankedProduct, Slide, YearStats } from "../../../../supabase/functions/_shared/types.ts";
import { Mark } from "../../brand/Logo";
import { CountUp } from "../CountUp";
import { SkylineArt } from "../Skyline";

const pad = "px-[7cqw]";
const label = "font-mono text-[3.1cqw] uppercase tracking-[0.08em] text-reel-muted";
const rise = (ms: number) => ({ animationDelay: `${ms}ms` });
const pct = (n: number) => `${Math.round(n * 100)}%`;
const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const monthIndex = (ym: string) => Math.max(0, Math.min(11, Number(ym.slice(5, 7)) - 1 || 0));

export function slideDuration(s: Slide): number {
  if (s.type === "product") return 8000;
  if (s.type === "intro") return 5000;
  return 6500;
}

export function slideLabel(s: Slide): string {
  switch (s.type) {
    case "intro": return "Intro";
    case "at_a_glance": return "Your year in numbers";
    case "archetype": return "Your archetype";
    case "product": return `Product ${s.rank}: ${s.product.name}`;
    case "timeline": return "Timeline";
    case "tech": return "What you built with";
    case "open_source": return "Open source";
    case "fix_that_mattered": return "The fix that mattered";
    case "also_shipped": return "Also shipped";
    case "outro": return "Outro";
  }
}

export function SlideView({ slide, year, footer }: { slide: Slide; year: number; footer?: React.ReactNode }) {
  switch (slide.type) {
    case "intro": return <Intro {...slide} />;
    case "at_a_glance": return <Glance stats={slide.stats} year={year} />;
    case "archetype": return <Archetype {...slide} />;
    case "product": return <ProductSlide {...slide} />;
    case "timeline": return <Timeline products={slide.products} year={year} />;
    case "tech": return <Tech tech={slide.tech} />;
    case "open_source": return <OpenSource contributions={slide.contributions} />;
    case "fix_that_mattered": return <Fix feature={slide.feature} />;
    case "also_shipped": return <AlsoShipped products={slide.products} />;
    case "outro": return <Outro {...slide} year={year} footer={footer} />;
  }
}

function Top({ left, right }: { left: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className={`${pad} flex items-baseline justify-between gap-[4cqw] pt-[11cqw] ${label} animate-rise`}>
      <span>{left}</span>
      {right && <span className="truncate">{right}</span>}
    </div>
  );
}

function Intro({ name, avatarUrl, year, headline }: Extract<Slide, { type: "intro" }>) {
  return (
    <div className="flex h-full flex-col">
      <Top left={<span className="inline-flex items-center gap-[1.6cqw]"><Mark size={11} className="text-reel-accent" /> Built</span>} right="Year in review" />
      <p className={`${pad} mt-[18cqw] animate-rise text-[8.4cqw] font-semibold leading-[1.04] tracking-[-0.03em]`} style={rise(120)}>
        {headline}
      </p>
      <div className={`${pad} mt-auto pb-[9cqw]`}>
        <div className="flex animate-rise items-center gap-[3cqw]" style={rise(220)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={avatarUrl} alt="" className="size-[10cqw] rounded-full border border-reel-line" />
          <span className="text-[4.4cqw] font-medium">{name}</span>
        </div>
        <div className="mt-[4cqw] animate-rise border-t border-reel-line pt-[2cqw] font-semibold leading-[0.8] tracking-[-0.06em] text-[33cqw] tnum" style={rise(300)}>
          {year}
        </div>
      </div>
    </div>
  );
}

function Glance({ stats, year }: { stats: YearStats; year: number }) {
  const rows = [
    { n: stats.productsShipped, l: stats.productsShipped === 1 ? "product shipped" : "products shipped" },
    { n: stats.featuresShipped, l: stats.featuresShipped === 1 ? "feature" : "features" },
    { n: stats.relevantFixes, l: stats.relevantFixes === 1 ? "fix that mattered" : "fixes that mattered" },
  ];
  return (
    <div className="flex h-full flex-col pb-[10cqw]">
      <Top left="Your year, counted properly" right={String(year)} />
      <div className={`${pad} mt-[7cqw] space-y-[4.5cqw]`}>
        {rows.map((r, i) => (
          <div key={r.l} className="animate-rise border-t border-reel-line pt-[3cqw]" style={rise(100 + i * 90)}>
            <div className="text-[25cqw] font-semibold leading-[0.85] tracking-[-0.05em]">
              <CountUp value={r.n} />
            </div>
            <div className="mt-[1.5cqw] text-[4.2cqw] text-reel-muted">{r.l}</div>
          </div>
        ))}
      </div>
      <div className={`${pad} mt-auto animate-rise font-mono text-[3.4cqw] leading-[1.75]`} style={rise(420)}>
        <div className="text-reel-muted">
          <span className="text-[#f85149]">−</span> {stats.totalCommitContributions.toLocaleString("en-US")} commits
        </div>
        <div>
          <span className="text-reel-accent">+</span> {stats.productsShipped} {stats.productsShipped === 1 ? "thing" : "things"} people can use
        </div>
      </div>
    </div>
  );
}

function Archetype({ label: name, reason }: Extract<Slide, { type: "archetype" }>) {
  return (
    <div className="flex h-full flex-col pb-[11cqw]">
      <Top left="This year you were" />
      <div className={`${pad} mt-auto`}>
        <h2 className="animate-rise text-[14cqw] font-semibold leading-[0.92] tracking-[-0.04em]" style={rise(120)}>
          {name}
        </h2>
        <p className="mt-[5cqw] max-w-[92%] animate-rise border-l-2 border-reel-accent pl-[4cqw] text-[4.6cqw] leading-snug text-reel-muted" style={rise(240)}>
          {reason}
        </p>
      </div>
    </div>
  );
}

function ProductSlide({ rank, product, highlights }: { rank: number; product: RankedProduct; highlights: RankedFeature[] }) {
  return (
    <div className="flex h-full flex-col">
      <Top left={`Product ${String(rank).padStart(2, "0")}`} right={product.platforms.filter((p) => p !== "other").join(" · ")} />
      <SkylineArt seed={product.name} weight={Math.min(1, 0.25 + product.featureIds.length / 6)} className="mx-[7cqw] mt-[5cqw] h-[27%] shrink-0" />
      <div className={`${pad} mt-[5cqw] border-t border-reel-line pt-[5cqw]`}>
        <h2 className="animate-rise text-[12cqw] font-semibold leading-[0.95] tracking-[-0.03em] [overflow-wrap:anywhere]" style={rise(120)}>
          {product.name}
        </h2>
        <p className="mt-[2.5cqw] line-clamp-2 animate-rise text-[4.2cqw] leading-snug text-reel-muted" style={rise(180)}>
          {product.tagline}
        </p>
      </div>
      <ul className={`${pad} mt-auto space-y-[3.4cqw] pb-[10cqw] pt-[5cqw]`}>
        {highlights.slice(0, 3).map((f, i) => (
          <li key={f.id} className="grid animate-rise grid-cols-[4.5cqw_1fr] gap-x-[1.5cqw]" style={rise(260 + i * 70)}>
            <span className="font-mono text-[4cqw] leading-[1.2] text-reel-accent">+</span>
            <span>
              <span className="block text-[4.1cqw] font-medium leading-tight">{f.name}</span>
              <span className="mt-[0.8cqw] line-clamp-2 block text-[3.4cqw] leading-snug text-reel-muted">{f.oneLiner}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Timeline({ products, year }: { products: { name: string; start: string; end: string }[]; year: number }) {
  const rows = products.slice(0, 8);
  return (
    <div className="flex h-full flex-col pb-[10cqw]">
      <Top left="Your year, product by product" right={String(year)} />
      <div className={`${pad} mt-auto`}>
        <div className="grid grid-cols-12 border-b border-reel-line pb-[2cqw] font-mono text-[2.8cqw] text-reel-muted">
          {MONTHS.map((m, i) => <span key={i}>{m}</span>)}
        </div>
        <ol className="mt-[3cqw] space-y-[4.2cqw]">
          {rows.map((p, i) => {
            const s = monthIndex(p.start);
            const e = Math.max(s, monthIndex(p.end));
            return (
              <li key={p.name + i} className="animate-rise" style={rise(120 + i * 70)}>
                <div className="truncate text-[3.8cqw] font-medium">{p.name}</div>
                <div className="relative mt-[1.2cqw] h-[2.4cqw]">
                  <div
                    className="absolute inset-y-0 bg-reel-line"
                    style={{ left: `${(s / 12) * 100}%`, width: `${((e - s + 1) / 12) * 100}%` }}
                  >
                    <span className="absolute inset-y-0 right-0 w-[2.4cqw] bg-reel-accent" aria-hidden />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

function Tech({ tech }: { tech: { name: string; count: number }[] }) {
  const rows = tech.slice(0, 7);
  const max = Math.max(1, ...rows.map((t) => t.count));
  return (
    <div className="flex h-full flex-col pb-[10cqw]">
      <Top left="What you built with" />
      <h2 className={`${pad} mt-[12cqw] animate-rise text-[12cqw] font-semibold leading-[0.95] tracking-[-0.035em]`} style={rise(100)}>
        {rows[0]?.name ?? "Code"}
      </h2>
      <ol className={`${pad} mt-auto space-y-[3cqw]`}>
        {rows.map((t, i) => (
          <li key={t.name} className="animate-rise" style={rise(160 + i * 60)}>
            <div className="flex items-baseline justify-between text-[3.8cqw]">
              <span className={i === 0 ? "font-medium" : ""}>{t.name}</span>
              <span className="font-mono text-[3cqw] text-reel-muted tnum">{t.count}</span>
            </div>
            <div className="mt-[1cqw] h-[1.2cqw] bg-reel-panel">
              <div className={"h-full " + (i === 0 ? "bg-reel-accent" : "bg-reel-line")} style={{ width: pct(t.count / max) }} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function OpenSource({ contributions }: { contributions: { repo: string; features: string[] }[] }) {
  const few = contributions.length <= 2;
  return (
    <div className="flex h-full flex-col pb-[10cqw]">
      <Top left="Beyond your own repos" />
      <h2 className={`${pad} mt-[12cqw] animate-rise text-[10cqw] font-semibold leading-[0.98] tracking-[-0.03em]`} style={rise(100)}>
        You shipped in other people&apos;s code too.
      </h2>
      <ul className={`${pad} mt-auto space-y-[5cqw]`}>
        {contributions.slice(0, 4).map((c, i) => {
          const [owner, name] = c.repo.includes("/") ? c.repo.split("/") : ["", c.repo];
          return (
          <li key={c.repo} className="animate-rise border-t border-reel-line pt-[3cqw]" style={rise(200 + i * 80)}>
            {few ? (
              <>
                <div className="truncate font-mono text-[3.4cqw] text-reel-muted">{owner}/</div>
                <div className="truncate text-[8.5cqw] font-semibold leading-[1.05] tracking-[-0.03em]">{name}</div>
              </>
            ) : (
              <div className="truncate font-mono text-[3.4cqw] text-reel-muted">{c.repo}</div>
            )}
            <ul className={`${few ? "mt-[3cqw] space-y-[1.5cqw] text-[4.6cqw]" : "mt-[1.5cqw] space-y-[1cqw] text-[4cqw]"}`}>
              {(c.features.length ? c.features : ["Contributions merged"]).slice(0, 3).map((f) => (
                <li key={f} className="grid grid-cols-[4.5cqw_1fr] leading-snug">
                  <span className="font-mono text-reel-accent">+</span>
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </li>
          );
        })}
      </ul>
    </div>
  );
}

function Fix({ feature }: { feature: RankedFeature }) {
  return (
    <div className="flex h-full flex-col pb-[11cqw]">
      <Top left="The fix that mattered" right={feature.repo.split("/")[1]} />
      <div className={`${pad} mt-auto`}>
        <div className="animate-rise font-mono text-[3.6cqw] leading-[1.8]">
          <div className="text-reel-muted"><span className="text-[#f85149]">−</span> it broke</div>
          <div><span className="text-reel-accent">+</span> you fixed it</div>
        </div>
        <h2 className="mt-[6cqw] animate-rise text-[9.5cqw] font-semibold leading-[1] tracking-[-0.03em]" style={rise(140)}>
          {feature.name}
        </h2>
        <p className="mt-[4cqw] animate-rise text-[4.4cqw] leading-snug text-reel-muted" style={rise(220)}>
          {feature.oneLiner}
        </p>
      </div>
    </div>
  );
}

function AlsoShipped({ products }: { products: { name: string; tagline: string; repos: string[] }[] }) {
  const nameSize = products.length <= 2 ? "text-[11cqw]" : products.length <= 4 ? "text-[7cqw]" : "text-[5cqw]";
  return (
    <div className="flex h-full flex-col pb-[10cqw]">
      <Top left="Also shipped" />
      <h2 className={`${pad} mt-[12cqw] animate-rise text-[10cqw] font-semibold leading-[0.98] tracking-[-0.03em]`} style={rise(80)}>
        {products.length === 1 ? "And one more, shipped." : `And ${products.length} more, shipped.`}
      </h2>
      <ul className={`${pad} mt-auto`}>
        {products.slice(0, 7).map((p, i) => (
          <li key={p.name + i} className="animate-rise border-t border-reel-line py-[3cqw]" style={rise(100 + i * 60)}>
            <div className={`${nameSize} font-semibold leading-[1.05] tracking-[-0.03em]`}>{p.name}</div>
            <div className={`mt-[1cqw] ${products.length <= 2 ? "line-clamp-2 text-[4.4cqw]" : "line-clamp-1 text-[3.5cqw]"} text-reel-muted`}>{p.tagline}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Outro({ line, productCount, featureCount, year, footer }: Extract<Slide, { type: "outro" }> & { year: number; footer?: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col pb-[9cqw]">
      <Top left={`That was ${year}`} />
      <p className={`${pad} mt-[16cqw] animate-rise text-[9cqw] font-semibold leading-[1.02] tracking-[-0.03em]`} style={rise(100)}>
        {line}
      </p>
      <p className={`${pad} mt-[5cqw] animate-rise font-mono text-[3.6cqw] text-reel-muted`} style={rise(200)}>
        <span className="text-reel-accent">+</span> {productCount} {productCount === 1 ? "product" : "products"} · {featureCount}{" "}
        {featureCount === 1 ? "feature" : "features"}
      </p>
      <div className={`${pad} mt-auto animate-rise`} style={rise(300)}>
        {footer}
        <div className="mt-[6cqw] flex items-center gap-[1.6cqw] border-t border-reel-line pt-[4cqw] text-[3.6cqw] font-semibold">
          <Mark size={12} className="text-reel-accent" /> Built
        </div>
      </div>
    </div>
  );
}
