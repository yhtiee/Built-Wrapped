import { Hero } from "@/components/landing/Hero";
import { DemoReel, FinalCall, HowItWorks, ThingsToNote } from "@/components/landing/Sections";

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  return (
    <>
      {error && (
        <p role="alert" className="mx-auto mt-6 max-w-6xl px-5">
          <span className="block rounded-[6px] border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</span>
        </p>
      )}
      <Hero />
      <DemoReel />
      <HowItWorks />
      <ThingsToNote />
      <FinalCall />
    </>
  );
}
