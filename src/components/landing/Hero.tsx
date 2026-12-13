import Link from "next/link";
import { ConnectButton } from "@/components/ConnectButton";
import { HeroScene } from "@/components/landing/HeroScene";
import { UsernamePreview } from "@/components/UsernamePreview";

export function Hero({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="overflow-hidden px-5 pb-24 pt-20 text-center md:pb-32 md:pt-28">
      <h1 className="mx-auto max-w-[14ch] text-balance text-[clamp(2.75rem,7.4vw,6rem)] font-semibold leading-[0.95] tracking-[-0.045em]">
        Your year in what you shipped.
      </h1>
      <p className="mx-auto mt-6 max-w-[54ch] text-balance text-base leading-relaxed md:text-[17px] text-muted">
        Commit counts say you were busy. Built reads the pull requests and commits themselves and tells you what came out of them:
        the products, and the features that made them.
      </p>

      <div className="mt-16 md:mt-20">
        <HeroScene />
      </div>

      <div className="mx-auto mt-16 max-w-md md:mt-20">
        {signedIn ? (
          <>
            <Link
              href="/generate"
              className="inline-flex h-10 items-center rounded-[6px] bg-accent px-5 text-sm font-semibold text-white hover:bg-accent-strong"
            >
              Go to your wrap
            </Link>
            <p className="mt-3 text-xs text-muted">You&apos;re connected.</p>
          </>
        ) : (
          <>
            <UsernamePreview inline action={<ConnectButton className="h-10 shrink-0 px-5" />} />
            <p className="text-xs leading-relaxed text-muted">
              Read-only. Public repositories only. Takes a few minutes, and your wrap stays private until you publish it.{" "}
              <Link href="/demo" className="text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
                See an example
              </Link>
            </p>
          </>
        )}
      </div>
    </section>
  );
}
