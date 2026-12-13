import { Hero } from "@/components/landing/Hero";
import { DemoReel, FinalCall, HowItWorks, ThingsToNote } from "@/components/landing/Sections";
import { createClient } from "@/lib/supabase/server";

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string }> }) {
  const { error, deleted } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;

  return (
    <>
      {error && (
        <p role="alert" className="mx-auto mt-6 max-w-6xl px-5">
          <span className="block rounded-[6px] border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</span>
        </p>
      )}
      {deleted && (
        <p role="status" className="mx-auto mt-6 max-w-6xl px-5">
          <span className="block rounded-[6px] border border-line bg-subtle px-3 py-2 text-sm">
            Your wrap and everything Built stored about you has been deleted.
          </span>
        </p>
      )}
      <Hero signedIn={signedIn} />
      <DemoReel />
      <HowItWorks />
      <ThingsToNote />
      <FinalCall signedIn={signedIn} />
    </>
  );
}
