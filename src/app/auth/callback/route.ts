// OAuth return: exchange the code for a session, hand the GitHub token to gw-github-connect
// (which verifies and encrypts it inside Supabase), then go build the wrap.
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { functionsUrl, SUPABASE_ANON_KEY } from "@/lib/supabase/env";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const back = (error: string, detail?: string) => {
    console.error(`[auth/callback] ${error}${detail ? ` (${detail})` : ""}`);
    return NextResponse.redirect(`${origin}/?error=${encodeURIComponent(error)}`);
  };
  console.log("[auth/callback] returned from GitHub");

  const code = searchParams.get("code");
  if (!code) return back(searchParams.get("error_description") ?? "Sign-in was cancelled.", searchParams.get("error") ?? undefined);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session) return back("Sign-in failed. Please try again.", error?.message);

  const providerToken = data.session.provider_token;
  if (!providerToken) return back("GitHub didn't return an access token. Please try again.");

  const res = await fetch(functionsUrl("gw-github-connect"), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${data.session.access_token}`,
      apikey: SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ providerToken }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return back(body.error ?? "Couldn't connect your GitHub account.", `gw-github-connect ${res.status}`);
  }
  console.log("[auth/callback] GitHub connected; going to /generate");
  return NextResponse.redirect(`${origin}/generate`);
}
