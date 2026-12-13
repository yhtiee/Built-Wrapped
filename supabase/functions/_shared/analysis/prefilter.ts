// Stage A of the significance filter: cheap deterministic rules, no LLM.
// Drops work that can't be a feature or a relevant fix: bots, merges, reverts,
// lockfile/generated churn, tiny changes, formatting-only, rename-only,
// and docs/tests/CI-only changes.

import type { PrefilterVerdict, WorkUnit } from "../types.ts";
import { isBotLogin, isCiOrConfigPath, isDocPath, isNoisePath, isTestPath } from "./noise.ts";
import { parsePatch } from "./diff.ts";

export interface PrefilterOptions {
  /** Units below this many effective lines AND at or below maxTinyFiles are dropped. */
  minLines: number;
  maxTinyFiles: number;
  /** Minor-sounding titles are dropped if effective lines are below this. */
  minorTitleMaxLines: number;
}

export const DEFAULT_PREFILTER: PrefilterOptions = {
  minLines: 30,
  maxTinyFiles: 2,
  minorTitleMaxLines: 150,
};

const MINOR_TITLE =
  /^(chore|docs?|style|test|tests|ci|build|lint|format|deps?|release|bump|revert)(\(.+\))?!?:|\b(typo|typos|bump|bumps|lint|linting|prettier|formatting|reformat|rename|renamed|cleanup|clean up|wip|minor|nit|nits|version|readme|changelog|merge branch|update dependencies|upgrade dependencies)\b/i;

const REVERT_TITLE = /^revert\b/i;
const MERGE_TITLE = /^merge (branch|pull request|remote-tracking)\b/i;

export function prefilter(unit: WorkUnit, opts: PrefilterOptions = DEFAULT_PREFILTER): PrefilterVerdict {
  const real = unit.files.filter((f) => !isNoisePath(f.path));
  const effectiveLines = real.reduce((n, f) => n + f.additions + f.deletions, 0);
  const effectiveFiles = real.length;
  const verdict = (keep: boolean, reason?: string): PrefilterVerdict => ({ keep, reason, effectiveLines, effectiveFiles });

  if (isBotLogin(unit.authorLogin)) return verdict(false, "bot author");
  if (MERGE_TITLE.test(unit.title)) return verdict(false, "merge commit");
  if (REVERT_TITLE.test(unit.title)) return verdict(false, "revert");
  if (unit.type === "pr" && unit.state === "CLOSED") return verdict(false, "PR closed without merging");

  if (unit.files.length > 0 && effectiveFiles === 0) return verdict(false, "only lockfiles / generated / binary files");

  if (effectiveFiles > 0 && real.every((f) => isDocPath(f.path))) return verdict(false, "docs-only change");
  if (effectiveFiles > 0 && real.every((f) => isTestPath(f.path))) return verdict(false, "tests-only change");
  if (effectiveFiles > 0 && real.every((f) => isCiOrConfigPath(f.path))) return verdict(false, "CI / config-only change");

  if (effectiveLines < opts.minLines && effectiveFiles <= opts.maxTinyFiles)
    return verdict(false, `tiny change (${effectiveLines} lines in ${effectiveFiles} file(s))`);

  if (MINOR_TITLE.test(unit.title) && effectiveLines < opts.minorTitleMaxLines)
    return verdict(false, "minor change by title (chore/docs/style/typo/rename/bump…)");

  const withPatches = real.filter((f) => f.patch);
  if (withPatches.length > 0 && withPatches.length === real.length) {
    if (withPatches.every((f) => isWhitespaceOnly(f.patch))) return verdict(false, "formatting / whitespace-only");
    if (withPatches.every((f) => isWhitespaceOnly(f.patch) || isRenameOnly(f.patch)))
      return verdict(false, "rename-only (identifiers changed, structure identical)");
  }

  return verdict(true);
}

/** True if the patch only changes whitespace (or line wrapping). */
export function isWhitespaceOnly(patch: string | undefined): boolean {
  const { added, removed } = parsePatch(patch);
  if (added.length === 0 && removed.length === 0) return false;
  const norm = (lines: string[]) => lines.join("").replace(/\s+/g, "");
  return norm(added) === norm(removed);
}

/**
 * True if removed and added lines have identical token structure once identifiers
 * are replaced by a placeholder, i.e. the change is a pure rename.
 */
export function isRenameOnly(patch: string | undefined): boolean {
  const { added, removed } = parsePatch(patch);
  const a = added.filter((l) => l.trim());
  const r = removed.filter((l) => l.trim());
  if (a.length === 0 || a.length !== r.length) return false;
  const shape = (line: string) =>
    line
      .replace(/(["'`])(?:\\.|(?!\1).)*\1/g, "S") // string literals
      .replace(/[A-Za-z_$][\w$]*/g, "I") // identifiers & keywords
      .replace(/\s+/g, "");
  for (let i = 0; i < a.length; i++) if (shape(a[i]!) !== shape(r[i]!)) return false;
  // Must differ textually somewhere (otherwise it's a move/no-op, caught elsewhere).
  return a.join("\n") !== r.join("\n");
}
