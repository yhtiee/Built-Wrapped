"use client";

import { useEffect, useId, useRef } from "react";
import { useFormStatus } from "react-dom";

type Action = string | ((formData: FormData) => void | Promise<void>);

/**
 * A small confirmation dialog built on the native <dialog> (focus trap, Esc to close, inert page behind).
 * Confirming either submits a form (`action`: a URL posted to, or a server action) or runs `onConfirm`.
 */
export function ConfirmDialog({
  open,
  onClose,
  title,
  body,
  confirmLabel,
  pendingLabel,
  tone = "default",
  action,
  onConfirm,
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  pendingLabel?: string;
  tone?: "default" | "danger";
  action?: Action;
  onConfirm?: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      // Every way of closing (Esc, Cancel, backdrop) goes through the native close event, so onClose runs once.
      onClose={onClose}
      // A click on the backdrop lands on the <dialog> itself; clicks inside land on its children.
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      className="m-auto w-[min(26rem,calc(100vw-2.5rem))] rounded-[8px] border border-line bg-canvas p-0 text-ink backdrop:bg-[#1f2328]/40 open:animate-rise"
    >
      <div className="p-6">
        <h2 id={titleId} className="text-lg font-semibold tracking-[-0.01em]">
          {title}
        </h2>
        <div id={bodyId} className="mt-2 text-sm leading-relaxed text-muted">
          {body}
        </div>
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-line bg-subtle px-6 py-4 sm:flex-row sm:justify-end">
        <button
          type="button"
          autoFocus
          onClick={() => ref.current?.close()}
          className="h-9 rounded-[6px] border border-line bg-canvas px-4 text-sm font-medium hover:bg-subtle"
        >
          Cancel
        </button>
        {action !== undefined ? (
          typeof action === "string" ? (
            <form action={action} method="post">
              <ConfirmButton tone={tone} label={confirmLabel} pendingLabel={pendingLabel} />
            </form>
          ) : (
            <form action={action}>
              <ConfirmButton tone={tone} label={confirmLabel} pendingLabel={pendingLabel} />
            </form>
          )
        ) : (
          <ConfirmButton tone={tone} label={confirmLabel} pendingLabel={pendingLabel} onClick={onConfirm} busy={busy} />
        )}
      </div>
    </dialog>
  );
}

function ConfirmButton({
  tone,
  label,
  pendingLabel,
  onClick,
  busy = false,
}: {
  tone: "default" | "danger";
  label: string;
  pendingLabel?: string;
  onClick?: () => void;
  busy?: boolean;
}) {
  const { pending } = useFormStatus();
  const working = pending || busy;
  return (
    <button
      type={onClick ? "button" : "submit"}
      onClick={onClick}
      disabled={working}
      className={
        "inline-flex h-9 w-full items-center justify-center gap-2 rounded-[6px] px-4 text-sm font-semibold text-white disabled:opacity-70 sm:w-auto " +
        (tone === "danger" ? "bg-danger hover:bg-[#a40e26]" : "bg-ink hover:bg-[#32383f]")
      }
    >
      {working && <span aria-hidden className="size-3 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
      {working ? (pendingLabel ?? label) : label}
    </button>
  );
}
