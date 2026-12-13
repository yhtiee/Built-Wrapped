import Link from "next/link";
import { ConnectButton } from "@/components/ConnectButton";
import {
  CheckArt,
  ConnectArt,
  DeleteArt,
  NextBlockArt,
  PrivateArt,
  PublicOnlyArt,
  ReadArt,
  ReadOnlyArt,
  ReelArt,
} from "@/components/illustrations";
import { ReelCarousel } from "@/components/reel/ReelCarousel";
import { DEMO_PROFILE, DEMO_SLIDES } from "@/lib/demo-wrap";

function SectionHead({ n, eyebrow, title }: { n: string; eyebrow: string; title: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="font-mono text-xs text-muted">
        {n} · {eyebrow}
      </p>
      <h2 className="mx-auto mt-4 max-w-[20ch] text-balance text-[clamp(2rem,4.4vw,3.25rem)] font-semibold leading-[1] tracking-[-0.035em]">
        {title}
      </h2>
    </div>
  );
}

export function DemoReel() {
  return (
    <section className="overflow-hidden bg-reel text-reel-ink">
      <div className="mx-auto max-w-6xl px-5 py-20 text-center md:py-28">
        <p className="font-mono text-xs text-reel-muted">example · fictional developer</p>
        <h2 className="mx-auto mt-4 max-w-[18ch] text-balance text-[clamp(2rem,4.4vw,3.25rem)] font-semibold leading-[1] tracking-[-0.035em]">
          A year, played back in a minute.
        </h2>
        <p className="mx-auto mt-6 max-w-[52ch] text-balance leading-relaxed text-reel-muted">
          Each product you shipped gets its own slide, with the features that made it. Then the year in numbers, the stack you built
          it on, and the fix that saved someone&apos;s day.
        </p>
        <Link href="/demo" className="mt-8 inline-flex items-center gap-2 font-mono text-sm text-reel-accent hover:underline">
          Watch {DEMO_PROFILE.name}&apos;s full reel <span aria-hidden>→</span>
        </Link>
        <div className="mt-14 md:mt-16">
          <ReelCarousel slides={DEMO_SLIDES} year={2026} label={`${DEMO_PROFILE.name}'s 2026, slide by slide (example)`} />
        </div>
      </div>
    </section>
  );
}

const STEPS = [
  { Art: ConnectArt, title: "Connect GitHub", body: "Sign in with GitHub. Built asks for read-only access to your public profile, nothing else." },
  {
    Art: ReadArt,
    title: "Built reads the work",
    body: "Every pull request and commit from the year, down to the diff. Small fixes, renames and chores are set aside.",
  },
  {
    Art: ReelArt,
    title: "You get your year back",
    body: "The products you shipped and the features that made them, as a reel you can watch, check and share.",
  },
];

export function HowItWorks() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-20 md:py-28">
      <SectionHead n="01" eyebrow="How it works" title="Three steps, a few minutes." />
      <ol className="mt-14 grid gap-y-12 text-center md:mt-16 md:grid-cols-3">
        {STEPS.map(({ Art, title, body }, i) => (
          <li key={title} className={"md:px-8 " + (i > 0 ? "md:border-l md:border-line" : "")}>
            <Art className="mx-auto h-28 w-auto" />
            <p className="mt-6 font-mono text-xs text-muted">{String(i + 1).padStart(2, "0")}</p>
            <h3 className="mt-1 text-lg font-semibold tracking-[-0.01em]">{title}</h3>
            <p className="mx-auto mt-2 max-w-[32ch] text-balance leading-relaxed text-muted">{body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

const NOTES = [
  { Art: PublicOnlyArt, title: "Public repositories only", body: "Private code is never read, even if you have access to it." },
  { Art: ReadOnlyArt, title: "Read-only", body: "Built can look at your public work. It can't push, comment, star or change anything." },
  {
    Art: CheckArt,
    title: "AI writes the summaries",
    body: "A language model reads your changes and names what you built. It is usually right; watch it through before you share.",
  },
  { Art: PrivateArt, title: "Private until you publish", body: "Only you can see your wrap. Publishing gives it a link; unpublish any time." },
  { Art: DeleteArt, title: "Delete it whenever", body: "Remove your wrap and everything Built stored about you from the account menu." },
];

export function ThingsToNote() {
  return (
    <section className="border-t border-line bg-subtle/60">
      <div className="mx-auto max-w-6xl px-5 py-20 md:py-28">
        <SectionHead n="02" eyebrow="Things to note" title="What Built reads, and what it never touches." />
        {/* Five notes: three, then two, each centred under the heading. */}
        <ul className="mt-14 flex flex-wrap justify-center gap-y-12 text-center md:mt-16">
          {NOTES.map(({ Art, title, body }) => (
            <li key={title} className="w-full px-6 sm:w-1/2 lg:w-1/3">
              <Art className="mx-auto h-24 w-auto" />
              <h3 className="mt-5 font-semibold">{title}</h3>
              <p className="mx-auto mt-1.5 max-w-[34ch] text-balance text-[15px] leading-relaxed text-muted">{body}</p>
            </li>
          ))}
        </ul>
        <p className="mx-auto mt-16 max-w-md border-t border-line pt-6 text-center text-sm text-muted">
          Built is an independent project. It is not affiliated with or endorsed by GitHub.
        </p>
      </div>
    </section>
  );
}

export function FinalCall({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="mx-auto max-w-6xl px-5 py-24 text-center md:py-32">
      <NextBlockArt className="mx-auto h-32 w-auto" />
      <h2 className="mx-auto mt-10 max-w-[16ch] text-balance text-[clamp(2.25rem,5vw,3.75rem)] font-semibold leading-[1] tracking-[-0.04em]">
        Your year is already in your commits. Let&apos;s read it.
      </h2>
      <div className="mt-10">
        {signedIn ? (
          <Link
            href="/generate"
            className="inline-flex h-10 items-center rounded-[6px] bg-accent px-5 text-sm font-semibold text-white hover:bg-accent-strong"
          >
            Go to your wrap
          </Link>
        ) : (
          <ConnectButton className="h-10 px-5" />
        )}
      </div>
      <p className="mt-4 text-xs text-muted">Read-only. Public repositories only.</p>
    </section>
  );
}
