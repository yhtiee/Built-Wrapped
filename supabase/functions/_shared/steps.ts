// The pipeline as a resumable step machine. Each runStep() call does a bounded amount of work
// (one GitHub slice, one LLM batch, one repo), saves its output to a WrapStore and returns the next job.
// The Edge Function worker runs one step per queue message; the CLI runs them back to back (runPipeline).

import type { DroppedUnit, FileChange, KVCache, Progress, RankedFeature, RepoInfo, UnitSummary, WorkUnit } from "./types.ts";
import type { GitHubClient } from "./github/client.ts";
import { estimateTokens, LLMAuthError, LLMQuotaError, type LLMProvider } from "./llm/provider.ts";
import { discover, getRepoInfo, searchAuthoredPRs } from "./github/discover.ts";
import { getCommitFiles, getPRFiles, listAuthoredCommits } from "./github/changes.ts";
import { commitsToUnits, isPRMergeCommit, prToUnit, renderUnitForLLM } from "./analysis/units.ts";
import { prefilter } from "./analysis/prefilter.ts";
import { rankFeatures } from "./analysis/rank.ts";
import { attachUnassigned, groupRepos, rankProducts } from "./analysis/products.ts";
import { NARRATE_SYSTEM, narratePrompt, PROMPT_VERSION, SUMMARIZE_SYSTEM, summarizePrompt } from "./llm/prompts.ts";
import { NarrativeSchema, NarrativeZ, UnitSummaryBatchSchema, UnitSummaryBatchZ } from "./llm/schemas.ts";
import { buildSlides, type Narrative } from "./slides.ts";
import { chunk, mapLimit, packByTokens, sha256, sleep } from "./util.ts";
import {
  cachedStructured,
  computeStats,
  countTech,
  DEFAULT_OPTIONS,
  describeProducts,
  effective,
  enforceKeepRule,
  synthesizeRepo,
  type PipelineDeps,
  type PipelineOptions,
  type WrapResult,
} from "./pipeline.ts";
import {
  MemoryWrapStore,
  type Job,
  type PipelineState,
  type Slice,
  type StepName,
  type StoredUnit,
  type WrapStatus,
  type WrapStore,
} from "./store.ts";

/** PRs whose files are fetched in one `units` step. */
export const PRS_PER_SLICE = 15;
/** A unit gets this many LLM attempts (a batch, then alone) before it's dropped as "no verdict". */
const MAX_SUMMARY_ATTEMPTS = 2;

export interface StepContext {
  gh: GitHubClient;
  llm: LLMProvider;
  store: WrapStore;
  cache?: KVCache;
  options?: Partial<PipelineOptions>;
}

export interface StepResult {
  next: Job | null;
  /** Wait this long before running `next` (rate limits). */
  delayMs?: number;
}

const STATUS: Record<StepName, WrapStatus> = {
  discover: "discovering",
  units: "reading",
  summarize: "summarizing",
  synthesize: "synthesizing",
  products: "products",
  narrate: "narrating",
};

export async function runStep(ctx: StepContext, job: Job): Promise<StepResult> {
  const opts: PipelineOptions = { ...DEFAULT_OPTIONS, ...ctx.options };
  const state = await ctx.store.getState();

  // Progress updates are queued so steps can report synchronously; they're flushed in order before returning.
  let flushing: Promise<void> = Promise.resolve();
  const progress = (p: Progress) => {
    flushing = flushing.then(() => ctx.store.setProgress(STATUS[job.step], p));
  };

  const gh0 = ctx.gh.requestCount;
  const llm0 = ctx.llm.requestCount;
  const usage0 = { ...ctx.llm.usage };
  let accounted = false;
  const account = () => {
    if (accounted) return;
    accounted = true;
    state.counters.github += ctx.gh.requestCount - gh0;
    state.counters.llm += ctx.llm.requestCount - llm0;
    for (const [k, v] of Object.entries(ctx.llm.usage)) state.counters.usage[k] = (state.counters.usage[k] ?? 0) + v - (usage0[k] ?? 0);
  };

  try {
    let next: Job | null;
    switch (job.step) {
      case "discover":
        next = await stepDiscover(ctx, state, opts, progress);
        break;
      case "units":
        next = await stepUnits(ctx, state, opts, job.cursor ?? 0, progress);
        break;
      case "summarize":
        next = await stepSummarize(ctx, state, opts, job.cursor ?? 0, progress);
        break;
      case "synthesize":
        next = await stepSynthesize(ctx, state, job.cursor ?? 0, progress);
        break;
      case "products":
        next = await stepProducts(ctx, state, progress);
        break;
      case "narrate":
        next = await stepNarrate(ctx, state, opts, progress, account);
        break;
    }
    account();
    await ctx.store.setState(state);
    await flushing;
    return { next };
  } catch (e) {
    await flushing.catch(() => {});
    // A short rate limit: retry the same step later instead of sleeping inside a time-limited worker.
    // Anything done before the error is in the LLM cache, so the retry doesn't repeat it.
    if (e instanceof LLMQuotaError && !e.daily) {
      account();
      await ctx.store.setState(state);
      await ctx.store.setProgress(STATUS[job.step], {
        stage: job.step,
        message: `Waiting for the AI models to free up (about ${Math.max(1, Math.round(e.retryAfterMs / 1000))}s)…`,
      });
      return { next: job, delayMs: Math.max(1000, e.retryAfterMs) };
    }
    throw e;
  }
}

/** Run every step in-process (CLI and tests). Same code path as the queue workers. */
export async function runPipeline(login: string, year: number, deps: PipelineDeps & { store?: WrapStore }): Promise<WrapResult> {
  const store =
    deps.store ?? new MemoryWrapStore(login, year, deps.onProgress ? (p) => deps.onProgress!(p) : undefined);
  const ctx: StepContext = { gh: deps.gh, llm: deps.llm, store, cache: deps.cache, options: deps.options };
  let job: Job | null = { step: "discover" };
  while (job) {
    const r: StepResult = await runStep(ctx, job);
    if (r.delayMs && r.next) await sleep(r.delayMs);
    job = r.next;
  }
  if (store instanceof MemoryWrapStore && store.result) return store.result;
  throw new Error("Pipeline finished without a result");
}

// ---------------------------------------------------------------------------

async function stepDiscover(ctx: StepContext, state: PipelineState, opts: PipelineOptions, progress: (p: Progress) => void): Promise<Job> {
  progress({ stage: "discover", message: `Looking up ${state.login}'s ${state.year} on GitHub…` });
  const disc = await discover(ctx.gh, state.login, state.year);
  const prs = await searchAuthoredPRs(ctx.gh, disc.profile.login, state.year, opts.maxPRs);

  const repoWeight = new Map<string, number>();
  for (const r of disc.repos) repoWeight.set(r.repo, (repoWeight.get(r.repo) ?? 0) + r.commitCount + 3 * r.prCount);
  for (const pr of prs) repoWeight.set(pr.repo, (repoWeight.get(pr.repo) ?? 0) + 3);
  const selected = [...repoWeight.entries()].sort((a, b) => b[1] - a[1]).slice(0, opts.maxRepos).map(([r]) => r);

  progress({ stage: "discover", message: `Found ${prs.length} PRs across ${selected.length} repos. Reading repos…` });
  const repoInfos = (
    await mapLimit(selected, opts.githubConcurrency, (r) => getRepoInfo(ctx.gh, r, disc.profile.login))
  ).filter((r): r is RepoInfo => !!r);

  const repoSet = new Set(repoInfos.map((r) => r.fullName));
  const prIndexes = prs.map((p, i) => (repoSet.has(p.repo) ? i : -1)).filter((i) => i >= 0);
  const commitRepos = disc.repos.filter((c) => c.commitCount > 0 && repoSet.has(c.repo)).map((c) => c.repo);
  const slices: Slice[] = [
    ...chunk(prIndexes, PRS_PER_SLICE).map((idx): Slice => ({ kind: "prs", prIndexes: idx })),
    ...commitRepos.map((repo): Slice => ({ kind: "commits", repo })),
  ];

  state.profile = disc.profile;
  state.login = disc.profile.login;
  state.totals = { commits: disc.totalCommitContributions, pullRequests: disc.totalPullRequestContributions };
  state.contributions = disc.repos;
  state.prs = prs;
  state.repoInfos = repoInfos;
  state.slices = slices;
  state.commitBudget = opts.maxDirectCommits;
  return slices.length ? { step: "units", cursor: 0 } : { step: "summarize", cursor: 0 };
}

async function stepUnits(
  ctx: StepContext,
  state: PipelineState,
  opts: PipelineOptions,
  cursor: number,
  progress: (p: Progress) => void,
): Promise<Job> {
  const slices = state.slices ?? [];
  const slice = slices[cursor];
  const prs = state.prs ?? [];
  let units: WorkUnit[] = [];

  if (slice?.kind === "prs") {
    const totalPRs = slices.filter((s) => s.kind === "prs").reduce((n, s) => n + (s.kind === "prs" ? s.prIndexes.length : 0), 0);
    const before = slices.slice(0, cursor).reduce((n, s) => n + (s.kind === "prs" ? s.prIndexes.length : 0), 0);
    progress({ stage: "units", message: `Reading ${totalPRs} pull requests…`, done: before, total: totalPRs });
    units = await mapLimit(slice.prIndexes, opts.githubConcurrency, async (i) => {
      const pr = prs[i]!;
      return prToUnit(pr, await getPRFiles(ctx.gh, pr.repo, pr.number));
    });
  } else if (slice?.kind === "commits" && (state.commitBudget ?? 0) > 0) {
    // Direct commits only: not part of any of the user's PRs, not a PR merge commit.
    const repo = slice.repo;
    const prShas = new Set(prs.flatMap((p) => p.commits.map((c) => c.oid)));
    const prNumbers = new Set(prs.filter((p) => p.repo === repo).map((p) => p.number));
    const commits = (await listAuthoredCommits(ctx.gh, repo, state.login, state.year, 500)).filter(
      (c) => c.parents <= 1 && !prShas.has(c.sha) && !isPRMergeCommit(c.message, prNumbers),
    );
    const take = commits.slice(0, state.commitBudget);
    state.commitBudget = (state.commitBudget ?? 0) - take.length;
    if (take.length) {
      progress({ stage: "units", message: `Reading ${take.length} direct commits in ${repo}…` });
      const withFiles = await mapLimit(take, opts.githubConcurrency, async (c) => ({
        ...c,
        files: await getCommitFiles(ctx.gh, repo, c.sha),
      }));
      units = commitsToUnits(repo, state.login, withFiles);
    }
  }

  // Patches are only needed here: prefilter, then the rendered LLM input. Neither the patches nor
  // (after the run) the rendered input are kept.
  const stored: StoredUnit[] = [];
  for (const unit of units) {
    const verdict = prefilter(unit, opts.prefilter);
    const llmInput = verdict.keep ? renderUnitForLLM(unit) : null;
    stored.push({
      unit: stripPatches(unit),
      prefilter: verdict,
      llmInput,
      inputHash: llmInput ? await sha256(PROMPT_VERSION + "\n" + llmInput) : null,
      summary: null,
      attempts: 0,
    });
  }
  await ctx.store.putUnits(stored);

  if (cursor + 1 < slices.length) return { step: "units", cursor: cursor + 1 };
  const all = await ctx.store.getUnits();
  const candidates = all.filter((u) => u.prefilter.keep).length;
  progress({ stage: "filter", message: `${all.length} pieces of work found; ${candidates} look substantial enough to analyze.` });
  return { step: "summarize", cursor: 0 };
}

async function stepSummarize(
  ctx: StepContext,
  state: PipelineState,
  opts: PipelineOptions,
  cursor: number,
  progress: (p: Progress) => void,
): Promise<Job> {
  void state;
  const all = await ctx.store.getUnits();
  const candidates = all.filter((u) => u.prefilter.keep);

  // First pass only: take everything the shared cache already knows.
  if (cursor === 0 && ctx.cache) {
    const hits: StoredUnit[] = [];
    for (const u of candidates) {
      if (u.summary || !u.inputHash) continue;
      const hit = await ctx.cache.get<UnitSummary>("sum:" + u.inputHash);
      if (hit) {
        u.summary = { ...hit, unitId: u.unit.id };
        hits.push(u);
      }
    }
    if (hits.length) await ctx.store.putUnits(hits);
  }

  const open = candidates.filter((u) => !u.summary && u.llmInput && u.attempts < MAX_SUMMARY_ATTEMPTS);
  const done = candidates.length - open.length;
  if (!open.length) {
    const kept = candidates.filter((u) => u.summary?.keep).length;
    progress({ stage: "summarize", message: `${kept} features and fixes that mattered. Connecting the dots…`, done, total: candidates.length });
    return { step: "synthesize", cursor: 0 };
  }

  // Fresh units go in packed batches; units a batch didn't answer are retried one at a time.
  const fresh = open.filter((u) => u.attempts === 0);
  const pool = fresh.length ? fresh : open;
  const size = fresh.length ? opts.summarizeBatchSize : 1;
  const budget = ctx.llm.limits.maxRequestTokens - estimateTokens(SUMMARIZE_SYSTEM) - 200;
  const batch = packByTokens(pool, (u) => estimateTokens(u.llmInput!) + 20, budget, size)[0]!;
  progress({ stage: "summarize", message: `Understanding your work (${done}/${candidates.length})…`, done, total: candidates.length });

  try {
    const res = await ctx.llm.generateStructured({
      task: "summarize-units",
      system: SUMMARIZE_SYSTEM,
      prompt: summarizePrompt(batch.map((u) => u.llmInput!)),
      zod: UnitSummaryBatchZ,
      jsonSchema: UnitSummaryBatchSchema,
    });
    const model = ctx.llm.lastServedBy ?? ctx.llm.name;
    const byId = new Map(res.units.map((s) => [s.unitId, s]));
    for (const u of batch) {
      const s = byId.get(u.unit.id);
      u.attempts++;
      if (!s) continue;
      u.summary = enforceKeepRule({ ...s, unitId: u.unit.id, model });
      await ctx.cache?.set("sum:" + u.inputHash, u.summary);
    }
  } catch (e) {
    // Out of quota or misconfigured everywhere: let runStep / the worker decide.
    if (e instanceof LLMQuotaError || e instanceof LLMAuthError) throw e;
    const msg = (e as Error).message.slice(0, 120);
    progress({
      stage: "summarize",
      message: batch.length === 1 ? `Skipping ${batch[0]!.unit.id}: ${msg}` : `Batch failed (${msg}); retrying units one by one.`,
    });
    // A failed batch costs its units one attempt; they're retried alone.
    for (const u of batch) u.attempts = Math.max(u.attempts + 1, batch.length === 1 ? MAX_SUMMARY_ATTEMPTS : 1);
  }
  await ctx.store.putUnits(batch);
  return { step: "summarize", cursor: cursor + 1 };
}

async function stepSynthesize(ctx: StepContext, state: PipelineState, cursor: number, progress: (p: Progress) => void): Promise<Job> {
  const all = await ctx.store.getUnits();
  const kept = all.filter((u) => u.summary?.keep).map((u) => u.unit);
  const summaries = summaryMap(all);

  if (cursor === 0) {
    state.synthRepos = [...new Set(kept.map((u) => u.repo))];
    state.features = [];
    state.repoSummaries = [];
    state.foundationIds = [];
  }
  const repos = state.synthRepos ?? [];
  const repo = repos[cursor];
  if (repo) {
    progress({ stage: "synthesize", message: `Figuring out what you built in ${repo} (${cursor + 1}/${repos.length})…`, done: cursor + 1, total: repos.length });
    const info = state.repoInfos?.find((r) => r.fullName === repo);
    const r = await synthesizeRepo(ctx.llm, repo, kept.filter((u) => u.repo === repo), summaries, info, state.features!, ctx.cache);
    state.features!.push(...r.features);
    if (r.repoSummary) state.repoSummaries!.push(r.repoSummary);
    state.foundationIds!.push(...r.foundationIds);
  }
  if (cursor + 1 < repos.length) return { step: "synthesize", cursor: cursor + 1 };

  const { features, attached, unassigned } = attachUnassigned(state.features ?? [], kept, summaries, new Set(state.foundationIds ?? []));
  state.features = features;
  state.attached = attached;
  state.unassigned = unassigned;
  return { step: "products" };
}

async function stepProducts(ctx: StepContext, state: PipelineState, progress: (p: Progress) => void): Promise<Job> {
  const all = await ctx.store.getUnits();
  const kept = all.filter((u) => u.summary?.keep).map((u) => u.unit);
  const summaries = summaryMap(all);
  const unitMap = new Map(all.map((u) => [u.unit.id, u.unit]));
  const repoInfos = state.repoInfos ?? [];
  const repos = new Map(repoInfos.map((r) => [r.fullName, r]));

  const ranked = rankFeatures(state.features ?? [], unitMap, summaries, repos);
  const keptRepos = new Set(kept.map((u) => u.repo));
  const groups = groupRepos(repoInfos.filter((r) => keptRepos.has(r.fullName)));
  const described = groups.length
    ? await describeProducts(ctx.llm, groups, ranked, state.repoSummaries ?? [], kept, repos, progress, ctx.cache)
    : [];
  state.rankedFeatures = ranked;
  state.products = rankProducts(described, ranked, kept, repos);
  return { step: "narrate" };
}

async function stepNarrate(
  ctx: StepContext,
  state: PipelineState,
  opts: PipelineOptions,
  progress: (p: Progress) => void,
  account: () => void,
): Promise<null> {
  progress({ stage: "narrate", message: "Writing your story…" });
  const all = await ctx.store.getUnits();
  const units = all.map((u) => u.unit);
  const kept = all.filter((u) => u.summary?.keep);
  const summaries = summaryMap(all);
  const ranked: RankedFeature[] = state.rankedFeatures ?? [];
  const products = state.products ?? [];
  const profile = state.profile!;
  const year = state.year;
  const featureById = new Map(ranked.map((f) => [f.id, f]));

  const stats = computeStats(
    { totalCommitContributions: state.totals?.commits ?? 0, totalPullRequestContributions: state.totals?.pullRequests ?? 0 },
    state.prs ?? [],
    state.repoInfos ?? [],
    units,
    kept.map((u) => u.unit),
    ranked,
    products,
  );
  const techCounts = countTech(ranked, kept.map((u) => u.summary!));

  const narrative: Narrative = products.length
    ? (
        await cachedStructured(ctx.llm, ctx.cache, "nar", {
          task: "narrate",
          system: NARRATE_SYSTEM,
          prompt: narratePrompt({
            name: profile.name ?? profile.login,
            year,
            stats: { products: stats.productsShipped, features: stats.featuresShipped, fixes: stats.relevantFixes, prsMerged: stats.prsMerged },
            products: products.slice(0, 8).map((p) => ({
              name: p.name,
              tagline: p.tagline,
              platforms: p.platforms,
              ownProject: p.owned,
              highlights: p.highlightFeatureIds.map((id) => featureById.get(id)?.name).filter(Boolean),
            })),
            topTech: techCounts.slice(0, 6).map((t) => t.name),
          }),
          zod: NarrativeZ,
          jsonSchema: NarrativeSchema,
          temperature: 0.6,
        })
      ).value
    : {
        headline: `${year}: the groundwork year`,
        archetype: { label: "The Quiet Builder", reason: "No major public features were detected this year." },
        outroLine: "Next year's wrap starts with your next commit.",
      };

  const slides = buildSlides({ profile, year, stats, products, features: ranked, techCounts, narrative, heroCount: opts.heroCount });

  const dropped: DroppedUnit[] = [
    ...all
      .filter((u) => !u.prefilter.keep)
      .map((u) => drop(u, "prefilter", u.prefilter.reason ?? "too small")),
    ...all
      .filter((u) => u.prefilter.keep && !u.summary?.keep)
      .map((u) =>
        drop(
          u,
          "llm",
          u.summary
            ? `${u.summary.kind}, significance ${u.summary.significance}: ${u.summary.dropReason ?? "not a feature or relevant fix"}`
            : "no verdict from model",
        ),
      ),
  ];

  account(); // fold this step's request counts into the totals before writing meta
  const result: WrapResult = {
    profile,
    year,
    stats,
    repos: state.repoInfos ?? [],
    repoSummaries: state.repoSummaries ?? [],
    units: units.map(({ files: _files, ...rest }) => rest),
    unitFiles: Object.fromEntries(units.map((u) => [u.id, u.files.map((f) => ({ path: f.path, additions: f.additions, deletions: f.deletions }))])),
    dropped,
    summaries: [...summaries.values()],
    products,
    features: ranked,
    foundationUnitIds: state.foundationIds ?? [],
    attachedUnits: state.attached ?? [],
    unassignedKeptUnits: (state.unassigned ?? []).map((id) => {
      const s = summaries.get(id)!;
      return { unitId: id, title: all.find((u) => u.unit.id === id)?.unit.title ?? "", summary: s.summary, significance: s.significance };
    }),
    narrative,
    slides,
    meta: {
      model: ctx.llm.name,
      githubRequests: state.counters.github,
      llmRequests: state.counters.llm,
      llmUsage: { ...state.counters.usage },
      durationMs: Date.now() - state.counters.startedAt,
      promptVersion: PROMPT_VERSION,
    },
  };
  progress({ stage: "done", message: `Done: ${products.length} products, ${ranked.length} features.` });
  await ctx.store.setResult(result);
  await ctx.store.clearLlmInputs();
  return null;
}

// ---------------------------------------------------------------------------

function stripPatches(u: WorkUnit): WorkUnit {
  return { ...u, files: u.files.map(({ patch: _p, ...f }): FileChange => f) };
}

function summaryMap(all: StoredUnit[]): Map<string, UnitSummary> {
  return new Map(all.filter((u) => u.summary).map((u) => [u.unit.id, u.summary!]));
}

function drop(u: StoredUnit, stage: "prefilter" | "llm", reason: string): DroppedUnit {
  return {
    unitId: u.unit.id,
    repo: u.unit.repo,
    title: u.unit.title,
    url: u.unit.url,
    stage,
    reason,
    effectiveLines: stage === "prefilter" ? u.prefilter.effectiveLines : effective(u.unit),
  };
}
