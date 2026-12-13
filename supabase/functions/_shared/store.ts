// Persistence for the step machine. The pipeline runs as small resumable steps;
// everything a later step needs is saved here in between.
// MemoryWrapStore: CLI and tests. PgWrapStore (wrap-worker): Postgres.

import type {
  Feature,
  PrefilterVerdict,
  Progress,
  RankedFeature,
  RankedProduct,
  RepoInfo,
  RepoSummary,
  UnitSummary,
  UserProfile,
  WorkUnit,
} from "./types.ts";
import type { PRNode, RepoContribution } from "./github/discover.ts";
import type { AttachResult } from "./analysis/products.ts";
import type { WrapResult } from "./pipeline.ts";

export type StepName = "discover" | "units" | "summarize" | "synthesize" | "products" | "narrate";

export interface Job {
  step: StepName;
  cursor?: number;
}

export type WrapStatus =
  | "queued"
  | "discovering"
  | "reading"
  | "summarizing"
  | "synthesizing"
  | "products"
  | "narrating"
  | "ready"
  | "failed";

/** A unit as stored between steps. File patches are never stored; `llmInput` is cleared when the wrap finishes. */
export interface StoredUnit {
  unit: WorkUnit;
  prefilter: PrefilterVerdict;
  llmInput: string | null;
  inputHash: string | null;
  summary: UnitSummary | null;
  attempts: number;
}

export type Slice = { kind: "prs"; prIndexes: number[] } | { kind: "commits"; repo: string };

export interface PipelineState {
  login: string;
  year: number;
  profile?: UserProfile;
  totals?: { commits: number; pullRequests: number };
  contributions?: RepoContribution[];
  prs?: PRNode[];
  repoInfos?: RepoInfo[];
  slices?: Slice[];
  commitBudget?: number;
  synthRepos?: string[];
  repoSummaries?: RepoSummary[];
  foundationIds?: string[];
  features?: Feature[];
  attached?: AttachResult["attached"];
  unassigned?: string[];
  rankedFeatures?: RankedFeature[];
  products?: RankedProduct[];
  counters: { github: number; llm: number; usage: Record<string, number>; startedAt: number };
}

export interface WrapStore {
  getState(): Promise<PipelineState>;
  setState(state: PipelineState): Promise<void>;
  /** Insert or replace units by id, preserving first-insertion order. */
  putUnits(units: StoredUnit[]): Promise<void>;
  getUnits(): Promise<StoredUnit[]>;
  /** Must not change a wrap that is already `ready`. */
  setProgress(status: WrapStatus, progress: Progress): Promise<void>;
  setResult(result: WrapResult): Promise<void>;
  /** Drop the stored LLM inputs (they contain code excerpts) once they're no longer needed. */
  clearLlmInputs(): Promise<void>;
}

export function initialState(login: string, year: number): PipelineState {
  return { login, year, counters: { github: 0, llm: 0, usage: {}, startedAt: Date.now() } };
}

export class MemoryWrapStore implements WrapStore {
  state: PipelineState;
  units = new Map<string, StoredUnit>();
  result: WrapResult | null = null;
  status: WrapStatus = "queued";

  constructor(
    login: string,
    year: number,
    private onProgress?: (p: Progress, status: WrapStatus) => void,
  ) {
    this.state = initialState(login, year);
  }

  async getState() {
    return structuredClone(this.state);
  }
  async setState(state: PipelineState) {
    this.state = structuredClone(state);
  }
  async putUnits(units: StoredUnit[]) {
    for (const u of units) this.units.set(u.unit.id, structuredClone(u));
  }
  async getUnits() {
    return [...this.units.values()].map((u) => structuredClone(u));
  }
  async setProgress(status: WrapStatus, progress: Progress) {
    if (this.status === "ready") return; // a late progress update never reopens a finished wrap
    this.status = status;
    this.onProgress?.(progress, status);
  }
  async setResult(result: WrapResult) {
    this.result = result;
    this.status = "ready";
  }
  async clearLlmInputs() {
    for (const u of this.units.values()) u.llmInput = null;
  }
}
