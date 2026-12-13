// Build the reel's slide script from ranked products/features + narrative.
// Deterministic: the LLM only writes copy. Products are the heroes; features appear inside them.

import type { RankedFeature, RankedProduct, Slide, UserProfile, YearStats } from "./types.ts";
import { monthKey } from "./util.ts";

export interface Narrative {
  headline: string;
  archetype: { label: string; reason: string };
  outroLine: string;
}

export interface SlideInput {
  profile: UserProfile;
  year: number;
  stats: YearStats;
  products: RankedProduct[]; // ranked, best first
  features: RankedFeature[]; // ranked, best first
  techCounts: { name: string; count: number }[];
  narrative: Narrative;
  /** Number of hero product slides. */
  heroCount: number;
}

/**
 * Fixes about removing leaked secrets or malicious code are real work, but not something to
 * celebrate on a shareable slide (it advertises the leak). They stay in the product, just not as a hero.
 */
const SENSITIVE_FIX =
  /\b(secrets?|api[ -]?keys?|credentials?|private keys?|malicious|malware|obfuscated|backdoors?|hard-?coded (keys?|tokens?|secrets?)|remote[- ]code execution)\b/i;

export function isSensitiveFix(f: { name: string; oneLiner: string; description: string }): boolean {
  return SENSITIVE_FIX.test(`${f.name} ${f.oneLiner} ${f.description}`);
}

export function buildSlides(input: SlideInput): Slide[] {
  const { profile, year, stats, products, features, narrative } = input;
  const featureById = new Map(features.map((f) => [f.id, f]));
  const own = products.filter((p) => p.owned);
  const external = products.filter((p) => !p.owned);
  const heroes = own.slice(0, input.heroCount);
  const rest = own.slice(input.heroCount);
  const slides: Slide[] = [];

  slides.push({ type: "intro", name: profile.name ?? profile.login, avatarUrl: profile.avatarUrl, year, headline: narrative.headline });
  slides.push({ type: "at_a_glance", stats });
  slides.push({ type: "archetype", label: narrative.archetype.label, reason: narrative.archetype.reason });

  heroes.forEach((product, i) => {
    const highlights = product.highlightFeatureIds
      .map((id) => featureById.get(id))
      .filter((f): f is RankedFeature => !!f);
    slides.push({ type: "product", rank: i + 1, product, highlights });
  });

  const dated = own.filter((p) => p.startDate && p.endDate);
  if (dated.length >= 2) {
    slides.push({
      type: "timeline",
      products: [...dated]
        .sort((a, b) => a.startDate.localeCompare(b.startDate))
        .map((p) => ({ name: p.name, start: monthKey(p.startDate), end: monthKey(p.endDate) })),
    });
  }

  if (input.techCounts.length) slides.push({ type: "tech", tech: input.techCounts.slice(0, 8) });

  if (external.length) {
    slides.push({
      type: "open_source",
      contributions: external.map((p) => ({
        repo: p.repos[0]!,
        features: p.featureIds.map((id) => featureById.get(id)?.name).filter((n): n is string => !!n),
      })),
    });
  }

  const fix = features.find((f) => f.kind === "fix" && !isSensitiveFix(f));
  if (fix) slides.push({ type: "fix_that_mattered", feature: fix });

  if (rest.length) {
    slides.push({ type: "also_shipped", products: rest.map((p) => ({ name: p.name, tagline: p.tagline, repos: p.repos })) });
  }

  slides.push({ type: "outro", line: narrative.outroLine, productCount: stats.productsShipped, featureCount: stats.featuresShipped });
  return slides;
}
