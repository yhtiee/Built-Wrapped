"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { startWrap } from "@/app/generate/actions";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { usePublished } from "./publish-store";

function useCopy(url: string) {
  const [copied, setCopied] = useState(false);
  return [
    copied,
    async () => {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    },
  ] as const;
}

/** Owner controls above the reel: publish, copy link, rebuild. */
export function OwnerBar({ year, initialPublished, url }: { year: number; initialPublished: boolean; url: string }) {
  const router = useRouter();
  const [published, setPublished] = usePublished(initialPublished);
  const [busy, setBusy] = useState<"publish" | "rebuild" | null>(null);
  const [askRebuild, setAskRebuild] = useState(false);
  const [copied, copy] = useCopy(url);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <button
        type="button"
        disabled={busy !== null}
        onClick={async () => {
          setBusy("publish");
          await setPublished(!published, year);
          setBusy(null);
        }}
        className={
          "rounded-[6px] px-3 py-1.5 font-medium disabled:opacity-60 " +
          (published ? "border border-line hover:bg-subtle" : "bg-accent text-white hover:bg-accent-strong")
        }
      >
        {busy === "publish" ? "Saving…" : published ? "Unpublish" : "Publish"}
      </button>
      <button
        type="button"
        disabled={!published}
        onClick={copy}
        className="rounded-[6px] border border-line px-3 py-1.5 font-medium hover:bg-subtle disabled:opacity-40"
      >
        {copied ? "Copied" : "Copy link"}
      </button>
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => setAskRebuild(true)}
        className="rounded-[6px] px-3 py-1.5 text-muted hover:bg-subtle hover:text-ink disabled:opacity-60"
      >
        {busy === "rebuild" ? "Starting…" : "Rebuild"}
      </button>
      <span className="text-muted">{published ? "Anyone with the link can watch it." : "Only you can see this."}</span>
      <ConfirmDialog
        open={askRebuild}
        onClose={() => busy !== "rebuild" && setAskRebuild(false)}
        title="Rebuild your wrap?"
        body="Built reads your latest GitHub activity again and replaces this wrap. It takes a few minutes; the published link keeps working."
        confirmLabel="Rebuild"
        pendingLabel="Starting…"
        busy={busy === "rebuild"}
        onConfirm={async () => {
          setBusy("rebuild");
          await startWrap(year, true);
          router.push(`/generate?year=${year}`);
        }}
      />
    </div>
  );
}

/** The same publish/copy actions, styled for the reel's last slide. */
export function OwnerOutro({ year, initialPublished, url }: { year: number; initialPublished: boolean; url: string }) {
  const [published, setPublished] = usePublished(initialPublished);
  const [copied, copy] = useCopy(url);
  const btn = "rounded-[1.6cqw] px-[4cqw] py-[2.4cqw] text-[3.8cqw] font-semibold";
  return (
    <div className="flex flex-wrap gap-[2.5cqw]" data-interactive>
      {published ? (
        <button type="button" onClick={copy} className={`${btn} bg-reel-accent text-reel`}>
          {copied ? "Link copied" : "Copy link"}
        </button>
      ) : (
        <button type="button" onClick={() => setPublished(true, year)} className={`${btn} bg-reel-accent text-reel`}>
          Publish to share
        </button>
      )}
    </div>
  );
}
