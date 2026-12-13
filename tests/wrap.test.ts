import { describe, expect, it } from "vitest";
import { sceneData, stageIndex, stageOfProgress, STAGES } from "../src/lib/wrap.ts";

describe("generate page live data", () => {
  it("turns done/total into a clamped fraction", () => {
    expect(sceneData({ done: 30, total: 120 }).fraction).toBe(0.25);
    expect(sceneData({ done: 130, total: 120 }).fraction).toBe(1);
    expect(sceneData({ done: -1, total: 10 }).fraction).toBe(0);
    expect(sceneData({ done: 3 }).fraction).toBeUndefined();
    expect(sceneData({ done: 0, total: 0 }).fraction).toBeUndefined();
    expect(sceneData(null)).toEqual({});
  });

  it("reads the repo count from the discovery message", () => {
    expect(sceneData({ message: "Found 412 PRs across 14 repos. Reading repos…" }).count).toBe(14);
    expect(sceneData({ message: "Found 3 PRs across 1 repo." }).count).toBe(1);
    expect(sceneData({ message: "Looking up ada's 2026 on GitHub…" }).count).toBeUndefined();
  });

  it("knows where each status sits", () => {
    expect(stageIndex("queued")).toBe(0);
    expect(stageIndex("narrating")).toBe(STAGES.length - 1);
    expect(stageIndex("ready")).toBe(STAGES.length);
    expect(stageIndex("failed")).toBe(-1);
  });

  it("maps pipeline stage names to the step they belong to", () => {
    expect(stageOfProgress({ stage: "units" })).toBe("reading");
    expect(stageOfProgress({ stage: "summarize" })).toBe("summarizing");
    expect(stageOfProgress({ stage: "mystery" })).toBeUndefined();
    expect(stageOfProgress(undefined)).toBeUndefined();
  });
});
