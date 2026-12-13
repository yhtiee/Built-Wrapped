import { describe, expect, it } from "vitest";
import { isRenameOnly, isWhitespaceOnly, prefilter } from "../supabase/functions/_shared/analysis/prefilter.ts";
import { file, unit } from "./helpers.ts";

describe("prefilter", () => {
  it("keeps a substantial feature PR", () => {
    expect(prefilter(unit()).keep).toBe(true);
  });

  it("drops bot PRs", () => {
    const v = prefilter(unit({ authorLogin: "dependabot[bot]" }));
    expect(v).toMatchObject({ keep: false, reason: "bot author" });
  });

  it("drops merge and revert units", () => {
    expect(prefilter(unit({ title: "Merge branch 'main' into feature" })).keep).toBe(false);
    expect(prefilter(unit({ title: 'Revert "Add team invitations"' })).keep).toBe(false);
  });

  it("drops PRs closed without merging", () => {
    expect(prefilter(unit({ state: "CLOSED", mergedAt: null })).reason).toMatch(/closed/);
  });

  it("drops lockfile-only churn", () => {
    const v = prefilter(unit({ files: [file("package-lock.json", 900, 800), file("dist/app.min.js", 1, 1)] }));
    expect(v.keep).toBe(false);
    expect(v.effectiveLines).toBe(0);
  });

  it("drops tiny changes", () => {
    const v = prefilter(unit({ title: "Handle null user", files: [file("src/a.ts", 5, 2)] }));
    expect(v.keep).toBe(false);
    expect(v.reason).toMatch(/tiny/);
  });

  it("does not drop a small change that spans many files", () => {
    const files = ["a", "b", "c", "d"].map((n) => file(`src/${n}.ts`, 5, 1));
    expect(prefilter(unit({ title: "Add keyboard shortcuts", files })).keep).toBe(true);
  });

  it("drops docs-only, tests-only and CI-only changes", () => {
    expect(prefilter(unit({ files: [file("README.md", 200), file("docs/guide.md", 100)] })).reason).toBe("docs-only change");
    expect(prefilter(unit({ files: [file("src/a.test.ts", 200), file("tests/b.py", 100)] })).reason).toBe("tests-only change");
    expect(prefilter(unit({ files: [file(".github/workflows/ci.yml", 80), file(".eslintrc.json", 40)] })).reason).toBe("CI / config-only change");
  });

  it("drops minor-titled changes under the size bar, keeps big ones", () => {
    const files = [file("src/a.ts", 40, 30), file("src/b.ts", 10, 10)];
    expect(prefilter(unit({ title: "chore: tidy imports", files })).keep).toBe(false);
    expect(prefilter(unit({ title: "Fix typo in header", files })).keep).toBe(false);
    const big = [file("src/a.ts", 400, 30), file("src/b.ts", 100, 10)];
    expect(prefilter(unit({ title: "chore: migrate to app router", files: big })).keep).toBe(true);
  });

  it("does not drop fix: titles by itself (LLM decides if the fix mattered)", () => {
    expect(prefilter(unit({ title: "fix: data loss when saving drafts offline" })).keep).toBe(true);
  });

  it("drops whitespace-only and rename-only diffs", () => {
    const ws = "@@ -1,2 +1,2 @@\n-function a(){return 1}\n+function a() {\n+  return 1\n+}";
    const files = [file("src/a.ts", 20, 20, ws), file("src/b.ts", 20, 20, ws), file("src/c.ts", 20, 20, ws)];
    expect(prefilter(unit({ title: "Tidy", files })).reason).toMatch(/whitespace/);

    const rn = "@@ -1,2 +1,2 @@\n-const usr = getUsr(id);\n-return usr.name;\n+const user = getUser(id);\n+return user.name;";
    const rfiles = [file("src/a.ts", 20, 20, rn), file("src/b.ts", 20, 20, rn), file("src/c.ts", 20, 20, rn)];
    expect(prefilter(unit({ title: "Clearer names", files: rfiles })).reason).toMatch(/rename-only/);
  });
});

describe("diff shape detectors", () => {
  it("isWhitespaceOnly", () => {
    expect(isWhitespaceOnly("-a  =  1\n+a = 1")).toBe(true);
    expect(isWhitespaceOnly("-a = 1\n+a = 2")).toBe(false);
  });

  it("isRenameOnly", () => {
    expect(isRenameOnly("-let fooBar = 1;\n+let fooBaz = 1;")).toBe(true);
    expect(isRenameOnly("-let x = 1;\n+let x = compute(1);")).toBe(false);
    expect(isRenameOnly("-a();\n+a();\n+b();")).toBe(false);
  });
});
