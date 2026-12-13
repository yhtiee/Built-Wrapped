"use client";

import { useEffect, useState } from "react";
import { functionsUrl, SUPABASE_ANON_KEY } from "@/lib/supabase/env";

interface Preview {
  login: string;
  name: string | null;
  avatarUrl: string;
  publicRepos: number;
}

const LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

/** Optional: look up a username to see what Built will read before connecting. */
export function UsernamePreview({ inline = false, action }: { inline?: boolean; action?: React.ReactNode } = {}) {
  const [login, setLogin] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setPreview(null);
    setError(null);
    const value = login.trim().replace(/^@/, "");
    if (!value) return;
    if (!LOGIN.test(value)) return setError("That isn't a valid GitHub username.");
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
  }, [login]);

  const field = (
    <div
      className={
        "flex items-center rounded-[6px] border border-line bg-subtle focus-within:border-link focus-within:bg-canvas " +
        (inline ? "h-10 flex-1 bg-canvas" : "mt-2")
      }
    >
      <span className="pl-3 font-mono text-sm text-muted" aria-hidden>
        @
      </span>
      <input
        id="login"
        value={login}
        onChange={(e) => setLogin(e.target.value)}
        placeholder="your-username"
        autoComplete="off"
        spellCheck={false}
        className="w-full bg-transparent px-1.5 py-2 font-mono text-sm outline-none"
      />
    </div>
  );

  return (
    <div>
      <label htmlFor="login" className={inline ? "sr-only" : "block text-sm font-medium"}>
        GitHub username
      </label>
      {inline ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          {field}
          {action}
        </div>
      ) : (
        field
      )}
      <div className={"mt-3 min-h-10 text-sm " + (inline ? "flex justify-center" : "")} aria-live="polite">
        {!loading && !preview && !error && (
          <span className="text-xs leading-relaxed text-muted">Type yours to see which profile Built will read.</span>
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
    </div>
  );
}
