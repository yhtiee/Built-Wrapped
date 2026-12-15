import { Scene, type SceneMode } from "@/components/generate/scenes";
import { sceneData, STAGES, type StageStatus } from "@/lib/wrap";
import type { WrapState } from "@/lib/wrap";

/** The large panel on the generate page: the current step's scene, its live message and progress. */
export function LiveStage({
  status,
  mode,
  tone = "running",
  progress,
  title,
  message,
  checkedAt,
}: {
  status: StageStatus;
  mode: SceneMode;
  tone?: "running" | "ready" | "failed";
  progress?: WrapState["progress"];
  title: string;
  message: string;
  checkedAt: string | null;
}) {
  const index = STAGES.findIndex((s) => s.status === status);
  const total = progress?.total ?? 0;
  const done = Math.min(total, progress?.done ?? 0);
  return (
    <section className="overflow-hidden rounded-[8px] border border-line bg-subtle" aria-label="Current step">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5 font-mono text-xs text-muted">
        <span>
          {tone === "ready" ? (
            <span className="text-accent">+ ready</span>
          ) : tone === "failed" ? (
            <span className="text-danger">− stopped at {String(index + 1).padStart(2, "0")}</span>
          ) : (
            <>
              now · {String(index + 1).padStart(2, "0")} / {String(STAGES.length).padStart(2, "0")}
            </>
          )}
        </span>
        <span data-live={checkedAt ? "yes" : "no"}>{checkedAt ? `updated ${checkedAt}` : "reload to see new progress"}</span>
      </div>
      <div className="mx-auto max-w-[480px] px-6 pb-2 pt-6">
        <Scene status={status} mode={mode} data={sceneData(progress)} />
      </div>
      <div className="border-t border-line bg-canvas px-5 py-4">
        <h2 className="text-lg font-semibold tracking-[-0.01em]">{title}</h2>
        <p className="mt-1 text-sm text-muted" aria-live="polite">
          {message}
        </p>
        {tone === "running" && total > 0 && (
          <div className="mt-3 flex items-center gap-3">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-subtle">
              <div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${(done / total) * 100}%` }} />
            </div>
            <span className="font-mono text-xs text-muted tnum">
              {done} / {total}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
