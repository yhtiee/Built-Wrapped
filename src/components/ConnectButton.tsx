"use client";

import { useState } from "react";

// A plain link to the server route, so it works even before hydration; the label change is feedback only.
export function ConnectButton({ label = "Connect GitHub", className = "mt-1" }: { label?: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <a
      href="/auth/login"
      onClick={() => setBusy(true)}
      aria-busy={busy}
      className={
        "inline-flex items-center justify-center gap-2 rounded-[6px] bg-accent px-4 py-2 " + className + "  text-sm font-semibold text-white hover:bg-accent-strong " +
        (busy ? "pointer-events-none opacity-70" : "")
      }
    >
      {busy && <span aria-hidden className="size-3 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
      {busy ? "Opening GitHub…" : label}
    </a>
  );
}
