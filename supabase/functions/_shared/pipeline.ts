// Analysis building blocks and result types. The step machine that runs them (CLI and queue workers)
// lives in steps.ts: discover -> units -> prefilter -> summarize -> synthesize -> products -> narrate.

import type {
  DroppedUnit,
  Feature,
  KVCache,
  Product,
  ProductGroup,
  ProgressFn,
  RankedFeature,
  RankedProduct,
  RepoInfo,
  RepoSummary,
  Slide,
  UnitSummary,
  UserProfile,
  WorkUnit,
  YearStats,
} from "./types.ts";
import type { GitHubClient } from "./github/client.ts";
import { estimateTokens, type LLMProvider, type StructuredRequest } from "./llm/provider.ts";
import { resolveUnitId } from "./analysis/units.ts";
import { DEFAULT_PREFILTER, type PrefilterOptions } from "./analysis/prefilter.ts";
import { attachUnassigned, setDates, slug, uniqueId, type AttachResult } from "./analysis/products.ts";
import { isNoisePath } from "./analysis/noise.ts";
import { PRODUCTS_SYSTEM, productsPrompt, PROMPT_VERSION, SYNTHESIZE_SYSTEM, synthesizePrompt } from "./llm/prompts.ts";
import { ProductsSchema, ProductsZ, RepoFeaturesSchema, RepoFeaturesZ } from "./llm/schemas.ts";
import type { Narrative } from "./slides.ts";
import { packByTokens, sha256, truncate } from "./util.ts";

export interface PipelineOptions {
  maxRepos: number;
  maxPRs: number;
  maxDirectCommits: number;
  summarizeBatchSize: number;
  heroCount: number;
  githubConcurrency: number;
  prefilter: PrefilterOptions;
}

export const DEFAULT_OPTIONS: PipelineOptions = {
  maxRepos: 30,
  maxPRs: 400,
  maxDirectCommits: 400,
  summarizeBatchSize: 12,
  heroCount: 6,
  githubConcurrency: 4,
  prefilter: DEFAULT_PREFILTER,
};

export interface PipelineDeps {
  gh: GitHubClient;
  llm: LLMProvider;
  /** Cache for unit summaries (keyed by input hash). */
  cache?: KVCache;
  onProgress?: ProgressFn;
  options?: Partial<PipelineOptions>;
}

export interface WrapResult {
  profile: UserProfile;
  year: number;
  stats: YearStats;
  repos: RepoInfo[];
  repoSummaries: RepoSummary[];
  units: Omit<WorkUnit, "files">[]; // file patches are never persisted
  unitFiles: Record<string, { path: string; additions: number; deletions: number }[]>;
  dropped: DroppedUnit[];
  summaries: UnitSummary[];
  products: RankedProduct[];
  features: RankedFeature[];
  foundationUnitIds: string[];
  attachedUnits: AttachResult["attached"];
  unassignedKeptUnits: { unitId: string; title: string; summary: string; significance: number }[];
  narrative: Narrative;
  slides: Slide[];
  meta: { model: string; githubRequests: number; llmRequests: number; llmUsage: Record<string, number>; durationMs: number; promptVersion: string };
}

/** The model proposes `keep`; the product rule has the final say. */
export function enforceKeepRule(s: UnitSummary): UnitSummary {
  const allowed = (s.kind === "feature" && s.significance >= 2) || (s.kind === "fix" && s.significance >= 3);
  if (s.keep && !allowed) return { ...s, keep: false, dropReason: s.dropReason ?? `${s.kind} below significance bar` };
  return s;
}

export async function synthesizeFeatures(
  llm: LLMProvider,
  kept: WorkUnit[],
  summaries: Map<string, UnitSummary>,
  repos: Map<string, RepoInfo>,
  progress: ProgressFn,
  cache?: KVCache,
): Promise<SynthesisResult> {
  const byRepo = new Map<string, WorkUnit[]>();
  for (const u of kept) byRepo.set(u.repo, [...(byRepo.get(u.repo) ?? []), u]);

  const features: Feature[] = [];
  const repoSummaries: RepoSummary[] = [];
  const foundationIds = new Set<string>();
  let i = 0;

  for (const [repo, units] of byRepo) {
    i++;
    progress({ stage: "synthesize", message: `Figuring out what you built in ${repo} (${i}/${byRepo.size})…`, done: i, total: byRepo.size });
    const r = await synthesizeRepo(llm, repo, units, summaries, repos.get(repo), features, cache);
    features.push(...r.features);
    if (r.repoSummary) repoSummaries.push(r.repoSummary);
    r.foundationIds.forEach((id) => foundationIds.add(id));
  }

  const { features: complete, attached, unassigned } = attachUnassigned(features, kept, summaries, foundationIds);
  return { features: complete, repoSummaries, foundationIds, attached, unassigned };
}

/** Synthesize one repo's kept units into features (one or more cached LLM calls). */
export async function synthesizeRepo(
  llm: LLMProvider,
  repo: string,
  units: WorkUnit[],
  summaries: Map<string, UnitSummary>,
  info: RepoInfo | undefined,
  existing: Feature[],
  cache?: KVCache,
): Promise<{ features: Feature[]; repoSummary: RepoSummary | null; foundationIds: string[] }> {
  const sorted = [...units].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const validIds = new Set(sorted.map((u) => u.id));
  const unitMap = new Map(sorted.map((u) => [u.id, u]));
  const features: Feature[] = [];
  const foundationIds = new Set<string>();
  let summary: RepoSummary | null = null;

  const context = renderRepoContext(repo, info);
  const rendered = sorted.map((u) => ({ unit: u, text: renderKeptUnit(u, summaries.get(u.id)!) }));
  const budget = llm.limits.maxRequestTokens - estimateTokens(SYNTHESIZE_SYSTEM) - estimateTokens(context) - 200;
  const groups = packByTokens(rendered, (r) => estimateTokens(r.text) + 10, Math.max(500, budget), 100);

  for (const group of groups) {
    const { value: res, model } = await cachedStructured(llm, cache, "syn", {
      task: "synthesize-features",
      system: SYNTHESIZE_SYSTEM,
      prompt: synthesizePrompt(context, group.map((r) => r.text)),
      zod: RepoFeaturesZ,
      jsonSchema: RepoFeaturesSchema,
    });
    if (!summary) summary = { repo, ...res.repoSummary, foundation: null, foundationUnitIds: [] };
    if (res.foundation) {
      const ids = resolveIds(res.foundation.unitIds, validIds);
      ids.forEach((id) => foundationIds.add(id));
      summary.foundationUnitIds.push(...ids);
      summary.foundation = summary.foundation ? `${summary.foundation} ${res.foundation.summary}` : res.foundation.summary;
    }

    // A unit may feed several features (split mixed commits); only de-dupe within a feature.
    for (const f of res.features) {
      const ids = resolveIds(f.unitIds, validIds);
      if (!ids.length) continue;
      const feature: Feature = {
        id: uniqueId(`${repo}::${slug(f.name)}`, [...existing, ...features]),
        repo,
        name: f.name,
        oneLiner: f.oneLiner,
        description: f.description,
        whyItMatters: f.whyItMatters,
        kind: f.kind,
        unitIds: ids,
        startDate: "",
        endDate: "",
        techTags: f.techTags.slice(0, 5),
        model,
      };
      setDates(feature, unitMap);
      features.push(feature);
    }
  }
  return { features, repoSummary: summary, foundationIds: [...foundationIds] };
}

/** Map model-written unit IDs to real ones (tolerating shortened IDs), de-duplicated, unknowns dropped. */
function resolveIds(returned: string[], validIds: Set<string>): string[] {
  return [...new Set(returned.map((id) => resolveUnitId(id, validIds)).filter((id): id is string => !!id))];
}

export interface SynthesisResult {
  features: Feature[];
  repoSummaries: RepoSummary[];
  /** Units folded into a product's foundation instead of a feature. */
  foundationIds: Set<string>;
  /** Significance >= 3 units the model left out, placed by the safety net. */
  attached: AttachResult["attached"];
  /** Lower-significance kept units that ended up in nothing (report only). */
  unassigned: string[];
}

/** Step 4b: describe each product and pick its highlight features (one or two cached LLM calls). */
export async function describeProducts(
  llm: LLMProvider,
  groups: ProductGroup[],
  features: RankedFeature[],
  repoSummaries: RepoSummary[],
  kept: WorkUnit[],
  repos: Map<string, RepoInfo>,
  progress: ProgressFn,
  cache?: KVCache,
): Promise<Product[]> {
  progress({ stage: "products", message: `Putting together ${groups.length} products…` });
  const featuresByRepo = new Map<string, RankedFeature[]>();
  for (const f of features) featuresByRepo.set(f.repo, [...(featuresByRepo.get(f.repo) ?? []), f]);
  const summaryByRepo = new Map(repoSummaries.map((r) => [r.repo, r]));

  const rendered = groups.map((g) => {
    const fs = g.repos.flatMap((r) => featuresByRepo.get(r) ?? []).sort((a, b) => b.score - a.score);
    const lines = [
      `productId: ${g.id}`,
      `Repos: ${g.repos.join(", ")} (${g.owned ? "owned by the developer" : "someone else's project the developer contributed to"})`,
      `Platforms: ${g.platforms.join(", ")}`,
      ...g.repos.flatMap((r) => {
        const s = summaryByRepo.get(r);
        const info = repos.get(r);
        return [
          info?.description ? `${r} description: ${info.description}` : "",
          s ? `${r}: ${s.whatItIs} ${s.contribution}` : "",
          s?.foundation ? `${r} foundation: ${s.foundation}` : "",
        ];
      }),
      fs.length ? `Features:\n${fs.map((f) => `- ${f.id} | ${f.name}: ${f.oneLiner} (${f.kind}, score ${f.score})`).join("\n")}` : "Features: none",
    ];
    return { group: g, features: fs, text: lines.filter(Boolean).join("\n") };
  });

  const budget = llm.limits.maxRequestTokens - estimateTokens(PRODUCTS_SYSTEM) - 300;
  const batches = packByTokens(rendered, (r) => estimateTokens(r.text) + 10, Math.max(500, budget), 20);
  const described = new Map<string, { name: string; tagline: string; whatItIs: string; highlightFeatureIds: string[] }>();
  for (const batch of batches) {
    const { value } = await cachedStructured(llm, cache, "prd", {
      task: "describe-products",
      system: PRODUCTS_SYSTEM,
      prompt: productsPrompt(batch.map((b) => b.text)),
      zod: ProductsZ,
      jsonSchema: ProductsSchema,
    });
    for (const p of value.products) described.set(p.productId, p);
  }

  return rendered.map(({ group, features: fs }) => {
    const d = described.get(group.id);
    const ownIds = new Set(fs.map((f) => f.id));
    // Highlights: the model's picks (validated), topped up from the best-ranked features.
    const highlights = [...new Set((d?.highlightFeatureIds ?? []).filter((id) => ownIds.has(id)))];
    for (const f of fs) if (highlights.length < Math.min(2, fs.length) && !highlights.includes(f.id)) highlights.push(f.id);

    const repoSet = new Set(group.repos);
    const dates = kept
      .filter((u) => repoSet.has(u.repo))
      .flatMap((u) => [u.createdAt, u.mergedAt].filter((x): x is string => !!x))
      .sort();
    const firstSummary = summaryByRepo.get(group.repos[0]!);
    return {
      ...group,
      name: d?.name?.trim() || group.name,
      tagline: d?.tagline ?? fs[0]?.oneLiner ?? "",
      whatItIs: d?.whatItIs ?? firstSummary?.whatItIs ?? "",
      foundation: group.repos.map((r) => summaryByRepo.get(r)?.foundation).filter((x): x is string => !!x),
      featureIds: fs.map((f) => f.id),
      highlightFeatureIds: highlights.slice(0, 3),
      startDate: dates[0] ?? "",
      endDate: dates[dates.length - 1] ?? "",
    };
  });
}

/**
 * generateStructured with a result cache keyed by the exact request, so a crashed or
 * quota-stopped run resumes where it left off instead of repeating LLM calls.
 */
export async function cachedStructured<T>(
  llm: LLMProvider,
  cache: KVCache | undefined,
  prefix: string,
  req: StructuredRequest<T>,
): Promise<{ value: T; model: string }> {
  const key = `${prefix}:${await sha256([PROMPT_VERSION, req.task, req.system, req.prompt].join("\n"))}`;
  if (cache) {
    const hit = await cache.get<{ value: unknown; model: string }>(key);
    if (hit) {
      const parsed = req.zod.safeParse(hit.value);
      if (parsed.success) return { value: parsed.data, model: hit.model };
    }
  }
  const value = await llm.generateStructured(req);
  const entry = { value, model: llm.lastServedBy ?? llm.name };
  await cache?.set(key, entry);
  return entry;
}

function renderRepoContext(repo: string, info: RepoInfo | undefined): string {
  if (!info) return `Repo: ${repo}`;
  const langs = Object.keys(info.languages).slice(0, 6).join(", ");
  return [
    `Repo: ${repo} (${info.owned ? "owned by the developer" : "external project the developer contributed to"}, ${info.stars} stars${info.isFork ? ", fork" : ""})`,
    info.description ? `Description: ${info.description}` : "",
    info.topics.length ? `Topics: ${info.topics.join(", ")}` : "",
    langs ? `Languages: ${langs}` : "",
    info.readmeExcerpt ? `README excerpt:\n${truncate(info.readmeExcerpt, 1200)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function renderKeptUnit(u: WorkUnit, s: UnitSummary): string {
  return [
    `ID: ${u.id}`,
    `Date: ${u.createdAt.slice(0, 10)}${u.mergedAt ? ` → ${u.mergedAt.slice(0, 10)}` : ""}`,
    `Title: ${u.title}`,
    `Kind: ${s.kind}, significance ${s.significance}, area: ${s.area}`,
    `Summary: ${s.summary}`,
    s.userFacingCapability ? `Capability: ${s.userFacingCapability}` : "",
    s.techUsed.length ? `Tech: ${s.techUsed.join(", ")}` : "",
    `Size: ${effective(u)} effective lines`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function computeStats(
  disc: { totalCommitContributions: number; totalPullRequestContributions: number },
  prs: { mergedAt: string | null }[],
  repoInfos: RepoInfo[],
  units: WorkUnit[],
  kept: WorkUnit[],
  features: RankedFeature[],
  products: RankedProduct[],
): YearStats {
  // Language share: repo languages weighted by kept work in that repo.
  const keptPerRepo = new Map<string, number>();
  for (const u of kept) keptPerRepo.set(u.repo, (keptPerRepo.get(u.repo) ?? 0) + effective(u));
  const langTotals = new Map<string, number>();
  for (const r of repoInfos) {
    const w = keptPerRepo.get(r.fullName) ?? 0;
    const total = Object.values(r.languages).reduce((a, b) => a + b, 0);
    if (!w || !total) continue;
    for (const [lang, bytes] of Object.entries(r.languages)) langTotals.set(lang, (langTotals.get(lang) ?? 0) + (w * bytes) / total);
  }
  const langSum = [...langTotals.values()].reduce((a, b) => a + b, 0) || 1;

  return {
    totalCommitContributions: disc.totalCommitContributions,
    totalPullRequestContributions: disc.totalPullRequestContributions,
    prsMerged: prs.filter((p) => p.mergedAt).length,
    reposTouched: new Set(units.map((u) => u.repo)).size,
    unitsAnalyzed: units.length,
    unitsKept: kept.length,
    productsShipped: products.filter((p) => p.owned).length,
    featuresShipped: features.filter((f) => f.kind === "feature").length,
    relevantFixes: features.filter((f) => f.kind === "fix").length,
    effectiveLinesInFeatures: features.reduce((n, f) => n + f.stats.effectiveLines, 0),
    languages: [...langTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, v]) => ({ name, share: Math.round((v / langSum) * 100) / 100 })),
  };
}

export function countTech(features: RankedFeature[], summaries: UnitSummary[]): { name: string; count: number }[] {
  const counts = new Map<string, { name: string; count: number }>();
  const add = (t: string, n: number) => {
    const key = t.trim().toLowerCase();
    if (!key) return;
    const e = counts.get(key) ?? { name: t.trim(), count: 0 };
    e.count += n;
    counts.set(key, e);
  };
  for (const f of features) f.techTags.forEach((t) => add(t, 2));
  for (const s of summaries) s.techUsed.forEach((t) => add(t, 1));
  return [...counts.values()].sort((a, b) => b.count - a.count);
}

export function effective(u: WorkUnit): number {
  return u.files.filter((f) => !isNoisePath(f.path)).reduce((n, f) => n + f.additions + f.deletions, 0);
}

