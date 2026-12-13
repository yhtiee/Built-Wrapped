// Group direct (non-PR) commits into pseudo-PRs, so push-to-main devs get feature-sized units.

export interface ClusterableCommit {
  sha: string;
  date: string; // ISO
  message: string;
  paths: string[];
}

export interface ClusterOptions {
  /** Always split when commits are further apart than this. */
  maxGapHours: number;
  /** Within this gap, commits join the cluster even without path overlap. */
  tightGapHours: number;
  /** Hard cap so one cluster can't swallow a whole month of work. */
  maxCommitsPerCluster: number;
}

export const DEFAULT_CLUSTER: ClusterOptions = {
  maxGapHours: 48,
  tightGapHours: 6,
  maxCommitsPerCluster: 25,
};

/** Top-two-segment directory of a path, e.g. "src/auth/login.ts" -> "src/auth". */
export function areaOf(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/");
  if (parts.length <= 1) return ".";
  return parts.slice(0, Math.min(2, parts.length - 1)).join("/");
}

export function clusterCommits<T extends ClusterableCommit>(
  commits: T[],
  opts: ClusterOptions = DEFAULT_CLUSTER,
): T[][] {
  const sorted = [...commits].sort((a, b) => a.date.localeCompare(b.date));
  const clusters: T[][] = [];
  let current: T[] = [];
  let currentAreas = new Set<string>();
  let lastTime = 0;

  for (const c of sorted) {
    const t = Date.parse(c.date);
    const gapH = current.length ? (t - lastTime) / 3_600_000 : 0;
    const areas = new Set(c.paths.map(areaOf));
    const overlaps = [...areas].some((a) => currentAreas.has(a));

    const join =
      current.length > 0 &&
      current.length < opts.maxCommitsPerCluster &&
      gapH <= opts.maxGapHours &&
      (overlaps || gapH <= opts.tightGapHours);

    if (!join && current.length) {
      clusters.push(current);
      current = [];
      currentAreas = new Set();
    }
    current.push(c);
    for (const a of areas) currentAreas.add(a);
    lastTime = t;
  }
  if (current.length) clusters.push(current);
  return clusters;
}
