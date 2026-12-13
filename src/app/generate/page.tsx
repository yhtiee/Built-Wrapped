import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Generator } from "@/components/Generator";
import { createClient } from "@/lib/supabase/server";
import { getMyWrap, startWrap } from "./actions";

export const metadata: Metadata = { title: "Building your wrap", robots: { index: false } };

export default async function GeneratePage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/");

  const current = new Date().getUTCFullYear();
  const requested = Number((await searchParams).year);
  const year = Number.isInteger(requested) && requested >= 2008 && requested <= current ? requested : current;

  // Load (and if needed start) the wrap here, so it doesn't depend on the browser's JavaScript.
  let initial = await getMyWrap(year);
  if (!initial.wrap && !initial.error) initial = await startWrap(year);

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-12 gap-x-6 px-5 py-14 md:py-20">
      <div className="col-span-12 md:col-span-4">
        <p className="font-mono text-xs text-muted">{year}</p>
        <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.02em]">Building your wrap</h1>
        <p className="mt-4 max-w-sm leading-relaxed text-muted">
          Built is reading a year of your work. It usually takes a few minutes. You can leave this page; it keeps going.
        </p>
      </div>
      <div className="col-span-12 mt-10 md:col-span-7 md:col-start-6 md:mt-0">
        <Generator year={year} initial={initial.wrap} initialError={initial.error} />
      </div>
    </div>
  );
}
