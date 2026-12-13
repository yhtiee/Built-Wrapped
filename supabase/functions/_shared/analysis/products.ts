// Products: group repos into products, attach stray units to features, and rank products.
// All pure/deterministic so they're easy to test and to override in the curate step.

import type {
  Feature,
  Platform,
  Product,
  ProductGroup,
  RankedFeature,
  RankedProduct,
  RepoInfo,
  UnitSummary,
  WorkUnit,
} from "../types.ts";
import { areaOf } from "./cluster-commits.ts";
import { isNoisePath } from "./noise.ts";
import { dayKey } from "../util.ts";

// ---------------------------------------------------------------------------
// Grouping

const PLATFORM_SUFFIX =
  /[-_. ]?(mobile[-_ ]?application|mobile[-_ ]?app|mobile|ios|android|app|application|website|web[-_ ]?app|webapp|web|site|landing[-_ ]?page|landing|frontend|front[-_ ]?end|backend|back[-_ ]?end|api|server|client)$/i;

/** Repo name with platform suffixes removed: "Church-Life-Mobile-Application" -> "Church-Life". */
export function productStem(repoName: string): string {
  let stem = repoName;
  for (let i = 0; i < 3; i++) {
    const next = stem.replace(PLATFORM_SUFFIX, "");
    if (!next || next === stem) break;
    stem = next;
  }
  return stem || repoName;
}

const stemKey = (stem: string) => stem.toLowerCase().replace(/[^a-z0-9]/g, "");
const prettyName = (stem: string) => stem.replace(/[-_.]+/g, " ").trim();

export function platformOf(repo: RepoInfo): Platform {
  const name = repo.name.toLowerCase();
  const text = `${repo.description ?? ""} ${repo.topics.join(" ")} ${repo.readmeExcerpt ?? ""}`.toLowerCase();
  const langs = Object.keys(repo.languages).map((l) => l.toLowerCase());
  // The repo name is the strongest signal (a website's README may mention its mobile app).
  if (/landing/.test(name)) return "landing";
  if (/mobile|ios|android/.test(name)) return "mobile";
  if (/website|web|site|frontend/.test(name)) return "web";
  if (/backend|server|api$/.test(name)) return "backend";
  if (langs.some((l) => ["dart", "swift", "kotlin", "objective-c"].includes(l))) return "mobile";
  if (/\b(expo|react[ -]native|flutter|swiftui|jetpack compose)\b/.test(text)) return "mobile";
  const top = langs[0];
  if (top && ["typescript", "javascript", "html", "css", "vue", "svelte", "astro"].includes(top)) return "web";
  if (top && ["python", "go", "java", "rust", "ruby", "php", "c#", "elixir"].includes(top)) return "backend";
  return "other";
}

/** Owned repos sharing a name stem become one product; external repos stay separate. */
export function groupRepos(repos: RepoInfo[]): ProductGroup[] {
  const groups = new Map<string, ProductGroup>();
  for (const r of repos) {
    const stem = productStem(r.name);
    const id = r.owned ? `p:${stemKey(stem)}` : `x:${r.fullName.toLowerCase()}`;
    let g = groups.get(id);
    if (!g) {
      g = { id, name: r.owned ? prettyName(stem) : r.fullName, repos: [], owned: r.owned, platforms: [] };
      groups.set(id, g);
    }
    g.repos.push(r.fullName);
    const p = platformOf(r);
    if (!g.platforms.includes(p)) g.platforms.push(p);
  }
  return [...groups.values()];
}

// ---------------------------------------------------------------------------
// Safety net: kept units the model didn't place anywhere

export interface AttachResult {
  features: Feature[];
  attached: { unitId: string; featureId: string; how: "joined" | "new" }[];
  unassigned: string[]; // remaining (significance < 3) units, reported only
}

/**
 * Every kept unit with significance >= 3 must end up in a feature or a foundation.
 * Stray ones join the same-repo feature with the most code-area overlap, else become their own feature.
 */
export function attachUnassigned(
  features: Feature[],
  kept: WorkUnit[],
  summaries: Map<string, UnitSummary>,
  foundationIds: Set<string>,
): AttachResult {
  const out = features.map((f) => ({ ...f, unitIds: [...f.unitIds] }));
  const unitMap = new Map(kept.map((u) => [u.id, u]));
  const placed = new Set([...out.flatMap((f) => f.unitIds), ...foundationIds]);
  const attached: AttachResult["attached"] = [];
  const unassigned: string[] = [];

  for (const u of kept) {
    if (placed.has(u.id)) continue;
    const s = summaries.get(u.id);
    if (!s || s.significance < 3) {
      unassigned.push(u.id);
      continue;
    }
    const areas = areasOf(u);
    let best: { f: Feature; overlap: number } | null = null;
    for (const f of out) {
      // Only join features the model created; never snowball strays into one safety-net feature.
      if (f.repo !== u.repo || f.model === "safety-net") continue;
      const fAreas = new Set(f.unitIds.flatMap((id) => [...areasOf(unitMap.get(id))]));
      const overlap = areas.size ? [...areas].filter((a) => fAreas.has(a)).length / areas.size : 0;
      if (overlap >= 0.5 && (!best || overlap > best.overlap)) best = { f, overlap };
    }
    if (best) {
      best.f.unitIds.push(u.id);
      setDates(best.f, unitMap);
      attached.push({ unitId: u.id, featureId: best.f.id, how: "joined" });
    } else {
      const name = cleanTitle(u.title);
      const f: Feature = {
        id: uniqueId(`${u.repo}::${slug(name)}`, out),
        repo: u.repo,
        name,
        oneLiner: s.userFacingCapability ?? s.summary,
        description: s.summary,
        whyItMatters: s.userFacingCapability ?? s.summary,
        kind: s.kind === "fix" ? "fix" : "feature",
        unitIds: [u.id],
        startDate: u.createdAt,
        endDate: u.mergedAt ?? u.createdAt,
        techTags: s.techUsed.slice(0, 5),
        model: "safety-net",
      };
      out.push(f);
      attached.push({ unitId: u.id, featureId: f.id, how: "new" });
    }
    placed.add(u.id);
  }
  return { features: out, attached, unassigned };
}

function areasOf(u: WorkUnit | undefined): Set<string> {
  return new Set((u?.files ?? []).filter((f) => !isNoisePath(f.path)).map((f) => areaOf(f.path)));
}

export function setDates(f: Feature, unitMap: Map<string, WorkUnit>): void {
  const dates = f.unitIds
    .map((id) => unitMap.get(id))
    .flatMap((u) => (u ? [u.createdAt, u.mergedAt].filter((d): d is string => !!d) : []))
    .sort();
  if (dates.length) {
    f.startDate = dates[0]!;
    f.endDate = dates[dates.length - 1]!;
  }
}

/** "feat(auth): add SSO" / "Feat/sell trade in" -> "Add SSO" / "Sell trade in" */
export function cleanTitle(title: string): string {
  const t = title
    .replace(/^(feat|feature|fix|bugfix|hotfix)(\(.+?\))?!?:\s*/i, "")
    .replace(/^(feat|feature|fix)\//i, "")
    .replace(/[-_]+/g, " ")
    .trim();
  return t ? t[0]!.toUpperCase() + t.slice(1) : title;
}

export function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

export function uniqueId(base: string, existing: { id: string }[]): string {
  const ids = new Set(existing.map((e) => e.id));
  if (!ids.has(base)) return base;
  for (let i = 2; ; i++) if (!ids.has(`${base}-${i}`)) return `${base}-${i}`;
}

// ---------------------------------------------------------------------------
// Ranking

export const PRODUCT_WEIGHTS = {
  features: 0.5, // best three features, diminishing
  size: 0.2, // all kept work incl. foundation
  time: 0.15, // active days
  platforms: 0.05, // mobile + web + backend…
  reach: 0.1, // external project / stars
};

const FEATURE_DECAY = [1, 0.6, 0.4];

export function rankProducts(
  products: Product[],
  features: RankedFeature[],
  kept: WorkUnit[],
  repos: Map<string, RepoInfo>,
): RankedProduct[] {
  const featureById = new Map(features.map((f) => [f.id, f]));
  const ranked = products.map((p) => {
    const fs = p.featureIds.map((id) => featureById.get(id)).filter((f): f is RankedFeature => !!f);
    const top = fs.map((f) => f.score).sort((a, b) => b - a).slice(0, 3);
    const featureScore = top.reduce((s, x, i) => s + x * FEATURE_DECAY[i]!, 0) / FEATURE_DECAY.reduce((a, b) => a + b, 0);

    const repoSet = new Set(p.repos);
    const units = kept.filter((u) => repoSet.has(u.repo));
    const lines = units.reduce(
      (n, u) => n + u.files.filter((f) => !isNoisePath(f.path)).reduce((m, f) => m + f.additions + f.deletions, 0),
      0,
    );
    const days = new Set(units.flatMap((u) => [u.createdAt, u.mergedAt].filter((d): d is string => !!d).map(dayKey)));
    const maxStars = Math.max(0, ...p.repos.map((r) => repos.get(r)?.stars ?? 0));

    const breakdown = {
      features: clamp01(featureScore),
      size: clamp01(Math.log10(Math.max(1, lines)) / 5),
      time: clamp01(days.size / 30),
      platforms: clamp01((p.platforms.filter((x) => x !== "other").length - 1) / 2),
      reach: clamp01((p.owned ? 0 : 0.5) + Math.log10(1 + maxStars) / 6),
    };
    const score = Object.entries(PRODUCT_WEIGHTS).reduce(
      (s, [k, w]) => s + w * breakdown[k as keyof typeof PRODUCT_WEIGHTS],
      0,
    );
    return {
      ...p,
      score: Math.round(score * 1000) / 1000,
      scoreBreakdown: Object.fromEntries(Object.entries(breakdown).map(([k, v]) => [k, Math.round(v * 100) / 100])),
      stats: { features: fs.length, effectiveLines: lines, activeDays: days.size, units: units.length },
    } satisfies RankedProduct;
  });
  return ranked.sort((a, b) => b.score - a.score || b.stats.effectiveLines - a.stats.effectiveLines);
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));
