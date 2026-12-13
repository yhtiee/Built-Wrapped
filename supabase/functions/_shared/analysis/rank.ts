// Step 5: score and rank features. Pure functions, easy to unit test and tune.

import type { Feature, RankedFeature, RepoInfo, UnitSummary, WorkUnit } from "../types.ts";
import { isNoisePath } from "./noise.ts";
import { dayKey } from "../util.ts";

export const RANK_WEIGHTS = {
  significance: 0.4,
  size: 0.2,
  breadth: 0.1,
  time: 0.15,
  reach: 0.1,
  kind: 0.05,
};

export function rankFeatures(
  features: Feature[],
  units: Map<string, WorkUnit>,
  summaries: Map<string, UnitSummary>,
  repos: Map<string, RepoInfo>,
): RankedFeature[] {
  // A big mixed unit can feed several features: split its lines between them so it isn't double-counted.
  const shares = new Map<string, number>();
  for (const f of features) for (const id of new Set(f.unitIds)) shares.set(id, (shares.get(id) ?? 0) + 1);

  const ranked = features.map((f) => {
    const us = f.unitIds.map((id) => units.get(id)).filter((u): u is WorkUnit => !!u);
    const files = new Set<string>();
    let effectiveLines = 0;
    const days = new Set<string>();
    for (const u of us) {
      const share = 1 / (shares.get(u.id) ?? 1);
      for (const file of u.files) {
        if (isNoisePath(file.path)) continue;
        files.add(file.path);
        effectiveLines += (file.additions + file.deletions) * share;
      }
      days.add(dayKey(u.createdAt));
      if (u.mergedAt) days.add(dayKey(u.mergedAt));
    }
    const sigs = f.unitIds.map((id) => summaries.get(id)?.significance ?? 0);
    const maxSignificance = Math.max(0, ...sigs);
    const repo = repos.get(f.repo);

    const breakdown = {
      // 1..5 -> 0..1, with a small bonus for multiple significant units
      significance: clamp01((maxSignificance - 1) / 4 + Math.min(0.15, (sigs.filter((s) => s >= 3).length - 1) * 0.05)),
      // log scale: ~500 lines -> 0.57, ~5000 -> 0.79, ~50k -> 1 (big dumps no longer all tie)
      size: clamp01(Math.log10(Math.max(1, effectiveLines)) / 4.7),
      // ~30 files -> 0.59, ~300 -> 1
      breadth: clamp01(Math.log10(Math.max(1, files.size)) / 2.5),
      // active days and span both count
      time: clamp01(0.6 * Math.min(1, days.size / 10) + 0.4 * Math.min(1, spanDays(f.startDate, f.endDate) / 60)),
      // external repos and starred projects reach more people
      reach: clamp01((repo && !repo.owned ? 0.5 : 0) + Math.log10(1 + (repo?.stars ?? 0)) / 6),
      kind: f.kind === "feature" ? 1 : 0.6,
    };
    const score = Object.entries(RANK_WEIGHTS).reduce(
      (s, [k, w]) => s + w * breakdown[k as keyof typeof RANK_WEIGHTS],
      0,
    );
    return {
      ...f,
      score: Math.round(score * 1000) / 1000,
      scoreBreakdown: Object.fromEntries(Object.entries(breakdown).map(([k, v]) => [k, Math.round(v * 100) / 100])),
      stats: {
        units: us.length,
        effectiveLines: Math.round(effectiveLines),
        files: files.size,
        activeDays: days.size,
        maxSignificance,
      },
      links: us.map((u) => u.url),
    } satisfies RankedFeature;
  });
  // Ties: more significant units first, then more code.
  const strong = (f: RankedFeature) => f.unitIds.filter((id) => (summaries.get(id)?.significance ?? 0) >= 3).length;
  return ranked.sort((a, b) => b.score - a.score || strong(b) - strong(a) || b.stats.effectiveLines - a.stats.effectiveLines);
}

function spanDays(start: string, end: string): number {
  return Math.max(0, (Date.parse(end) - Date.parse(start)) / 86_400_000);
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));
