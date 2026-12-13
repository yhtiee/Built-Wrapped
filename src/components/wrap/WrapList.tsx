// The whole wrap as plain, readable text (under the reel; good for skimming, search and screen readers).
import type { WrapResult } from "@/lib/wrap";

export function WrapList({ result: r }: { result: WrapResult }) {
  const features = new Map(r.features.map((f) => [f.id, f]));
  const own = r.products.filter((p) => p.owned);
  const contributions = r.products.filter((p) => !p.owned);

  return (
    <div className="space-y-14">
      <div>
        <h2 className="text-2xl font-semibold tracking-[-0.02em]">{r.narrative.headline}</h2>
        <p className="mt-3 max-w-2xl text-muted">
          <span className="font-medium text-ink">{r.narrative.archetype.label}.</span> {r.narrative.archetype.reason}
        </p>
        <dl className="mt-6 grid max-w-xl grid-cols-3 border-y border-line font-mono text-sm">
          {[
            [r.stats.productsShipped, "products"],
            [r.stats.featuresShipped, "features"],
            [r.stats.relevantFixes, "fixes"],
          ].map(([n, l]) => (
            <div key={l as string} className="py-3">
              <dd className="text-xl text-ink tnum">{n}</dd>
              <dt className="text-xs text-muted">{l}</dt>
            </div>
          ))}
        </dl>
      </div>

      <ol className="space-y-10">
        {own.map((p, i) => (
          <li key={p.id} className="grid grid-cols-12 gap-x-6 border-t border-line pt-6">
            <span className="col-span-12 font-mono text-sm text-muted md:col-span-1">{String(i + 1).padStart(2, "0")}</span>
            <div className="col-span-12 md:col-span-11">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h3 className="text-xl font-semibold tracking-[-0.01em]">{p.name}</h3>
                <span className="font-mono text-xs text-muted">{p.repos.join(", ")}</span>
              </div>
              <p className="mt-1 text-muted">{p.tagline}</p>
              <ul className="mt-4 space-y-3">
                {p.featureIds.map((id) => {
                  const f = features.get(id);
                  if (!f) return null;
                  return (
                    <li key={id} className="grid grid-cols-[1.25rem_1fr]">
                      <span className="font-mono text-accent">{f.kind === "fix" ? "~" : "+"}</span>
                      <span>
                        <span className="font-medium">{f.name}</span>
                        <span className="block text-sm text-muted">{f.oneLiner}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </li>
        ))}
      </ol>

      {contributions.length > 0 && (
        <section className="border-t border-line pt-6">
          <h3 className="font-mono text-xs uppercase tracking-[0.08em] text-muted">Contributions to other projects</h3>
          <ul className="mt-4 space-y-2">
            {contributions.map((p) => (
              <li key={p.id}>
                <span className="font-medium">{p.name}</span> <span className="font-mono text-xs text-muted">{p.repos.join(", ")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
