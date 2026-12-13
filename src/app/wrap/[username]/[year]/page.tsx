import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReelPlayer } from "@/components/reel/ReelPlayer";
import { OwnerBar, OwnerOutro } from "@/components/wrap/OwnerActions";
import { WrapList } from "@/components/wrap/WrapList";
import { createClient } from "@/lib/supabase/server";
import type { PublicWrap } from "@/lib/wrap";

type Props = { params: Promise<{ username: string; year: string }> };

async function getWrap({ params }: Props): Promise<PublicWrap | null> {
  const { username, year } = await params;
  const y = Number(year);
  if (!Number.isInteger(y)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("gw_get_wrap", { p_login: username, p_year: y });
  return (data as PublicWrap | null) ?? null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const wrap = await getWrap(props);
  if (!wrap) return { title: "Wrap not found", robots: { index: false } };
  const name = wrap.result.profile.name ?? wrap.login;
  return {
    title: `${name}'s ${wrap.year}`,
    description: wrap.result.narrative.headline,
    robots: wrap.published ? undefined : { index: false },
  };
}

export default async function WrapPage(props: Props) {
  const wrap = await getWrap(props);
  if (!wrap) notFound();
  const r = wrap.result;
  const name = r.profile.name ?? r.profile.login;
  const h = await headers();
  const url = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/wrap/${wrap.login}/${wrap.year}`;

  const outro = wrap.isOwner ? (
    <OwnerOutro year={wrap.year} initialPublished={wrap.published} url={url} />
  ) : (
    <Link href="/" className="inline-flex rounded-[1.6cqw] bg-reel-accent px-[4cqw] py-[2.4cqw] text-[3.8cqw] font-semibold text-reel">
      Make yours
    </Link>
  );

  return (
    <div className="mx-auto max-w-6xl px-5 py-10 md:py-14">
      <div className="grid grid-cols-12 gap-x-6 gap-y-8">
        <div className="col-span-12 md:col-span-4 md:pt-10">
          <p className="font-mono text-xs text-muted">
            @{wrap.login} · {wrap.year}
          </p>
          <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.02em]">
            {name}&apos;s {wrap.year}
          </h1>
          <p className="mt-4 max-w-sm text-muted">{r.narrative.headline}</p>
          {wrap.isOwner && (
            <div className="mt-8 space-y-3">
              <OwnerBar year={wrap.year} initialPublished={wrap.published} url={url} />
              <p className="max-w-sm text-xs text-muted">
                AI wrote these summaries from your pull requests and commits. Watch it through before you share it.
              </p>
            </div>
          )}
          {!wrap.isOwner && (
            <Link href="/" className="mt-8 inline-flex rounded-[6px] bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-strong">
              Make yours
            </Link>
          )}
        </div>
        <div className="col-span-12 md:col-span-5 md:col-start-7">
          <ReelPlayer
            slides={r.slides}
            year={wrap.year}
            title={`${name}'s ${wrap.year}`}
            outroFooter={outro}
            className="mx-auto w-full max-w-[min(400px,calc((100dvh-12rem)*0.5625))]"
          />
        </div>
      </div>

      <section aria-labelledby="full-list" className="mt-24 border-t border-line pt-10">
        <h2 id="full-list" className="mb-8 font-mono text-xs uppercase tracking-[0.08em] text-muted">
          Full list
        </h2>
        <WrapList result={r} />
      </section>
    </div>
  );
}
