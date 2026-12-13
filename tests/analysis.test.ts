import { describe, expect, it } from "vitest";
import { isBotLogin, isNoisePath, isTestPath } from "../supabase/functions/_shared/analysis/noise.ts";
import { areaOf, clusterCommits } from "../supabase/functions/_shared/analysis/cluster-commits.ts";
import { trimPatch } from "../supabase/functions/_shared/analysis/diff.ts";
import { isPRMergeCommit, renderUnitForLLM, resolveUnitId } from "../supabase/functions/_shared/analysis/units.ts";
import { rankFeatures } from "../supabase/functions/_shared/analysis/rank.ts";
import { enforceKeepRule } from "../supabase/functions/_shared/pipeline.ts";
import { UnitSummaryBatchZ, RepoFeaturesZ } from "../supabase/functions/_shared/llm/schemas.ts";
import type { Feature, RepoInfo, UnitSummary } from "../supabase/functions/_shared/types.ts";
import { file, unit } from "./helpers.ts";

describe("noise rules", () => {
  it.each([
    "package-lock.json",
    "apps/web/pnpm-lock.yaml",
    "dist/index.js",
    "public/logo.png",
    "src/__generated__/graphql.ts",
    "static/app.min.js",
    "go.sum",
  ])("%s is noise", (p) => expect(isNoisePath(p)).toBe(true));

  it.each(["src/app.ts", "lib/build.ts", "README.md", "server/main.go"])("%s is not noise", (p) =>
    expect(isNoisePath(p)).toBe(false),
  );

  it("detects test paths and bots", () => {
    expect(isTestPath("src/utils.test.ts")).toBe(true);
    expect(isTestPath("pkg/server_test.go")).toBe(true);
    expect(isTestPath("src/testing-library.ts")).toBe(false);
    expect(isBotLogin("renovate[bot]")).toBe(true);
    expect(isBotLogin("octocat")).toBe(false);
  });
});

describe("commit clustering", () => {
  const c = (sha: string, date: string, paths: string[]) => ({ sha, date, message: sha, paths });

  it("groups close commits in the same area and splits on long gaps", () => {
    const clusters = clusterCommits([
      c("a", "2026-01-01T10:00:00Z", ["src/auth/login.ts"]),
      c("b", "2026-01-02T09:00:00Z", ["src/auth/session.ts"]), // 23h later, same area
      c("c", "2026-01-10T09:00:00Z", ["src/auth/logout.ts"]), // 8 days later
    ]);
    expect(clusters.map((g) => g.map((x) => x.sha))).toEqual([["a", "b"], ["c"]]);
  });

  it("splits commits in unrelated areas beyond the tight window", () => {
    const clusters = clusterCommits([
      c("a", "2026-01-01T10:00:00Z", ["src/auth/login.ts"]),
      c("b", "2026-01-02T10:00:00Z", ["src/billing/stripe.ts"]),
    ]);
    expect(clusters).toHaveLength(2);
  });

  it("areaOf uses up to two directory segments", () => {
    expect(areaOf("src/auth/login.ts")).toBe("src/auth");
    expect(areaOf("main.go")).toBe(".");
  });
});

describe("units", () => {
  it("recognizes squash-merge commits of the user's PRs", () => {
    expect(isPRMergeCommit("Add invites (#12)", new Set([12]))).toBe(true);
    expect(isPRMergeCommit("Merge pull request #12 from me/x", new Set([12]))).toBe(true);
    expect(isPRMergeCommit("Add invites (#99)", new Set([12]))).toBe(false);
  });

  it("resolves shortened or re-cased unit IDs written by the model", () => {
    const ids = ["cc:me/app@36dbc72fb6", "cc:me/app@0a1b0788f9", "pr:me/app#12", "pr:me/app#120"];
    expect(resolveUnitId("cc:me/app@36dbc72fb6", ids)).toBe("cc:me/app@36dbc72fb6");
    expect(resolveUnitId("36dbc72fb6", ids)).toBe("cc:me/app@36dbc72fb6");
    expect(resolveUnitId("CC:ME/APP@0A1B0788F9", ids)).toBe("cc:me/app@0a1b0788f9");
    expect(resolveUnitId("#12", ids)).toBe("pr:me/app#12");
    expect(resolveUnitId("12", ids)).toBe("pr:me/app#12");
    expect(resolveUnitId("36dbc72", ids)).toBe("cc:me/app@36dbc72fb6"); // sha prefix
    expect(resolveUnitId("1", ids)).toBeNull();
    expect(resolveUnitId("deadbeef00", ids)).toBeNull();
  });

  it("renders within budget and skips noise files", () => {
    const patch = "@@ -1,1 +1,400 @@\n" + Array.from({ length: 400 }, (_, i) => `+line ${i} ${"x".repeat(50)}`).join("\n");
    const u = unit({ files: [file("src/big.ts", 400, 0, patch), file("package-lock.json", 5000, 0)] });
    const text = renderUnitForLLM(u, 3000);
    expect(text.length).toBeLessThan(3200);
    expect(text).not.toContain("package-lock.json");
    expect(text).toContain("src/big.ts");
  });

  it("trimPatch keeps hunk headers and caps changed lines", () => {
    const patch = "@@ -1,3 +1,3 @@ fn\n ctx\n-old\n+new1\n+new2\n+new3";
    expect(trimPatch(patch, 2)).toBe("@@ -1,3 +1,3 @@\n-old\n+new1\n… (2 more changed lines)");
  });
});

describe("keep rule", () => {
  const s = (o: Partial<UnitSummary>): UnitSummary => ({
    unitId: "x", keep: true, dropReason: null, kind: "feature", summary: "", area: "", userFacingCapability: null, techUsed: [], significance: 3, ...o,
  });
  it("keeps features >= 2 and fixes >= 3 only", () => {
    expect(enforceKeepRule(s({ kind: "feature", significance: 2 })).keep).toBe(true);
    expect(enforceKeepRule(s({ kind: "feature", significance: 1 })).keep).toBe(false);
    expect(enforceKeepRule(s({ kind: "fix", significance: 2 })).keep).toBe(false);
    expect(enforceKeepRule(s({ kind: "fix", significance: 3 })).keep).toBe(true);
    expect(enforceKeepRule(s({ kind: "refactor", significance: 5 })).keep).toBe(false);
  });
  it("never promotes a model drop", () => {
    expect(enforceKeepRule(s({ keep: false, significance: 5 })).keep).toBe(false);
  });
});

describe("ranking", () => {
  it("ranks a large, significant, long-running feature above a small one", () => {
    const big = unit({ id: "u1", files: [file("src/a.ts", 1500, 100), file("src/b.ts", 800, 0), file("src/c.ts", 300, 0)] });
    const small = unit({ id: "u2", files: [file("src/d.ts", 60, 5)] });
    const units = new Map([[big.id, big], [small.id, small]]);
    const sum = (id: string, significance: number): UnitSummary => ({
      unitId: id, keep: true, dropReason: null, kind: "feature", summary: "", area: "", userFacingCapability: null, techUsed: [], significance,
    });
    const summaries = new Map([["u1", sum("u1", 5)], ["u2", sum("u2", 2)]]);
    const repo: RepoInfo = {
      fullName: "me/app", owner: "me", name: "app", owned: true, isFork: false, stars: 3, description: null, topics: [], languages: {}, readmeExcerpt: null, defaultBranch: "main",
    };
    const f = (id: string, unitIds: string[], start: string, end: string): Feature => ({
      id, repo: "me/app", name: id, oneLiner: "", description: "", whyItMatters: "", kind: "feature", unitIds, startDate: start, endDate: end, techTags: [],
    });
    const ranked = rankFeatures(
      [f("small", ["u2"], "2026-03-01", "2026-03-01"), f("big", ["u1"], "2026-01-01", "2026-04-01")],
      units,
      summaries,
      new Map([["me/app", repo]]),
    );
    expect(ranked[0]!.id).toBe("big");
    expect(ranked[0]!.score).toBeGreaterThan(ranked[1]!.score);
  });
});

describe("LLM schemas", () => {
  it("parse and normalize optional fields", () => {
    const parsed = UnitSummaryBatchZ.parse({
      units: [{ unitId: "a", keep: false, kind: "chore", summary: "s", area: "x", techUsed: [], significance: 1 }],
    });
    expect(parsed.units[0]!.dropReason).toBeNull();
    expect(parsed.units[0]!.userFacingCapability).toBeNull();
  });
  it("reject invalid kinds and out-of-range significance", () => {
    expect(() => UnitSummaryBatchZ.parse({ units: [{ unitId: "a", keep: true, kind: "epic", summary: "", area: "", techUsed: [], significance: 3 }] })).toThrow();
    expect(() => UnitSummaryBatchZ.parse({ units: [{ unitId: "a", keep: true, kind: "feature", summary: "", area: "", techUsed: [], significance: 9 }] })).toThrow();
    expect(() => RepoFeaturesZ.parse({ repoSummary: { whatItIs: "", contribution: "" }, features: [{ name: "x", oneLiner: "", description: "", whyItMatters: "", kind: "feature", unitIds: [], techTags: [] }] })).toThrow();
  });
});
