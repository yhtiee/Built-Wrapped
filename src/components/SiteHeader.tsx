import Link from "next/link";
import { AccountMenu } from "@/components/AccountMenu";
import { Logo } from "@/components/brand/Logo";
import { createClient } from "@/lib/supabase/server";

export async function SiteHeader() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const meta = (data?.claims?.user_metadata ?? {}) as { user_name?: string; preferred_username?: string; avatar_url?: string };
  const login = meta.user_name ?? meta.preferred_username;

  return (
    <header className="border-b border-line">
      <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
        <Link href="/" aria-label="Built home">
          <Logo />
        </Link>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/demo" className="text-muted hover:text-ink">
            Example
          </Link>
          {data?.claims ? (
            <AccountMenu login={login ?? "you"} avatarUrl={meta.avatar_url ?? null} />
          ) : (
            <Link href="/auth/login" className="font-medium hover:text-accent">
              Sign in
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}
