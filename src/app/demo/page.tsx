import type { Metadata } from "next";
import Link from "next/link";
import { ReelPlayer } from "@/components/reel/ReelPlayer";
import { DEMO_PROFILE, DEMO_SLIDES } from "@/lib/demo-wrap";

export const metadata: Metadata = {
  title: "Example reel",
  description: "An example of a Built year-in-review reel, for a fictional developer.",
};

export default function DemoPage() {
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-12 gap-x-6 gap-y-8 px-5 py-10 md:py-14">
      <div className="col-span-12 md:col-span-4 md:pt-10">
        <p className="font-mono text-xs text-muted">example · fictional developer</p>
        <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.02em]">{DEMO_PROFILE.name}&apos;s 2026</h1>
        <p className="mt-4 max-w-sm text-muted">
          This is what you get back: your products, the features that made them, and the year they add up to. Tap the right side to
          move on, hold to pause.
        </p>
        <Link
          href="/auth/login"
          className="mt-8 inline-flex rounded-[6px] bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-strong"
        >
          Make yours
        </Link>
      </div>
      <div className="col-span-12 md:col-span-5 md:col-start-7">
        <ReelPlayer
          slides={DEMO_SLIDES}
          year={2026}
          title={`${DEMO_PROFILE.name}'s 2026 (example)`}
          className="mx-auto w-full max-w-[min(400px,calc((100dvh-12rem)*0.5625))]"
          outroFooter={
            <Link href="/auth/login" className="inline-flex rounded-[6px] bg-reel-accent px-[4cqw] py-[2.4cqw] text-[3.8cqw] font-semibold text-reel">
              Make yours
            </Link>
          }
        />
      </div>
    </div>
  );
}
