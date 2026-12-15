import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Generator } from "@/components/Generator";
import { GITHUB_LOGIN } from "@/lib/wrap";
import { getWrapStatus, startWrap } from "./actions";

export const metadata: Metadata = { title: "Building a wrap", robots: { index: false } };

export default async function GeneratePage({ searchParams }: { searchParams: Promise<{ login?: string; year?: string }> }) {
  const params = await searchParams;
  const login = (params.login ?? "").trim().replace(/^@/, "");
  if (!GITHUB_LOGIN.test(login)) {
    redirect(`/?error=${encodeURIComponent(login ? "That isn't a valid GitHub username." : "Type a GitHub username first.")}`);
  }

  const current = new Date().getUTCFullYear();
  const requested = Number(params.year);
  const year = Number.isInteger(requested) && requested >= 2008 && requested <= current ? requested : current;

  // Load (and if needed start) the wrap here, so it doesn't depend on the browser's JavaScript.
  let initial = await getWrapStatus(login, year);
  if (!initial.wrap && !initial.error) initial = await startWrap(login, year);
  // Already built: go straight to it.
  if (initial.wrap?.status === "ready") redirect(`/wrap/${initial.wrap.login}/${year}`);

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-12 gap-x-6 px-5 py-14 md:py-20">
      <div className="col-span-12 md:col-span-4">
        <p className="font-mono text-xs text-muted">
          @{initial.wrap?.login ?? login} · {year}
        </p>
        <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.02em]">Building the wrap</h1>
        <p className="mt-4 max-w-sm leading-relaxed text-muted">
          Built is reading a year of public work. It usually takes a few minutes. You can leave this page; it keeps going, and
          the finished wrap lives at its own link.
        </p>
      </div>
      <div className="col-span-12 mt-10 md:col-span-7 md:col-start-6 md:mt-0">
        <Generator login={login} year={year} initial={initial.wrap} initialError={initial.error} />
      </div>
    </div>
  );
}
