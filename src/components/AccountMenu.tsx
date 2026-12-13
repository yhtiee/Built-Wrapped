"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { deleteMyData } from "@/app/account/actions";
import { ConfirmDialog } from "@/components/ConfirmDialog";

/** Signed-in menu. A <details> element, so it opens even before the page's JavaScript loads. */
export function AccountMenu({ login, avatarUrl }: { login: string; avatarUrl: string | null }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [confirm, setConfirm] = useState<"signout" | "delete" | null>(null);
  const close = () => ref.current?.removeAttribute("open");
  const ask = (which: "signout" | "delete") => {
    close();
    setConfirm(which);
  };
  const item = "block w-full px-3 py-2 text-left text-sm hover:bg-subtle";

  return (
    <>
    <details ref={ref} className="relative [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-[6px] px-2 py-1 text-sm hover:bg-subtle">
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt="" width={24} height={24} className="rounded-full border border-line" />
        ) : null}
        <span className="font-mono text-xs">@{login}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className="text-muted">
          <path d="m2 3.5 3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-[6px] border border-line bg-canvas py-1">
        <Link href="/generate" onClick={close} className={item}>
          Your wrap
        </Link>
        <Link href="/demo" onClick={close} className={item}>
          Example reel
        </Link>
        <button type="button" onClick={() => ask("signout")} className={item}>
          Sign out
        </button>
        <div className="border-t border-line">
          <button type="button" onClick={() => ask("delete")} className={item + " text-danger"}>
            Delete my data
          </button>
        </div>
      </div>
    </details>
    <ConfirmDialog
      open={confirm === "signout"}
      onClose={() => setConfirm(null)}
      title="Sign out of Built?"
      body="Your wrap stays saved. Sign in with GitHub again any time to see it."
      confirmLabel="Sign out"
      pendingLabel="Signing out…"
      action="/auth/signout"
    />
    <ConfirmDialog
      open={confirm === "delete"}
      onClose={() => setConfirm(null)}
      tone="danger"
      title="Delete your data?"
      body={
        <>
          This removes your wrap, its published link, and everything Built stored about you, then signs you out.{" "}
          <span className="font-medium text-ink">It can&apos;t be undone.</span>
        </>
      }
      confirmLabel="Delete my data"
      pendingLabel="Deleting…"
      action={deleteMyData}
    />
    </>
  );
}
