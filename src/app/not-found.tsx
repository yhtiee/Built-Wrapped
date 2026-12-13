import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-24 md:py-32">
      <div className="max-w-xl border-t border-ink pt-6 font-mono text-sm">
        <div className="bg-[#ffebe9] px-3 text-[#82071e]">− this page</div>
      </div>
      <h1 className="mt-8 text-4xl font-semibold tracking-[-0.03em]">Nothing was built here.</h1>
      <p className="mt-4 max-w-md leading-relaxed text-muted">
        The link may be wrong, or the wrap hasn&apos;t been published by its owner yet.
      </p>
      <div className="mt-8 flex gap-3 text-sm">
        <Link href="/" className="rounded-[6px] bg-accent px-4 py-2 font-semibold text-white hover:bg-accent-strong">
          Make your own
        </Link>
        <Link href="/demo" className="rounded-[6px] border border-line px-4 py-2 font-medium hover:bg-subtle">
          See an example
        </Link>
      </div>
    </div>
  );
}
