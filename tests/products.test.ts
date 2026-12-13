import { describe, expect, it } from "vitest";
import {
  attachUnassigned,
  cleanTitle,
  groupRepos,
  platformOf,
  productStem,
  rankProducts,
} from "../supabase/functions/_shared/analysis/products.ts";
import { rankFeatures } from "../supabase/functions/_shared/analysis/rank.ts";
import { synthesizeFeatures } from "../supabase/functions/_shared/pipeline.ts";
import { buildSlides } from "../supabase/functions/_shared/slides.ts";
import type { LLMProvider } from "../supabase/functions/_shared/llm/provider.ts";
import type {
  Feature,
  Product,
  RankedFeature,
  RankedProduct,
  RepoInfo,
  UnitSummary,
  YearStats,
} from "../supabase/functions/_shared/types.ts";
import { file, unit } from "./helpers.ts";

function repo(fullName: string, o: Partial<RepoInfo> = {}): RepoInfo {
  const [owner, name] = fullName.split("/") as [string, string];
  return {
    fullName, owner, name, owned: owner === "me", isFork: false, stars: 0, description: null, topics: [],
    languages: { TypeScript: 1000 }, readmeExcerpt: null, defaultBranch: "main", ...o,
  };
}

const sum = (unitId: string, significance: number, kind: UnitSummary["kind"] = "feature"): UnitSummary => ({
  unitId, keep: true, dropReason: null, kind, summary: `summary of ${unitId}`, area: "x",
  userFacingCapability: `capability of ${unitId}`, techUsed: ["Supabase"], significance,
});

describe("product grouping", () => {
  it("strips platform suffixes", () => {
    expect(productStem("Church-Life-Mobile-Application")).toBe("Church-Life");
    expect(productStem("Church-Life-Website")).toBe("Church-Life");
    expect(productStem("Bucks-Landing-Page")).toBe("Bucks");
    expect(productStem("Oya-AI-Agent")).toBe("Oya-AI-Agent");
    expect(productStem("Portfolio")).toBe("Portfolio");
  });

  it("merges an owned product's repos and keeps external repos separate", () => {
    const groups = groupRepos([
      repo("me/Church-Life-Mobile-Application", { readmeExcerpt: "Built with Expo" }),
      repo("me/Church-Life-Website"),
      repo("me/Me-You-Mobile-Application"),
      repo("me/Me-You-Website"),
      repo("me/Handlancer-Website"),
      repo("me/Handlancer-Mobile-Application"),
      repo("me/Portfolio"),
      repo("someone/Church-Life-Website"),
    ]);
    const byName = Object.fromEntries(groups.map((g) => [g.name, g]));
    expect(groups).toHaveLength(5);
    expect(byName["Church Life"]!.repos).toEqual(["me/Church-Life-Mobile-Application", "me/Church-Life-Website"]);
    expect(byName["Church Life"]!.platforms).toEqual(["mobile", "web"]);
    expect(byName["Me You"]!.repos).toHaveLength(2);
    expect(byName["Handlancer"]!.repos).toHaveLength(2);
    expect(byName["Portfolio"]!.repos).toEqual(["me/Portfolio"]);
    expect(byName["someone/Church-Life-Website"]!.owned).toBe(false);
  });

  it("detects platforms", () => {
    expect(platformOf(repo("me/App", { readmeExcerpt: "A React Native app" }))).toBe("mobile");
    expect(platformOf(repo("me/Bucks-Landing-Page"))).toBe("landing");
    expect(platformOf(repo("me/EdgeProof", { languages: { Python: 900, TypeScript: 100 } }))).toBe("backend");
    expect(platformOf(repo("me/Car-Dealership"))).toBe("web");
    // A website whose README mentions its Expo app is still the web platform.
    expect(platformOf(repo("me/Handlancer-Website", { readmeExcerpt: "Landing for the HandLancer mobile app (Expo/React Native)" }))).toBe("web");
  });

  it("cleans titles", () => {
    expect(cleanTitle("Feat/sell trade in")).toBe("Sell trade in");
    expect(cleanTitle("feat(auth): add SSO")).toBe("Add SSO");
  });
});

describe("feature ranking rescale", () => {
  it("no longer ties big features of different size", () => {
    const big = unit({ id: "big", files: [file("src/a.ts", 23000, 0)] });
    const mid = unit({ id: "mid", files: [file("src/b.ts", 6000, 0)] });
    const f = (id: string): Feature => ({
      id, repo: "me/app", name: id, oneLiner: "", description: "", whyItMatters: "", kind: "feature",
      unitIds: [id], startDate: "2026-01-01", endDate: "2026-01-01", techTags: [],
    });
    const ranked = rankFeatures(
      [f("mid"), f("big")],
      new Map([["big", big], ["mid", mid]]),
      new Map([["big", sum("big", 4)], ["mid", sum("mid", 4)]]),
      new Map([["me/app", repo("me/app")]]),
    );
    expect(ranked.map((r) => r.id)).toEqual(["big", "mid"]);
    expect(ranked[0]!.score).toBeGreaterThan(ranked[1]!.score);
  });

  it("splits a shared unit's lines between the features it feeds", () => {
    const u = unit({ id: "u", files: [file("src/a.ts", 1000, 0)] });
    const f = (id: string): Feature => ({
      id, repo: "me/app", name: id, oneLiner: "", description: "", whyItMatters: "", kind: "feature",
      unitIds: ["u"], startDate: "2026-01-01", endDate: "2026-01-01", techTags: [],
    });
    const ranked = rankFeatures([f("a"), f("b")], new Map([["u", u]]), new Map([["u", sum("u", 4)]]), new Map());
    expect(ranked.map((r) => r.stats.effectiveLines)).toEqual([500, 500]);
  });
});

describe("attachUnassigned (safety net)", () => {
  const u1 = unit({ id: "u1", repo: "me/car", files: [file("src/inventory/list.ts", 300)] });
  const u2 = unit({ id: "u2", repo: "me/car", files: [file("src/inventory/photos.ts", 200)] });
  const u3 = unit({ id: "u3", repo: "me/car", title: "Feat/vehicle history", files: [file("src/history/provider.ts", 200)] });
  const u4 = unit({ id: "u4", repo: "me/car", files: [file("src/misc/a.ts", 100)] });
  const feature: Feature = {
    id: "me/car::inventory", repo: "me/car", name: "Inventory", oneLiner: "", description: "", whyItMatters: "",
    kind: "feature", unitIds: ["u1"], startDate: "", endDate: "", techTags: [],
  };
  const summaries = new Map([["u1", sum("u1", 4)], ["u2", sum("u2", 3)], ["u3", sum("u3", 3)], ["u4", sum("u4", 2)]]);

  it("joins the feature with overlapping code, otherwise creates one; leaves low significance alone", () => {
    const res = attachUnassigned([feature], [u1, u2, u3, u4], summaries, new Set());
    expect(res.features[0]!.unitIds).toEqual(["u1", "u2"]);
    expect(res.features[1]).toMatchObject({ name: "Vehicle history", unitIds: ["u3"], model: "safety-net" });
    expect(res.attached).toEqual([
      { unitId: "u2", featureId: "me/car::inventory", how: "joined" },
      { unitId: "u3", featureId: "me/car::vehicle-history", how: "new" },
    ]);
    expect(res.unassigned).toEqual(["u4"]);
  });

  it("never joins strays into a safety-net feature, and needs real overlap to join", () => {
    const a = unit({ id: "a", repo: "me/car", title: "Add history", files: [file("src/history/a.ts", 200)] });
    const b = unit({ id: "b", repo: "me/car", title: "Add photos", files: [file("src/history/b.ts", 200)] });
    const c = unit({ id: "c", repo: "me/car", title: "Add finance", files: [file("src/inventory/x.ts", 50), file("src/finance/y.ts", 50), file("src/loans/z.ts", 50)] });
    const res = attachUnassigned([feature], [u1, a, b, c], new Map([...summaries, ["a", sum("a", 3)], ["b", sum("b", 3)], ["c", sum("c", 3)]]), new Set());
    expect(res.attached.map((x) => x.how)).toEqual(["new", "new", "new"]); // b doesn't join a's safety-net feature; c overlaps only 1/3
  });

  it("treats foundation units as placed", () => {
    const res = attachUnassigned([feature], [u1, u2], summaries, new Set(["u2"]));
    expect(res.attached).toEqual([]);
  });
});

describe("synthesizeFeatures", () => {
  const fakeLLM = (response: unknown): LLMProvider => ({
    name: "fake",
    limits: { maxRequestTokens: 100_000 },
    requestCount: 0,
    usage: {},
    lastServedBy: "fake",
    async generateStructured<T>() {
      return response as T;
    },
  });

  it("folds foundation units out of features and lets one unit feed two features", async () => {
    const setup = unit({ id: "setup", repo: "me/tutor", files: [file("src/app/layout.tsx", 5000)] });
    const mixed = unit({ id: "mixed", repo: "me/tutor", files: [file("src/payouts/paypal.ts", 3000), file("src/agent/tutor.ts", 3000)] });
    const llm = fakeLLM({
      repoSummary: { whatItIs: "Tutoring platform", contribution: "Built it" },
      foundation: { summary: "Next.js app shell with Supabase auth.", unitIds: ["setup"] },
      features: [
        { name: "PayPal payouts", oneLiner: "", description: "", whyItMatters: "", kind: "feature", unitIds: ["mixed"], techTags: [] },
        { name: "AI tutoring agent", oneLiner: "", description: "", whyItMatters: "", kind: "feature", unitIds: ["mixed", "mixed"], techTags: [] },
      ],
    });
    const res = await synthesizeFeatures(
      llm,
      [setup, mixed],
      new Map([["setup", sum("setup", 4)], ["mixed", sum("mixed", 4)]]),
      new Map([["me/tutor", repo("me/tutor")]]),
      () => {},
    );
    expect(res.features.map((f) => [f.name, f.unitIds])).toEqual([
      ["PayPal payouts", ["mixed"]],
      ["AI tutoring agent", ["mixed"]],
    ]);
    expect([...res.foundationIds]).toEqual(["setup"]);
    expect(res.repoSummaries[0]!.foundation).toBe("Next.js app shell with Supabase auth.");
    expect(res.attached).toEqual([]); // setup is in foundation, not stray
  });
});

describe("products ranking and slides", () => {
  const rf = (id: string, repoName: string, score: number, kind: "feature" | "fix" = "feature"): RankedFeature => ({
    id, repo: repoName, name: id, oneLiner: "", description: "", whyItMatters: "", kind, unitIds: [], startDate: "2026-01-01",
    endDate: "2026-02-01", techTags: [], score, scoreBreakdown: {}, links: [],
    stats: { units: 1, effectiveLines: 100, files: 1, activeDays: 1, maxSignificance: 4 },
  });
  const product = (id: string, repos: string[], featureIds: string[], owned = true): Product => ({
    id, name: id, repos, owned, platforms: ["web"], tagline: `${id} tagline`, whatItIs: "", foundation: [],
    featureIds, highlightFeatureIds: featureIds.slice(0, 2), startDate: "2026-01-01", endDate: "2026-03-01",
  });

  it("ranks products by their best three features (diminishing)", () => {
    const features = [rf("a1", "me/a", 0.8), rf("a2", "me/a", 0.7), rf("b1", "me/b", 0.9)];
    const ranked = rankProducts(
      [product("B", ["me/b"], ["b1"]), product("A", ["me/a"], ["a1", "a2"])],
      features,
      [],
      new Map(),
    );
    expect(ranked.map((p) => p.name)).toEqual(["A", "B"]);
  });

  it("builds product hero slides, an also-shipped roll-up and open source", () => {
    const features = [rf("a1", "me/a", 0.8), rf("b1", "me/b", 0.7), rf("c1", "me/c", 0.6), rf("x1", "o/x", 0.5), rf("fix1", "me/a", 0.4, "fix")];
    const products = rankProducts(
      [product("A", ["me/a"], ["a1", "fix1"]), product("B", ["me/b"], ["b1"]), product("C", ["me/c"], ["c1"]), product("X", ["o/x"], ["x1"], false)],
      features,
      [],
      new Map(),
    ) as RankedProduct[];
    const stats = { productsShipped: 3, featuresShipped: 4 } as YearStats;
    const slides = buildSlides({
      profile: { login: "me", name: null, avatarUrl: "" },
      year: 2026,
      stats,
      products,
      features,
      techCounts: [],
      narrative: { headline: "h", archetype: { label: "l", reason: "r" }, outroLine: "o" },
      heroCount: 2,
    });
    const types = slides.map((s) => s.type);
    expect(types).toEqual(["intro", "at_a_glance", "archetype", "product", "product", "timeline", "open_source", "fix_that_mattered", "also_shipped", "outro"]);
    const hero = slides[3]!;
    expect(hero.type === "product" && hero.highlights.map((h) => h.id)).toEqual(["a1", "fix1"]);
    const also = slides.find((s) => s.type === "also_shipped")!;
    expect(also.type === "also_shipped" && also.products.map((p) => p.name)).toEqual(["C"]);
  });
});
