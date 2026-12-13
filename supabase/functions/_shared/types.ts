// Core domain types shared by the CLI (Node) and the Edge Functions (Deno).

export interface RepoInfo {
  fullName: string; // owner/name
  owner: string;
  name: string;
  owned: boolean; // owned by the wrapped user
  isFork: boolean;
  stars: number;
  description: string | null;
  topics: string[];
  languages: Record<string, number>; // language -> bytes
  readmeExcerpt: string | null;
  defaultBranch: string;
}

export interface FileChange {
  path: string;
  status: string; // added | modified | removed | renamed | ...
  additions: number;
  deletions: number;
  patch?: string;
}

export type UnitType = "pr" | "commit_cluster";

export interface WorkUnit {
  id: string; // stable id, e.g. "pr:owner/repo#12" or "cc:owner/repo@<sha>"
  repo: string; // owner/name
  type: UnitType;
  title: string;
  body: string;
  url: string;
  authorLogin: string;
  createdAt: string; // ISO
  mergedAt: string | null; // ISO (PRs only)
  state: string; // MERGED | OPEN | CLOSED | COMMITTED
  commitMessages: string[];
  commitShas: string[];
  files: FileChange[];
  additions: number;
  deletions: number;
}

export interface PrefilterVerdict {
  keep: boolean;
  reason?: string;
  effectiveLines: number;
  effectiveFiles: number;
}

export type UnitKind =
  | "feature"
  | "fix"
  | "refactor"
  | "infra"
  | "docs"
  | "test"
  | "chore";

export interface UnitSummary {
  unitId: string;
  keep: boolean;
  dropReason: string | null;
  kind: UnitKind;
  summary: string;
  area: string;
  userFacingCapability: string | null;
  techUsed: string[];
  significance: number; // 1-5
  /** Provider:model that produced this summary. */
  model?: string;
}

export interface Feature {
  id: string;
  repo: string;
  name: string;
  oneLiner: string;
  description: string;
  whyItMatters: string;
  kind: "feature" | "fix";
  unitIds: string[];
  startDate: string;
  endDate: string;
  techTags: string[];
  /** Provider:model that grouped this feature, or "safety-net" if attached deterministically. */
  model?: string;
}

export type Platform = "mobile" | "web" | "backend" | "landing" | "other";

/** Repos that make up one product (e.g. a mobile app + its website). */
export interface ProductGroup {
  id: string;
  name: string; // derived from the repo name stem, e.g. "Church Life"
  repos: string[];
  owned: boolean; // false = contribution to someone else's project
  platforms: Platform[];
}

export interface Product extends ProductGroup {
  tagline: string;
  whatItIs: string;
  /** What the initial build established (scaffolding, auth, app shell), folded in from feature grouping. */
  foundation: string[];
  featureIds: string[];
  highlightFeatureIds: string[];
  startDate: string;
  endDate: string;
}

export interface RankedProduct extends Product {
  score: number;
  scoreBreakdown: Record<string, number>;
  stats: { features: number; effectiveLines: number; activeDays: number; units: number };
}

export interface RankedFeature extends Feature {
  score: number;
  scoreBreakdown: Record<string, number>;
  stats: {
    units: number;
    effectiveLines: number;
    files: number;
    activeDays: number;
    maxSignificance: number;
  };
  links: string[];
}

export interface RepoSummary {
  repo: string;
  whatItIs: string;
  contribution: string;
  /** Foundation work in this repo (not a feature), if any. */
  foundation: string | null;
  foundationUnitIds: string[];
}

export interface DroppedUnit {
  unitId: string;
  repo: string;
  title: string;
  url: string;
  stage: "prefilter" | "llm";
  reason: string;
  effectiveLines: number;
}

export interface YearStats {
  totalCommitContributions: number;
  totalPullRequestContributions: number;
  prsMerged: number;
  reposTouched: number;
  unitsAnalyzed: number;
  unitsKept: number;
  productsShipped: number;
  featuresShipped: number;
  relevantFixes: number;
  effectiveLinesInFeatures: number;
  languages: { name: string; share: number }[];
}

export interface UserProfile {
  login: string;
  name: string | null;
  avatarUrl: string;
}

export type Slide =
  | { type: "intro"; name: string; avatarUrl: string; year: number; headline: string }
  | { type: "at_a_glance"; stats: YearStats }
  | { type: "archetype"; label: string; reason: string }
  | { type: "product"; rank: number; product: RankedProduct; highlights: RankedFeature[] }
  | { type: "timeline"; products: { name: string; start: string; end: string }[] }
  | { type: "tech"; tech: { name: string; count: number }[] }
  | { type: "open_source"; contributions: { repo: string; features: string[] }[] }
  | { type: "fix_that_mattered"; feature: RankedFeature }
  | { type: "also_shipped"; products: { name: string; tagline: string; repos: string[] }[] }
  | { type: "outro"; line: string; productCount: number; featureCount: number };

export interface Progress {
  stage: string;
  message: string;
  done?: number;
  total?: number;
}

export type ProgressFn = (p: Progress) => void;

/** Minimal async key/value cache. File-backed in the CLI, Postgres-backed in the workers. */
export interface KVCache {
  get<T = unknown>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}
