import { describe, expect, it } from "vitest";
import { runStep, type StepContext } from "../supabase/functions/_shared/steps.ts";
import { MemoryWrapStore, type StoredUnit } from "../supabase/functions/_shared/store.ts";
import type { GitHubClient } from "../supabase/functions/_shared/github/client.ts";
import { LLMQuotaError, type LLMProvider, type StructuredRequest } from "../supabase/functions/_shared/llm/provider.ts";
import { FallbackProvider, type ModelState } from "../supabase/functions/_shared/llm/fallback.ts";
import { prefilter } from "../supabase/functions/_shared/analysis/prefilter.ts";
import { renderUnitForLLM } from "../supabase/functions/_shared/analysis/units.ts";
import { buildSlides, isSensitiveFix } from "../supabase/functions/_shared/slides.ts";
import { importKey, open, seal } from "../supabase/functions/_shared/crypto.ts";
import type { RankedFeature, RankedProduct, RepoInfo, YearStats } from "../supabase/functions/_shared/types.ts";
import { file, unit } from "./helpers.ts";

const repoInfo: RepoInfo = {
  fullName: "me/app", owner: "me", name: "app", owned: true, isFork: false, stars: 0, description: "An app",
  topics: [], languages: { TypeScript: 1000 }, readmeExcerpt: null, defaultBranch: "main",
};

const units = [
  unit({ id: "pr:me/app#1", title: "Add team invitations" }),
  unit({ id: "pr:me/app#2", title: "Add billing", createdAt: "2026-05-01T10:00:00Z", files: [file("src/billing/stripe.ts", 300)] }),
  unit({ id: "pr:me/app#3", title: "Typo", files: [file("README.md", 1)] }),
];

/** A scripted LLM that answers by task. `summarizeOmit` ids are left out of summarize answers. */
function scriptedLLM(opts: { summarizeOmit?: string[]; failFirst?: Error } = {}): LLMProvider & { tasks: string[] } {
  let failed = false;
  return {
    name: "fake",
    limits: { maxRequestTokens: 100_000 },
    requestCount: 0,
    usage: {},
    lastServedBy: "fake",
    tasks: [],
    async generateStructured<T>(req: StructuredRequest<T>): Promise<T> {
      this.requestCount++;
      this.tasks.push(req.task);
      if (opts.failFirst && !failed) {
        failed = true;
        throw opts.failFirst;
      }
      const ids = [...req.prompt.matchAll(/^ID: (\S+)/gm)].map((m) => m[1]!);
      switch (req.task) {
        case "summarize-units":
          return {
            units: ids
              .filter((id) => !opts.summarizeOmit?.includes(id))
              .map((unitId) => ({
                unitId, keep: true, dropReason: null, kind: "feature", summary: `did ${unitId}`, area: "app",
                userFacingCapability: "x", techUsed: ["Stripe"], significance: 4,
              })),
          } as T;
        case "synthesize-features":
          return {
            repoSummary: { whatItIs: "A team app", contribution: "Built it" },
            foundation: null,
            features: ids.map((id) => ({
              name: `Feature ${id}`, oneLiner: "one", description: "desc", whyItMatters: "why", kind: "feature", unitIds: [id], techTags: [],
            })),
          } as T;
        case "describe-products": {
          const productIds = [...req.prompt.matchAll(/^productId: (\S+)/gm)].map((m) => m[1]!);
          return { products: productIds.map((productId) => ({ productId, name: "Team App", tagline: "Teams", whatItIs: "An app", highlightFeatureIds: [] })) } as T;
        }
        case "narrate":
          return { headline: "A year of teams", archetype: { label: "The Builder", reason: "r" }, outroLine: "bye" } as T;
      }
      throw new Error("unexpected task " + req.task);
    },
  };
}

/** A store as the `units` step leaves it: units stored without patches, LLM input rendered. */
async function seededStore() {
  const store = new MemoryWrapStore("me", 2026);
  const stored: StoredUnit[] = units.map((u) => {
    const verdict = prefilter(u);
    return { unit: u, prefilter: verdict, llmInput: verdict.keep ? renderUnitForLLM(u) : null, inputHash: verdict.keep ? u.id : null, summary: null, attempts: 0 };
  });
  await store.putUnits(stored);
  const state = await store.getState();
  await store.setState({
    ...state,
    profile: { login: "me", name: "Me", avatarUrl: "" },
    totals: { commits: 10, pullRequests: 3 },
    prs: [],
    repoInfos: [repoInfo],
    slices: [],
  });
  return store;
}

const gh = { requestCount: 0 } as GitHubClient;

async function drive(ctx: StepContext, start: { step: "summarize"; cursor: number }) {
  const jobs: string[] = [];
  let job: Parameters<typeof runStep>[1] | null = start;
  while (job) {
    jobs.push(`${job.step}${job.cursor !== undefined ? ":" + job.cursor : ""}`);
    const r = await runStep(ctx, job);
    job = r.next;
  }
  return jobs;
}

describe("step machine", () => {
  it("runs summarize → narrate one bounded step at a time and clears LLM inputs", async () => {
    const store = await seededStore();
    const llm = scriptedLLM();
    const jobs = await drive({ gh, llm, store, options: { summarizeBatchSize: 1 } }, { step: "summarize", cursor: 0 });

    // Two candidates (the typo is prefiltered), one LLM call per summarize step, one repo.
    expect(jobs).toEqual(["summarize:0", "summarize:1", "summarize:2", "synthesize:0", "products", "narrate"]);
    expect(llm.tasks).toEqual(["summarize-units", "summarize-units", "synthesize-features", "describe-products", "narrate"]);
    expect(store.status).toBe("ready");
    const r = store.result!;
    expect(r.products.map((p) => p.name)).toEqual(["Team App"]);
    expect(r.features).toHaveLength(2);
    expect(r.dropped.map((d) => [d.unitId, d.stage])).toEqual([["pr:me/app#3", "prefilter"]]);
    expect(r.meta.llmRequests).toBe(5);
    expect(r.units[0]).not.toHaveProperty("files");
    expect([...store.units.values()].every((u) => u.llmInput === null)).toBe(true);
    expect([...store.units.values()].flatMap((u) => u.unit.files).some((f) => f.patch)).toBe(false);
  });

  it("turns a short rate limit into the same job with a delay, then resumes", async () => {
    const store = await seededStore();
    const llm = scriptedLLM({ failFirst: new LLMQuotaError("fake", 20_000, false, "slow down") });
    const ctx = { gh, llm, store };
    const r1 = await runStep(ctx, { step: "summarize", cursor: 0 });
    expect(r1).toEqual({ next: { step: "summarize", cursor: 0 }, delayMs: 20_000 });
    expect(store.status).toBe("summarizing");

    const r2 = await runStep(ctx, r1.next!);
    expect(r2.next).toEqual({ step: "summarize", cursor: 1 });
    expect([...store.units.values()].filter((u) => u.summary)).toHaveLength(2);
  });

  it("rethrows a daily quota error so the worker can fail the wrap", async () => {
    const store = await seededStore();
    const llm = scriptedLLM({ failFirst: new LLMQuotaError("fake", 0, true, "out for today") });
    await expect(runStep({ gh, llm, store }, { step: "summarize", cursor: 0 })).rejects.toThrow("out for today");
  });

  it("retries units a batch left out one at a time, then drops them with no verdict", async () => {
    const store = await seededStore();
    const llm = scriptedLLM({ summarizeOmit: ["pr:me/app#2"] });
    await drive({ gh, llm, store }, { step: "summarize", cursor: 0 });
    // One batch of 2, then a single retry for #2.
    expect(llm.tasks.filter((t) => t === "summarize-units")).toHaveLength(2);
    expect(store.result!.dropped.find((d) => d.unitId === "pr:me/app#2")?.reason).toBe("no verdict from model");
  });

  it("uses cached summaries instead of calling the model", async () => {
    const store = await seededStore();
    const cache = new Map<string, unknown>();
    const kv = { get: async <T,>(k: string) => cache.get(k) as T | undefined, set: async (k: string, v: unknown) => void cache.set(k, v) };
    await drive({ gh, llm: scriptedLLM(), store, cache: kv }, { step: "summarize", cursor: 0 });

    const again = await seededStore();
    const llm = scriptedLLM();
    await drive({ gh, llm, store: again, cache: kv }, { step: "summarize", cursor: 0 });
    expect(llm.requestCount).toBe(0);
    expect(again.result!.features).toHaveLength(2);
  });
});

describe("FallbackProvider shared state", () => {
  const model = (name: string, err?: Error): LLMProvider => ({
    name, limits: { maxRequestTokens: 1000 }, requestCount: 0, usage: {}, lastServedBy: null,
    async generateStructured<T>() {
      this.requestCount++;
      if (err) throw err;
      this.lastServedBy = name;
      return { by: name } as T;
    },
  });
  const req = { task: "t", system: "", prompt: "", zod: { safeParse: () => ({}) }, jsonSchema: {} } as unknown as StructuredRequest<{ by: string }>;

  it("skips a model another run found out of daily quota", async () => {
    const a = model("a");
    const fb = new FallbackProvider([a, model("b")], {
      now: () => 1000,
      state: { load: async () => ({ a: { until: 5000, reason: "daily" } }), save: async () => {} },
    });
    expect(await fb.generateStructured(req)).toEqual({ by: "b" });
    expect(a.requestCount).toBe(0);
  });

  it("ignores expired state and saves new cooldowns", async () => {
    const saved: Record<string, ModelState> = {};
    const fb = new FallbackProvider([model("a", new LLMQuotaError("a", 30_000, false, "rl")), model("b")], {
      now: () => 1000,
      state: { load: async () => ({ b: { until: 500, reason: "daily" } }), save: async (m, s) => void (saved[m] = s) },
    });
    expect(await fb.generateStructured(req)).toEqual({ by: "b" });
    expect(saved).toEqual({ a: { until: 31_000, reason: "rate" } });
  });
});

describe("fix-that-mattered guard", () => {
  const fix = (name: string, description = ""): RankedFeature => ({
    id: name, repo: "me/a", name, oneLiner: "", description, whyItMatters: "", kind: "fix", unitIds: [], startDate: "", endDate: "",
    techTags: [], score: 0.5, scoreBreakdown: {}, links: [], stats: { units: 1, effectiveLines: 10, files: 1, activeDays: 1, maxSignificance: 3 },
  });

  it("flags secret and malware clean-ups but not ordinary fixes", () => {
    expect(isSensitiveFix(fix("Remove hardcoded API key"))).toBe(true);
    expect(isSensitiveFix(fix("Security cleanup", "Removed an obfuscated remote code execution snippet"))).toBe(true);
    expect(isSensitiveFix(fix("Fix memory leak in chat stream"))).toBe(false);
    expect(isSensitiveFix(fix("Fix payment retries"))).toBe(false);
  });

  it("picks the next fix for the slide", () => {
    const features = [fix("Remove leaked secrets"), fix("Fix payment retries")];
    const slides = buildSlides({
      profile: { login: "me", name: null, avatarUrl: "" }, year: 2026, stats: {} as YearStats, products: [] as RankedProduct[],
      features, techCounts: [], narrative: { headline: "", archetype: { label: "", reason: "" }, outroLine: "" }, heroCount: 3,
    });
    const s = slides.find((x) => x.type === "fix_that_mattered");
    expect(s && s.type === "fix_that_mattered" && s.feature.name).toBe("Fix payment retries");
  });
});

describe("token encryption", () => {
  const hex = "11".repeat(32);

  it("round-trips and binds to the owner", async () => {
    const key = await importKey(hex);
    const sealed = await seal(key, "gho_secret", "user-1");
    expect(sealed.ciphertext).not.toContain("gho_secret");
    expect(await open(key, sealed, "user-1")).toBe("gho_secret");
    await expect(open(key, sealed, "user-2")).rejects.toThrow();
  });

  it("rejects malformed keys", async () => {
    await expect(importKey("abc")).rejects.toThrow("64 hex");
  });
});
