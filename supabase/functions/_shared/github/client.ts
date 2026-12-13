// Thin fetch-based GitHub client: REST + GraphQL, rate-limit aware, optional response cache.
// Plain fetch (no Octokit) so the same code runs unchanged in Node and Supabase Edge (Deno).

import type { KVCache } from "../types.ts";
import { sha256, sleep } from "../util.ts";

const API = "https://api.github.com";

export interface GitHubClientOptions {
  token: string;
  /** If set, GET/GraphQL responses are cached here (fixtures for offline re-runs). */
  cache?: KVCache;
  /** When true, ignore cached values (but still write fresh ones). */
  refresh?: boolean;
  userAgent?: string;
  maxRetries?: number;
  /** Longest single rate-limit wait; beyond it a GitHubRateLimitError is thrown. Default 5 min. */
  maxWaitMs?: number;
}

export class GitHubError extends Error {
  constructor(
    message: string,
    public status: number,
    public body?: unknown,
  ) {
    super(message);
  }
}

/** Rate-limited for longer than the client may wait (time-limited workers re-queue instead). */
export class GitHubRateLimitError extends GitHubError {
  constructor(public retryAfterMs: number) {
    super(`GitHub rate limit; resets in ${Math.round(retryAfterMs / 1000)}s`, 429);
  }
}

export class GitHubClient {
  requestCount = 0;
  rateRemaining: number | null = null;

  constructor(private opts: GitHubClientOptions) {}

  private headers(accept = "application/vnd.github+json"): Record<string, string> {
    return {
      Authorization: `Bearer ${this.opts.token}`,
      Accept: accept,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": this.opts.userAgent ?? "wrapped-analyzer",
    };
  }

  private async cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const cache = this.opts.cache;
    if (!cache) return load();
    const k = "gh:" + (await sha256(key));
    if (!this.opts.refresh) {
      const hit = await cache.get<T>(k);
      if (hit !== undefined) return hit;
    }
    const value = await load();
    await cache.set(k, value);
    return value;
  }

  private async send(url: string, init: RequestInit): Promise<Response> {
    const maxRetries = this.opts.maxRetries ?? 5;
    for (let attempt = 0; ; attempt++) {
      this.requestCount++;
      const res = await fetch(url, init);
      const remaining = res.headers.get("x-ratelimit-remaining");
      if (remaining !== null) this.rateRemaining = Number(remaining);

      const rateLimited =
        res.status === 429 ||
        (res.status === 403 &&
          (remaining === "0" || res.headers.get("retry-after") !== null));
      const transient = res.status >= 500 && res.status <= 504;

      if ((rateLimited || transient) && attempt < maxRetries) {
        let waitMs = 2 ** attempt * 1000;
        const retryAfter = res.headers.get("retry-after");
        const reset = res.headers.get("x-ratelimit-reset");
        if (retryAfter) waitMs = Number(retryAfter) * 1000;
        else if (rateLimited && reset) waitMs = Math.max(1000, Number(reset) * 1000 - Date.now() + 1000);
        const maxWait = this.opts.maxWaitMs ?? 5 * 60_000;
        if (rateLimited && waitMs > maxWait) throw new GitHubRateLimitError(waitMs);
        await sleep(Math.min(waitMs, maxWait));
        continue;
      }
      return res;
    }
  }

  /** GET a REST path. Returns null on 404 (and 409 empty repo / 451 blocked). */
  async rest<T = unknown>(
    path: string,
    params: Record<string, string | number | undefined> = {},
    accept?: string,
  ): Promise<T | null> {
    const url = new URL(path.startsWith("http") ? path : API + path);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
    return this.cached(`GET ${url} ${accept ?? ""}`, async () => {
      const res = await this.send(url.toString(), { headers: this.headers(accept) });
      if (res.status === 404 || res.status === 409 || res.status === 451) return null;
      if (!res.ok) throw new GitHubError(`GitHub ${res.status} for ${url.pathname}`, res.status, await safeText(res));
      if (accept?.includes("raw")) return (await res.text()) as T;
      return (await res.json()) as T;
    });
  }

  /** Page through a REST list endpoint (per_page=100) up to maxItems. */
  async paginate<T>(
    path: string,
    params: Record<string, string | number | undefined> = {},
    maxItems = 1000,
  ): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; out.length < maxItems; page++) {
      const items = await this.rest<T[]>(path, { ...params, per_page: 100, page });
      if (!items || items.length === 0) break;
      out.push(...items);
      if (items.length < 100) break;
    }
    return out.slice(0, maxItems);
  }

  async graphql<T = any>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    return this.cached(`GQL ${query} ${JSON.stringify(variables)}`, async () => {
      const res = await this.send(`${API}/graphql`, {
        method: "POST",
        headers: { ...this.headers(), "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables }),
      });
      const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
      if (!res.ok || (json.errors && !json.data)) {
        throw new GitHubError(
          `GitHub GraphQL error: ${json.errors?.map((e) => e.message).join("; ") ?? res.status}`,
          res.status,
          json,
        );
      }
      return json.data as T;
    });
  }
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return "";
  }
}
