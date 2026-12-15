"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { startWrap } from "@/app/generate/actions";
import { ConfirmDialog } from "@/components/ConfirmDialog";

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

/** Controls above the reel: copy link, rebuild. Every wrap is public, so anyone gets them. */
export function ShareBar({ login, year, url }: { login: string; year: number; url: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [askRebuild, setAskRebuild] = useState(false);
  const [copied, copy] = useCopy(url);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <button type="button" onClick={copy} className="rounded-[6px] bg-accent px-3 py-1.5 font-medium text-white hover:bg-accent-strong">
        {copied ? "Copied" : "Copy link"}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => setAskRebuild(true)}
        className="rounded-[6px] px-3 py-1.5 text-muted hover:bg-subtle hover:text-ink disabled:opacity-60"
      >
        {busy ? "Starting…" : "Rebuild"}
      </button>
      <span className="text-muted">Anyone with the link can watch it.</span>
      <ConfirmDialog
        open={askRebuild}
        onClose={() => !busy && setAskRebuild(false)}
        title="Rebuild this wrap?"
        body="Built reads the latest public GitHub activity again and replaces this wrap. It takes a few minutes; the link keeps working."
        confirmLabel="Rebuild"
        pendingLabel="Starting…"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          await startWrap(login, year, true);
          router.push(`/generate?login=${encodeURIComponent(login)}&year=${year}`);
        }}
      />
    </div>
  );
}

/** The reel's last slide: copy the link, or make another. */
export function ShareOutro({ url }: { url: string }) {
  const [copied, copy] = useCopy(url);
  const btn = "rounded-[1.6cqw] px-[4cqw] py-[2.4cqw] text-[3.8cqw] font-semibold";
  return (
    <div className="flex flex-wrap gap-[2.5cqw]" data-interactive>
      <button type="button" onClick={copy} className={`${btn} bg-reel-accent text-reel`}>
        {copied ? "Link copied" : "Copy link"}
      </button>
      <Link href="/#start" className={`${btn} border border-reel-accent text-reel-accent`}>
        Make yours
      </Link>
    </div>
  );
}
