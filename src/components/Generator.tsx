"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { getWrapStatus, startWrap } from "@/app/generate/actions";
import { LiveStage } from "@/components/generate/LiveStage";
import { Scene, type SceneMode } from "@/components/generate/scenes";
import { STAGES, stageIndex, stageOfProgress, type WrapState } from "@/lib/wrap";

export function Generator({
  login,
  year,
  initial,
  initialError,
}: {
  login: string;
  year: number;
  initial: WrapState | null;
  initialError: string | null;
}) {
  const router = useRouter();
  const supabase = useRef(createClient()).current;
  const [wrap, setWrap] = useState<WrapState | null>(initial);
  const [error, setError] = useState<string | null>(initialError);
  const [starting, setStarting] = useState(false);
  // Set only in the browser: if this never appears, the page's JavaScript isn't running.
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await getWrapStatus(login, year);
      if (r.wrap) setWrap(r.wrap);
      setError(r.error);
      setCheckedAt(new Date().toLocaleTimeString());
    } catch (e) {
      console.error("[generate] refresh failed", e);
      setError("Lost connection to the server; retrying…");
    }
  }, [login, year]);

  const restart = async () => {
    setStarting(true);
    const r = await startWrap(login, year, true);
    setWrap(r.wrap);
    setError(r.error);
    setStarting(false);
  };

  // Poll through the server (always works); Realtime makes updates instant when it's available.
  useEffect(() => setCheckedAt(new Date().toLocaleTimeString()), []);

  useEffect(() => {
    if (!wrap?.id || wrap.status === "ready" || wrap.status === "failed") return;
    const poll = setInterval(refresh, 4000);
    const channel = supabase
      .channel(`wrap-${wrap.id}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "github-wrap", table: "wraps", filter: `id=eq.${wrap.id}` },
        (payload) => setWrap((w) => (w ? { ...w, ...(payload.new as Partial<WrapState>) } : w)),
      )
      .subscribe();
    return () => {
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [supabase, wrap?.id, wrap?.status, refresh]);

  useEffect(() => {
    if (wrap?.status === "ready" && wrap.login) router.push(`/wrap/${wrap.login}/${year}`);
  }, [wrap?.status, wrap?.login, year, router]);

  if (!wrap) {
    return (
      <div className="space-y-4">
        <p role="alert" className="text-sm text-danger">
          {error ?? "Couldn't start your wrap."}
        </p>
        <RetryButton onClick={restart} busy={starting} />
      </div>
    );
  }

  if (wrap.status === "failed") {
    const failedAt = Math.max(0, STAGES.findIndex((s) => s.status === stageOfProgress(wrap.progress)));
    const stage = STAGES[failedAt]!;
    return (
      <div className="space-y-6">
        <LiveStage
          status={stage.status}
          mode="todo"
          tone="failed"
          title={`Stopped while ${stage.label.charAt(0).toLowerCase() + stage.label.slice(1)}`}
          message={wrap.error ?? "Something went wrong."}
          checkedAt={checkedAt}
        />
        <RetryButton onClick={restart} busy={starting} />
        <StepList at={failedAt} failed />
      </div>
    );
  }

  const at = stageIndex(wrap.status);

  if (wrap.status === "ready") {
    return (
      <div className="space-y-6">
        <LiveStage
          status="narrating"
          mode="done"
          tone="ready"
          title="Your wrap is ready."
          message="Opening it now…"
          checkedAt={checkedAt}
        />
        <StepList at={at} />
      </div>
    );
  }

  const stage = STAGES[Math.max(0, at)]!;
  return (
    <div className="space-y-6">
      <LiveStage
        status={stage.status}
        mode="active"
        progress={wrap.progress}
        title={stage.label}
        message={wrap.progress?.message || stage.detail}
        checkedAt={checkedAt}
      />
      <StepList at={at} />
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

/** Every step with its small illustration: grey when waiting, animating when active, finished when done.
 *  Hovering or focusing a finished step replays its scene. */
export function StepList({ at, failed = false }: { at: number; failed?: boolean }) {
  const [replay, setReplay] = useState<number | null>(null);
  return (
    <ol className="border-t border-ink">
      {STAGES.map((s, i) => {
        const state = failed && i === at ? "failed" : i < at ? "done" : i === at && !failed ? "active" : "todo";
        const mode: SceneMode = state === "active" || (state === "done" && replay === i) ? "active" : state === "done" ? "done" : "todo";
        return (
          <li
            key={s.status}
            tabIndex={state === "done" ? 0 : undefined}
            aria-label={state === "done" ? `${s.label}, done. Replays its illustration.` : undefined}
            onPointerEnter={() => state === "done" && setReplay(i)}
            onPointerLeave={() => setReplay(null)}
            onFocus={() => state === "done" && setReplay(i)}
            onBlur={() => setReplay(null)}
            className={
              "grid grid-cols-[4rem_2rem_1fr] items-center gap-x-3 border-b border-line py-2.5 outline-none focus-visible:bg-subtle " +
              (state === "done" ? "cursor-default hover:bg-subtle/60" : "")
            }
          >
            <span className={"rounded-[6px] border bg-canvas " + (state === "active" ? "border-ink/30" : "border-line")}>
              <Scene status={s.status} mode={mode} size="sm" />
            </span>
            <span
              className={
                "font-mono text-sm " +
                (state === "done" ? "text-accent" : state === "failed" ? "text-danger" : state === "active" ? "text-ink" : "text-[#afb8c1]")
              }
            >
              {state === "done" ? "+" : state === "failed" ? "−" : String(i + 1).padStart(2, "0")}
            </span>
            <span className={"text-sm font-medium " + (state === "todo" ? "text-muted" : "")}>
              {s.label}
              {state === "active" && (
                <span className="ml-2 inline-flex items-center gap-1.5 font-mono text-[11px] font-normal text-accent">
                  <span className="inline-block size-1.5 animate-pulse rounded-full bg-accent motion-reduce:animate-none" aria-hidden />
                  now
                </span>
              )}
              <span className="sr-only">
                {state === "done" ? "(done)" : state === "active" ? "(in progress)" : state === "failed" ? "(stopped here)" : ""}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function RetryButton({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="rounded-md border border-line bg-subtle px-4 py-2 text-sm font-semibold hover:bg-canvas disabled:opacity-60"
    >
      {busy ? "Starting…" : "Try again"}
    </button>
  );
}
