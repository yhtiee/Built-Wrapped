// Shapes returned by the public.gw_* RPCs.
import type { WrapResult } from "../../supabase/functions/_shared/pipeline.ts";
import type { Progress } from "../../supabase/functions/_shared/types.ts";

export type { WrapResult };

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

/** A wrap's status (gw_wrap_status). */
export interface WrapState {
  id: string;
  login: string;
  year: number;
  status: WrapStatus;
  progress: Partial<Progress>;
  error: string | null;
  updatedAt: string;
  finishedAt: string | null;
  hasResult: boolean;
}

export interface PublicWrap {
  id: string;
  login: string;
  year: number;
  status: WrapStatus;
  finishedAt: string | null;
  result: WrapResult;
}

/** The stages shown while a wrap is generated, in order, with what's going on in each. */
/** A wrap status that is one of the visible steps (not ready or failed). */
export type StageStatus = Exclude<WrapStatus, "ready" | "failed">;

export const STAGES: { status: StageStatus; label: string; detail: string }[] = [
  { status: "queued", label: "In the queue", detail: "Waiting for a worker to pick your wrap up." },
  { status: "discovering", label: "Finding your work", detail: "Your repositories, pull requests and commits from the year." },
  { status: "reading", label: "Reading the changes", detail: "The files and diffs behind each pull request and commit." },
  { status: "summarizing", label: "Understanding each change", detail: "What it does, and whether it's a feature, a real fix or a chore." },
  { status: "synthesizing", label: "Finding the features", detail: "Related changes grouped into the features you shipped." },
  { status: "products", label: "Grouping into products", detail: "Repos that belong together become one product." },
  { status: "narrating", label: "Writing your story", detail: "Headline, archetype and the order of your reel." },
];


/** Position of a status in STAGES: STAGES.length when ready, -1 when unknown (e.g. failed). */
export function stageIndex(status: WrapStatus): number {
  return status === "ready" ? STAGES.length : STAGES.findIndex((s) => s.status === status);
}

// The pipeline's progress.stage names, mapped to the stage they belong to (used to show where a failed run stopped).
const PROGRESS_STAGE: Record<string, StageStatus> = {
  discover: "discovering",
  units: "reading",
  filter: "reading",
  summarize: "summarizing",
  synthesize: "synthesizing",
  products: "products",
  narrate: "narrating",
};

/** The stage a progress record belongs to, if known. */
export function stageOfProgress(progress: Partial<Progress> | null | undefined): StageStatus | undefined {
  return progress?.stage ? PROGRESS_STAGE[progress.stage] : undefined;
}

export interface SceneData {
  /** done / total, 0..1, when the step reports a total. */
  fraction?: number;
  /** A count parsed from the message, e.g. the 14 in "Found 412 PRs across 14 repos". */
  count?: number;
}

/** What the step illustrations can show from a live progress record. */
export function sceneData(progress: Partial<Progress> | null | undefined): SceneData {
  const out: SceneData = {};
  const total = progress?.total ?? 0;
  if (total > 0) out.fraction = Math.min(1, Math.max(0, (progress?.done ?? 0) / total));
  const m = progress?.message?.match(/across (\d+) repos?/i);
  if (m) out.count = Number(m[1]);
  return out;
}

/** GitHub login rules: 1-39 chars, alphanumeric or single hyphens, no leading/trailing hyphen. */
export const GITHUB_LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
