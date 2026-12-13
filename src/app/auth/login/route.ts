// Start GitHub sign-in on the server: works before the page's JavaScript has loaded, and logs to the terminal.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/env";

export async function GET(request: NextRequest) {
  const { origin } = request.nextUrl;
  const pending: { name: string; value: string; options: object }[] = [];
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookies) => void pending.push(...cookies),
    },
  });

  console.log("[auth/login] starting GitHub sign-in");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    // read:user only: public repos and contributions need no extra scopes.
    options: { redirectTo: `${origin}/auth/callback`, scopes: "read:user", skipBrowserRedirect: true },
  });
  if (error || !data.url) {
    console.error("[auth/login] failed:", error?.message ?? "no URL returned");
    return NextResponse.redirect(`${origin}/?error=${encodeURIComponent("Couldn't start GitHub sign-in. Please try again.")}`);
  }

  // The PKCE verifier cookie must travel with the redirect so /auth/callback can finish the exchange.
  const res = NextResponse.redirect(data.url);
  for (const c of pending) res.cookies.set(c.name, c.value, c.options);
  console.log("[auth/login] redirecting to GitHub");
  return res;
}
