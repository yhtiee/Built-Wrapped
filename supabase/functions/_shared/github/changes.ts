// Fetch file-level changes for PRs and direct commits.

import type { FileChange } from "../types.ts";
import type { GitHubClient } from "./client.ts";

const MAX_FILES = 300;

export async function getPRFiles(gh: GitHubClient, repo: string, number: number): Promise<FileChange[]> {
  const files = await gh.paginate<any>(`/repos/${repo}/pulls/${number}/files`, {}, MAX_FILES);
  return files.map(toFileChange);
}

export interface DirectCommit {
  sha: string;
  message: string;
  date: string;
  authorLogin: string | null;
  parents: number;
  url: string;
}

/** Commits authored by `login` in the repo's default branch during the year. */
export async function listAuthoredCommits(
  gh: GitHubClient,
  repo: string,
  login: string,
  year: number,
  max = 500,
): Promise<DirectCommit[]> {
  const items = await gh.paginate<any>(
    `/repos/${repo}/commits`,
    { author: login, since: `${year}-01-01T00:00:00Z`, until: `${year}-12-31T23:59:59Z` },
    max,
  );
  return items.map((c) => ({
    sha: c.sha,
    message: c.commit?.message ?? "",
    date: c.commit?.author?.date ?? c.commit?.committer?.date,
    authorLogin: c.author?.login ?? null,
    parents: c.parents?.length ?? 1,
    url: c.html_url,
  }));
}

export async function getCommitFiles(gh: GitHubClient, repo: string, sha: string): Promise<FileChange[]> {
  const c = await gh.rest<any>(`/repos/${repo}/commits/${sha}`);
  return (c?.files ?? []).slice(0, MAX_FILES).map(toFileChange);
}

function toFileChange(f: any): FileChange {
  return {
    path: f.filename,
    status: f.status,
    additions: f.additions ?? 0,
    deletions: f.deletions ?? 0,
    patch: f.patch,
  };
}
