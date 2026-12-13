// Public username preview for the home page: avatar, name and public repo count.
// Uses the server's GitHub token (a Supabase secret) and a per-IP rate limit. Deploy with --no-verify-jwt.

import postgres from "postgres";
import { CORS_HEADERS, GITHUB_LOGIN, json } from "../_shared/edge.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1, idle_timeout: 20 });
const LIMIT_PER_MINUTE = 30;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  const login = new URL(req.url).searchParams.get("login")?.trim() ?? "";
  if (!GITHUB_LOGIN.test(login)) return json({ error: "Not a valid GitHub username" }, 400);

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "unknown";
  const [hit] = await sql<{ hits: number }[]>`
    insert into "github-wrap".rate_limits (key, window_start, hits) values (${"preview:" + ip}, date_trunc('minute', now()), 1)
    on conflict (key) do update set
      hits = case when "github-wrap".rate_limits.window_start = date_trunc('minute', now()) then "github-wrap".rate_limits.hits + 1 else 1 end,
      window_start = date_trunc('minute', now())
    returning hits`;
  if ((hit?.hits ?? 0) > LIMIT_PER_MINUTE) return json({ error: "Too many lookups; try again in a minute" }, 429);

  const res = await fetch(`https://api.github.com/users/${encodeURIComponent(login)}`, {
    headers: {
      Authorization: `Bearer ${Deno.env.get("GW_GITHUB_SERVER_TOKEN")}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "github-wrap",
    },
  });
  if (res.status === 404) return json({ error: "No GitHub user with that name" }, 404);
  if (!res.ok) return json({ error: "GitHub is unavailable right now" }, 502);
  const u = (await res.json()) as { login: string; name: string | null; avatar_url: string; public_repos: number; type: string };
  if (u.type !== "User") return json({ error: "That's an organization; wraps are for people" }, 404);

  return json(
    { login: u.login, name: u.name, avatarUrl: u.avatar_url, publicRepos: u.public_repos },
    200,
    { "Cache-Control": "public, max-age=300" },
  );
});
