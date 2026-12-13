// Store the signed-in user's GitHub OAuth token (encrypted) and profile.
// Called by the web app right after the OAuth callback with the user's session and the provider token.
// The token must belong to the same GitHub account the user signed in with.

import postgres from "postgres";
import { importKey, seal } from "../_shared/crypto.ts";
import { CORS_HEADERS, json } from "../_shared/edge.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1, idle_timeout: 20 });

interface AuthUser {
  id: string;
  identities?: { provider: string; id?: string; identity_data?: { provider_id?: string; sub?: string } }[];
}

interface GitHubUser {
  id: number;
  login: string;
  name: string | null;
  avatar_url: string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = req.headers.get("Authorization") ?? "";
  const userRes = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY")! },
  });
  if (!userRes.ok) return json({ error: "Not signed in" }, 401);
  const user = (await userRes.json()) as AuthUser;

  const { providerToken } = (await req.json().catch(() => ({}))) as { providerToken?: string };
  if (!providerToken || typeof providerToken !== "string" || providerToken.length > 512) {
    return json({ error: "Missing GitHub token" }, 400);
  }

  const ghRes = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${providerToken}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "github-wrap",
    },
  });
  if (!ghRes.ok) return json({ error: "GitHub didn't accept the token" }, 401);
  const gh = (await ghRes.json()) as GitHubUser;

  // The token must be for the GitHub identity linked to this Supabase user.
  const githubIds = (user.identities ?? [])
    .filter((i) => i.provider === "github")
    .flatMap((i) => [i.id, i.identity_data?.provider_id, i.identity_data?.sub])
    .filter(Boolean)
    .map(String);
  if (!githubIds.includes(String(gh.id))) return json({ error: "That GitHub account isn't the one you signed in with" }, 403);

  const key = await importKey(Deno.env.get("GW_TOKEN_ENCRYPTION_KEY") ?? "");
  const sealed = await seal(key, providerToken, user.id);

  await sql.begin(async (tx) => {
    // A login can move between GitHub accounts (renames); the newest owner wins.
    await tx`delete from "github-wrap".profiles where login = ${gh.login}::extensions.citext and user_id <> ${user.id}::uuid`;
    await tx`
      insert into "github-wrap".profiles (user_id, github_id, login, name, avatar_url, updated_at)
      values (${user.id}::uuid, ${gh.id}, ${gh.login}, ${gh.name}, ${gh.avatar_url}, now())
      on conflict (user_id) do update set github_id = excluded.github_id, login = excluded.login,
        name = excluded.name, avatar_url = excluded.avatar_url, updated_at = now()`;
    await tx`
      insert into "github-wrap".github_tokens (user_id, ciphertext, iv, updated_at)
      values (${user.id}::uuid, ${sealed.ciphertext}, ${sealed.iv}, now())
      on conflict (user_id) do update set ciphertext = excluded.ciphertext, iv = excluded.iv, updated_at = now()`;
    // Keep wrap rows in step with a renamed login.
    await tx`update "github-wrap".wraps set login = ${gh.login}::extensions.citext where user_id = ${user.id}::uuid and login <> ${gh.login}::extensions.citext`;
  });

  return json({ login: gh.login, name: gh.name, avatarUrl: gh.avatar_url });
});
