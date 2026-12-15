"use client";

import { useEffect, useId, useState } from "react";
import { functionsUrl, SUPABASE_ANON_KEY } from "@/lib/supabase/env";
import { GITHUB_LOGIN } from "@/lib/wrap";

interface Preview {
  login: string;
  name: string | null;
  avatarUrl: string;
  publicRepos: number;
}

/**
 * Type a GitHub username and build its wrap. A plain GET form to /generate, so it works before the page's
 * JavaScript loads; once it has, the profile Built will read is previewed as you type.
 */
export function StartForm({ preview: showPreview = true }: { preview?: boolean }) {
  const id = useId();
  const [login, setLogin] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPreview(null);
    setError(null);
    const value = login.trim().replace(/^@/, "");
    if (!value) return;
    if (!GITHUB_LOGIN.test(value)) return setError("That isn't a valid GitHub username.");
    if (!showPreview) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`${functionsUrl("gw-github-preview")}?login=${encodeURIComponent(value)}`, {
          headers: { apikey: SUPABASE_ANON_KEY },
          signal: ctl.signal,
        });
        const body = await res.json();
        if (res.ok) setPreview(body);
        else setError(body.error ?? "Couldn't look that up.");
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError("Couldn't reach GitHub.");
      } finally {
        setLoading(false);
      }
    }, 400);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [login, showPreview]);

  return (
    <form action="/generate" method="get" onSubmit={() => setBusy(true)}>
      <label htmlFor={id} className="sr-only">
        GitHub username
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="flex h-10 flex-1 items-center rounded-[6px] border border-line bg-canvas focus-within:border-link">
          <span className="pl-3 font-mono text-sm text-muted" aria-hidden>
            @
          </span>
          <input
            id={id}
            name="login"
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            placeholder="github-username"
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="w-full bg-transparent px-1.5 py-2 font-mono text-sm outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          aria-busy={busy}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[6px] bg-accent px-5 text-sm font-semibold text-white hover:bg-accent-strong disabled:opacity-70"
        >
          {busy && <span aria-hidden className="size-3 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
          {busy ? "Starting…" : "Build the wrap"}
        </button>
      </div>
      <div className="mt-3 flex min-h-10 justify-center text-sm" aria-live="polite">
        {!loading && !preview && !error && (
          <span className="text-xs leading-relaxed text-muted">Any GitHub username works: yours, or someone you want to see.</span>
        )}
        {loading && !preview && <span className="text-muted">Looking up…</span>}
        {preview && (
          <div className="flex items-center gap-3 text-left">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview.avatarUrl} alt="" width={36} height={36} className="rounded-full border border-line" />
            <div className="leading-tight">
              <div className="font-medium">{preview.name ?? preview.login}</div>
              <div className="font-mono text-xs text-muted">
                {preview.publicRepos} public {preview.publicRepos === 1 ? "repo" : "repos"} to read
              </div>
            </div>
          </div>
        )}
        {error && <span className="text-danger">{error}</span>}
      </div>
    </form>
  );
}
