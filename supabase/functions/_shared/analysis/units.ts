// Step 2: turn PRs and direct commits into "work units", and render a unit as LLM input.

import type { FileChange, WorkUnit } from "../types.ts";
import type { PRNode } from "../github/discover.ts";
import type { DirectCommit } from "../github/changes.ts";
import { clusterCommits } from "./cluster-commits.ts";
import { isNoisePath } from "./noise.ts";
import { trimPatch } from "./diff.ts";
import { firstLine, sha256, truncate } from "../util.ts";

export function prToUnit(pr: PRNode, files: FileChange[]): WorkUnit {
  return {
    id: `pr:${pr.repo}#${pr.number}`,
    repo: pr.repo,
    type: "pr",
    title: pr.title,
    body: pr.body ?? "",
    url: pr.url,
    authorLogin: pr.authorLogin,
    createdAt: pr.createdAt,
    mergedAt: pr.mergedAt,
    state: pr.state,
    commitMessages: pr.commits.map((c) => c.message),
    commitShas: pr.commits.map((c) => c.oid),
    files,
    additions: pr.additions,
    deletions: pr.deletions,
  };
}

export interface CommitWithFiles extends DirectCommit {
  files: FileChange[];
}

/** Squash/merge commits created by merging one of the user's PRs, e.g. "Add login (#42)". */
export function isPRMergeCommit(message: string, prNumbers: Set<number>): boolean {
  const m = firstLine(message).match(/\(#(\d+)\)\s*$/) ?? firstLine(message).match(/^Merge pull request #(\d+)/);
  return !!m && prNumbers.has(Number(m[1]));
}

export function commitsToUnits(repo: string, login: string, commits: CommitWithFiles[]): WorkUnit[] {
  const clusters = clusterCommits(
    commits.map((c) => ({ ...c, paths: c.files.map((f) => f.path) })),
  );
  return clusters.map((group) => {
    const files = mergeFiles(group.flatMap((c) => c.files));
    // Title: the message of the commit with the most effective lines.
    const biggest = [...group].sort((a, b) => effLines(b.files) - effLines(a.files))[0]!;
    const first = group[0]!;
    const last = group[group.length - 1]!;
    return {
      id: `cc:${repo}@${first.sha.slice(0, 10)}`,
      repo,
      type: "commit_cluster" as const,
      title: firstLine(biggest.message),
      body: "",
      url: group.length === 1 ? first.url : `https://github.com/${repo}/compare/${first.sha}~1...${last.sha}`,
      authorLogin: login,
      createdAt: first.date,
      mergedAt: last.date,
      state: "COMMITTED",
      commitMessages: group.map((c) => c.message),
      commitShas: group.map((c) => c.sha),
      files,
      additions: files.reduce((n, f) => n + f.additions, 0),
      deletions: files.reduce((n, f) => n + f.deletions, 0),
    };
  });
}

function effLines(files: FileChange[]): number {
  return files.filter((f) => !isNoisePath(f.path)).reduce((n, f) => n + f.additions + f.deletions, 0);
}

/** Merge multiple changes to the same path (sum counts, concatenate patches). */
function mergeFiles(files: FileChange[]): FileChange[] {
  const byPath = new Map<string, FileChange>();
  for (const f of files) {
    const e = byPath.get(f.path);
    if (!e) byPath.set(f.path, { ...f });
    else {
      e.additions += f.additions;
      e.deletions += f.deletions;
      e.patch = [e.patch, f.patch].filter(Boolean).join("\n");
      if (f.status === "added" || e.status === "added") e.status = "added";
    }
  }
  return [...byPath.values()];
}

/** Compact text description of a unit for the LLM, within a character budget. */
export function renderUnitForLLM(unit: WorkUnit, budgetChars = 6000): string {
  const real = unit.files.filter((f) => !isNoisePath(f.path));
  const parts: string[] = [];
  parts.push(`ID: ${unit.id}`);
  parts.push(`Type: ${unit.type === "pr" ? `Pull request (${unit.state})` : `Direct commits (${unit.commitShas.length})`}`);
  parts.push(`Repo: ${unit.repo}`);
  parts.push(`Title: ${unit.title}`);
  if (unit.body.trim()) parts.push(`Description:\n${truncate(cleanBody(unit.body), 1200)}`);
  const msgs = unique(unit.commitMessages.map(firstLine)).filter((m) => m && m !== unit.title);
  if (msgs.length) parts.push(`Commit messages:\n${msgs.slice(0, 15).map((m) => "- " + truncate(m, 140)).join("\n")}`);
  parts.push(
    `Files changed (${real.length}, +${sum(real, "additions")}/-${sum(real, "deletions")} effective lines):\n` +
      real
        .slice(0, 40)
        .map((f) => `- ${f.path} [${f.status}] +${f.additions}/-${f.deletions}`)
        .join("\n") +
      (real.length > 40 ? `\n- … ${real.length - 40} more files` : ""),
  );

  let text = parts.join("\n");
  // Spend the remaining budget on diffs of the biggest files.
  const byImpact = [...real].filter((f) => f.patch).sort((a, b) => b.additions + b.deletions - (a.additions + a.deletions));
  const diffs: string[] = [];
  let remaining = budgetChars - text.length;
  for (const f of byImpact) {
    if (remaining < 300) break;
    const snippet = `--- ${f.path}\n${trimPatch(f.patch, 30)}`;
    const piece = snippet.length > remaining ? snippet.slice(0, remaining) + "\n…" : snippet;
    diffs.push(piece);
    remaining -= piece.length;
  }
  if (diffs.length) text += `\nKey diffs:\n${diffs.join("\n")}`;
  return text;
}

/**
 * Map a unit ID as written by an LLM back to a real one. Models sometimes shorten IDs
 * ("36dbc72fb6" for "cc:owner/repo@36dbc72fb6", "#12" for "pr:owner/repo#12") or change case.
 * Returns null if there is no single unambiguous match.
 */
export function resolveUnitId(returned: string, validIds: Iterable<string>): string | null {
  const ids = [...validIds];
  const r = returned.trim();
  if (!r) return null;
  if (ids.includes(r)) return r;
  const lower = r.toLowerCase();
  const ci = ids.filter((id) => id.toLowerCase() === lower);
  if (ci.length === 1) return ci[0]!;
  // Suffix after "@" (commit cluster sha) or "#" (PR number).
  const tail = lower.replace(/^.*[@#]/, "").replace(/^#/, "");
  if (tail) {
    const bySuffix = ids.filter((id) => {
      const idTail = id.toLowerCase().replace(/^.*[@#]/, "");
      return idTail === tail || (tail.length >= 7 && (idTail.startsWith(tail) || tail.startsWith(idTail)));
    });
    if (bySuffix.length === 1) return bySuffix[0]!;
  }
  return null;
}

export async function unitInputHash(unit: WorkUnit, promptVersion: string): Promise<string> {
  return sha256(promptVersion + "\n" + renderUnitForLLM(unit));
}

function cleanBody(body: string): string {
  return body
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "[image]")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const unique = <T>(xs: T[]) => [...new Set(xs)];
const sum = (fs: FileChange[], k: "additions" | "deletions") => fs.reduce((n, f) => n + f[k], 0);
