import { BlockBot } from "@/components/landing/BlockBot";
import { SkylineArt } from "@/components/reel/Skyline";
import { DEMO_FEATURES, DEMO_PRODUCTS, DEMO_STATS } from "@/lib/demo-wrap";

const featureName = new Map(DEMO_FEATURES.map((f) => [f.id, f.name]));

// Example commit and PR titles from the fictional developer in demo-wrap.ts.
const COMMITS = [
  "fix: retry webhook on timeout",
  "chore: bump deps",
  "feat(tally): receipt OCR",
  "#212 Recurring invoices",
  "refactor: split billing module",
  "#248 Offline trail maps",
];
const CHIPS = ["feat", "fix", "#212"];
const GRID =
  "data:image/svg+xml," +
  encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><rect x='2.5' y='2.5' width='11' height='11' rx='2' fill='#eff2f5'/></svg>");
const REELS = DEMO_PRODUCTS.filter((p) => p.owned).slice(0, 3);

function CommitsCard() {
  return (
    <div className="w-full max-w-[300px] overflow-hidden md:max-w-[270px] xl:max-w-[300px] rounded-[8px] border border-line bg-canvas text-left shadow-[0_1px_0_rgba(31,35,40,0.04)]">
      <div className="flex justify-between border-b border-line bg-subtle px-3.5 py-2 font-mono text-[11px] text-muted">
        <span>ada-park / 2026</span>
        <span>input</span>
      </div>
      <ul className="py-1.5 font-mono text-[12px] leading-[1.95]">
        {COMMITS.map((c) => (
          <li key={c} className="grid grid-cols-[1.75rem_1fr] pr-3 text-ink/80">
            <span className="text-center text-[#cf222e]" aria-hidden>
              −
            </span>
            <span className="truncate">{c}</span>
          </li>
        ))}
      </ul>
      <div className="border-t border-line px-3.5 py-2 font-mono text-[11px] text-muted">
        {DEMO_STATS.totalCommitContributions.toLocaleString("en-US")} commits · {DEMO_STATS.totalPullRequestContributions} PRs
      </div>
    </div>
  );
}

function ReelCard({ product, index }: { product: (typeof REELS)[number]; index: number }) {
  return (
    <div className="aspect-[9/16] w-full overflow-hidden rounded-[8px] bg-reel p-[9%] text-left text-reel-ink ring-1 ring-black/10 shadow-[0_1px_0_rgba(0,0,0,0.04),0_14px_32px_-14px_rgba(13,17,23,0.45)]">
      <div className="flex gap-[4%]">
        {REELS.map((_, i) => (
          <span key={i} className="h-[2px] flex-1 overflow-hidden rounded-full bg-white/20">
            {i <= index && (
              <span
                className={
                  "block h-full origin-left bg-reel-ink " + (i === index ? "animate-hero-fill motion-reduce:animate-none" : "")
                }
              />
            )}
          </span>
        ))}
      </div>
      <div className="mt-[10%] font-mono text-[8px] uppercase tracking-[0.14em] text-reel-muted">Product 0{index + 1}</div>
      <SkylineArt seed={product.name} weight={0.25 + product.stats.features / 6} animate={false} className="mt-[12%] h-[28%] w-full" />
      <div className="mt-[12%] truncate text-[15px] font-semibold leading-tight tracking-[-0.02em]">{product.name}</div>
      <div className="mt-[4%] font-mono text-[9px] text-reel-muted">
        <span className="text-reel-accent">+</span> {product.stats.features} features
      </div>
      <ul className="mt-[12%] space-y-[5%] border-t border-reel-line pt-[8%]">
        {product.highlightFeatureIds.slice(0, 2).map((id) => (
          <li key={id} className="grid grid-cols-[9px_1fr] text-[9px] leading-snug">
            <span className="text-reel-accent">+</span>
            <span className="line-clamp-2">{featureName.get(id)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReelStack() {
  // Fanned stack: the first product sits in front.
  const place = [
    "z-30 translate-x-0 rotate-0",
    "z-20 -translate-x-[58%] -rotate-[7deg] translate-y-[5%] opacity-95",
    "z-10 translate-x-[58%] rotate-[7deg] translate-y-[5%] opacity-95",
  ];
  return (
    <div className="relative mx-auto h-[236px] w-[124px]">
      {REELS.map((p, i) => (
        <div key={p.id} className={`absolute inset-0 ${place[i]}`}>
          <div className="animate-hero-ship motion-reduce:animate-none" style={{ animationDelay: `${i * 120}ms` }}>
            <ReelCard product={p} index={i} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A dashed hairline. Horizontal on desktop; the chips or dot travel along it. */
function Connector({ kind }: { kind: "in" | "out" }) {
  return (
    <div className="relative hidden h-6 w-16 items-center [--len:4rem] md:flex lg:w-24 lg:[--len:6rem]" aria-hidden>
      <span className="h-px w-full bg-[linear-gradient(90deg,var(--color-line)_50%,transparent_50%)] bg-[length:6px_1px]" />
      {kind === "in" ? (
        CHIPS.map((c, i) => (
          <span
            key={c}
            className="absolute left-1/2 top-1/2 -ml-4 -mt-2.5 rounded-[4px] border border-line bg-canvas px-1.5 font-mono text-[10px] leading-[18px] text-muted opacity-0 animate-hero-feed motion-reduce:hidden"
            style={{ animationDelay: `${i * 260}ms` }}
          >
            {c}
          </span>
        ))
      ) : (
        <span
          className="absolute left-0 top-1/2 -mt-[3px] size-[6px] rounded-full bg-accent opacity-0 animate-hero-dot motion-reduce:hidden"
          style={{ ["--run" as string]: "calc(var(--len, 4rem) - 6px)" }}
        />
      )}
    </div>
  );
}

/** Mobile: a short vertical dashed line between the stacked parts. */
function VConnector() {
  return (
    <span
      aria-hidden
      className="h-8 w-px bg-[linear-gradient(180deg,var(--color-line)_50%,transparent_50%)] bg-[length:1px_6px] md:hidden"
    />
  );
}

export function HeroScene() {
  return (
    <figure
      className="relative mx-auto w-full max-w-5xl"
      role="img"
      aria-label="Example: commits and pull requests go into Built, which turns them into a reel of the products they became."
    >
      {/* Faint contribution-style grid behind the scene, fading out at the edges. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-x-6 -inset-y-12 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)]"
        style={{ backgroundImage: `url("${GRID}")`, backgroundSize: "16px 16px" }}
      />
      <div className="relative flex flex-col items-center md:flex-row md:justify-center md:px-10 xl:px-0">
        <div className="flex justify-center md:flex-1 md:justify-end">
          <CommitsCard />
        </div>
        <VConnector />
        <Connector kind="in" />
        <BlockBot className="w-[150px] shrink-0 md:w-[190px] lg:w-[220px]" />
        <Connector kind="out" />
        <VConnector />
        <div className="flex w-full justify-center md:flex-1 md:justify-start md:pl-12 xl:pl-16">
          <ReelStack />
        </div>
      </div>
    </figure>
  );
}
