// Step 1: discover what the user touched in a year (public data only).

import type { RepoInfo, UserProfile } from "../types.ts";
import type { GitHubClient } from "./client.ts";
import { truncate } from "../util.ts";

export interface RepoContribution {
  repo: string; // owner/name
  commitCount: number;
  prCount: number;
  isPrivate: boolean;
  isFork: boolean;
  stars: number;
  owner: string;
}

export interface Discovery {
  profile: UserProfile;
  totalCommitContributions: number;
  totalPullRequestContributions: number;
  repos: RepoContribution[];
}

export interface PRNode {
  number: number;
  title: string;
  body: string;
  url: string;
  state: string; // OPEN | CLOSED | MERGED
  createdAt: string;
  mergedAt: string | null;
  additions: number;
  deletions: number;
  changedFiles: number;
  repo: string;
  authorLogin: string;
  commits: { oid: string; message: string }[];
}

const REPO_FIELDS = `nameWithOwner isPrivate isFork stargazerCount owner { login }`;

/** No GitHub user with that login (organizations count as not found: wraps are for people). */
export class GitHubUserNotFoundError extends Error {
  constructor(readonly login: string) {
    super(`GitHub user "${login}" not found`);
    this.name = "GitHubUserNotFoundError";
  }
}

export async function discover(gh: GitHubClient, login: string, year: number): Promise<Discovery> {
  const from = `${year}-01-01T00:00:00Z`;
  const to = `${year}-12-31T23:59:59Z`;
  const data = await gh.graphql<any>(
    `query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        login name avatarUrl
        contributionsCollection(from: $from, to: $to) {
          totalCommitContributions
          totalPullRequestContributions
          commitContributionsByRepository(maxRepositories: 100) {
            repository { ${REPO_FIELDS} } contributions { totalCount }
          }
          pullRequestContributionsByRepository(maxRepositories: 100) {
            repository { ${REPO_FIELDS} } contributions { totalCount }
          }
        }
      }
    }`,
    { login, from, to },
  );
  const user = data?.user;
  if (!user) throw new GitHubUserNotFoundError(login);
  const cc = user.contributionsCollection;

  const byRepo = new Map<string, RepoContribution>();
  const upsert = (r: any): RepoContribution => {
    const key = r.nameWithOwner as string;
    let entry = byRepo.get(key);
    if (!entry) {
      entry = {
        repo: key,
        commitCount: 0,
        prCount: 0,
        isPrivate: r.isPrivate,
        isFork: r.isFork,
        stars: r.stargazerCount,
        owner: r.owner.login,
      };
      byRepo.set(key, entry);
    }
    return entry;
  };
  for (const c of cc.commitContributionsByRepository ?? []) upsert(c.repository).commitCount += c.contributions.totalCount;
  for (const c of cc.pullRequestContributionsByRepository ?? []) upsert(c.repository).prCount += c.contributions.totalCount;

  return {
    profile: { login: user.login, name: user.name, avatarUrl: user.avatarUrl },
    totalCommitContributions: cc.totalCommitContributions,
    totalPullRequestContributions: cc.totalPullRequestContributions,
    // Public repos only, by design.
    repos: [...byRepo.values()].filter((r) => !r.isPrivate),
  };
}

/** All PRs authored by the user and created in the year (GitHub search caps at 1000). */
export async function searchAuthoredPRs(
  gh: GitHubClient,
  login: string,
  year: number,
  maxPRs = 1000,
): Promise<PRNode[]> {
  const out: PRNode[] = [];
  let after: string | null = null;
  const q = `author:${login} is:pr is:public created:${year}-01-01..${year}-12-31`;
  while (out.length < maxPRs) {
    const data: any = await gh.graphql(
      `query($q: String!, $after: String) {
        search(query: $q, type: ISSUE, first: 50, after: $after) {
          pageInfo { hasNextPage endCursor }
          nodes {
            ... on PullRequest {
              number title body url state createdAt mergedAt additions deletions changedFiles
              author { login }
              repository { nameWithOwner isPrivate }
              commits(first: 100) { nodes { commit { oid message } } }
            }
          }
        }
      }`,
      { q, after },
    );
    for (const n of data.search.nodes ?? []) {
      if (!n?.number || n.repository?.isPrivate) continue;
      out.push({
        number: n.number,
        title: n.title,
        body: n.body ?? "",
        url: n.url,
        state: n.state,
        createdAt: n.createdAt,
        mergedAt: n.mergedAt,
        additions: n.additions,
        deletions: n.deletions,
        changedFiles: n.changedFiles,
        repo: n.repository.nameWithOwner,
        authorLogin: n.author?.login ?? login,
        commits: (n.commits?.nodes ?? []).map((c: any) => ({ oid: c.commit.oid, message: c.commit.message })),
      });
    }
    if (!data.search.pageInfo.hasNextPage) break;
    after = data.search.pageInfo.endCursor;
  }
  return out.slice(0, maxPRs);
}

export async function getRepoInfo(gh: GitHubClient, fullName: string, login: string): Promise<RepoInfo | null> {
  const [owner, name] = fullName.split("/") as [string, string];
  const data: any = await gh.graphql(
    `query($owner: String!, $name: String!) {
      repository(owner: $owner, name: $name) {
        nameWithOwner description stargazerCount isFork isPrivate
        owner { login }
        defaultBranchRef { name }
        repositoryTopics(first: 10) { nodes { topic { name } } }
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
      }
    }`,
    { owner, name },
  ).catch(() => null);
  const r = data?.repository;
  if (!r || r.isPrivate) return null;

  const readme = await gh.rest<string>(`/repos/${owner}/${name}/readme`, {}, "application/vnd.github.raw");

  return {
    fullName: r.nameWithOwner,
    owner: r.owner.login,
    name,
    owned: r.owner.login.toLowerCase() === login.toLowerCase(),
    isFork: r.isFork,
    stars: r.stargazerCount,
    description: r.description,
    topics: (r.repositoryTopics?.nodes ?? []).map((n: any) => n.topic.name),
    languages: Object.fromEntries((r.languages?.edges ?? []).map((e: any) => [e.node.name, e.size])),
    readmeExcerpt: typeof readme === "string" ? truncate(stripReadmeNoise(readme), 1500) : null,
    defaultBranch: r.defaultBranchRef?.name ?? "main",
  };
}

function stripReadmeNoise(md: string): string {
  return md
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // images / badges
    .replace(/<img[^>]*>/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
