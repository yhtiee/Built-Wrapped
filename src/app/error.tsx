"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="mx-auto max-w-6xl px-5 py-24 md:py-32">
      <p className="font-mono text-xs text-muted">error{error.digest ? ` · ${error.digest}` : ""}</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-[-0.03em]">Something broke on our side.</h1>
      <p className="mt-4 max-w-md leading-relaxed text-muted">It&apos;s not your work. Try again, and if it keeps happening, come back in a few minutes.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-8 rounded-[6px] bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-strong"
      >
        Try again
      </button>
    </div>
  );
}
