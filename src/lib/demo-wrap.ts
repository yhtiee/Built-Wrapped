// A fictional example developer, used by /demo and the landing page. Always labelled "Example" in the UI.
// Shaped exactly like real pipeline output so the same reel components render it.
import type {
  Platform,
  RankedFeature,
  RankedProduct,
  Slide,
  UserProfile,
  YearStats,
} from "../../supabase/functions/_shared/types.ts";

const YEAR = 2026;

function feature(id: string, repo: string, name: string, oneLiner: string, kind: "feature" | "fix" = "feature"): RankedFeature {
  return {
    id,
    repo,
    name,
    oneLiner,
    description: oneLiner,
    whyItMatters: "",
    kind,
    unitIds: [],
    startDate: `${YEAR}-03-01`,
    endDate: `${YEAR}-04-01`,
    techTags: [],
    score: 0.8,
    scoreBreakdown: {},
    links: [],
    stats: { units: 3, effectiveLines: 1200, files: 18, activeDays: 6, maxSignificance: 4 },
  };
}

function product(
  id: string,
  name: string,
  tagline: string,
  repos: string[],
  platforms: Platform[],
  features: RankedFeature[],
  start: string,
  end: string,
  owned = true,
): RankedProduct {
  return {
    id,
    name,
    repos,
    owned,
    platforms,
    tagline,
    whatItIs: tagline,
    foundation: [],
    featureIds: features.map((f) => f.id),
    highlightFeatureIds: features.slice(0, 3).map((f) => f.id),
    startDate: start,
    endDate: end,
    score: 0.8,
    scoreBreakdown: {},
    stats: { features: features.length, effectiveLines: 9000, activeDays: 40, units: 20 },
  };
}

const tallyF = [
  feature("tally-1", "ada-park/tally", "Receipt scanning on the phone", "Snap a receipt and the amount, date and merchant fill themselves in."),
  feature("tally-2", "ada-park/tally", "Recurring invoices", "Monthly clients get invoiced on schedule, paid through Stripe."),
  feature("tally-3", "ada-park/tally-web", "Accountant view", "A read-only link your accountant can open at tax time."),
];
const trailF = [
  feature("trail-1", "ada-park/trailhead", "Offline trail maps", "Download a region once and navigate with no signal."),
  feature("trail-2", "ada-park/trailhead", "Elevation profiles", "See the climb before you commit to the route."),
];
const roomF = [
  feature("room-1", "ada-park/roomcall", "Shared room booking", "Book a meeting room from Slack and see clashes as you type."),
  feature("room-2", "ada-park/roomcall", "Calendar sync", "Two-way sync with Google and Outlook calendars."),
];
const stashF = [feature("stash-1", "ada-park/stash", "Clipboard history search", "Find anything you copied this week with fuzzy search.")];
const ossF = [feature("oss-1", "formkit-labs/formkit", "Async validation rules", "Validators can call an API without blocking the form.")];
const fix = feature("fix-1", "ada-park/tally", "Fixed double charges on retries", "Payments retried after a timeout no longer charge twice.", "fix");

export const DEMO_PRODUCTS: RankedProduct[] = [
  product("p:tally", "Tally", "Invoices and expenses for one-person businesses", ["ada-park/tally", "ada-park/tally-web"], ["mobile", "web"], [...tallyF, fix], `${YEAR}-01-12`, `${YEAR}-09-30`),
  product("p:trailhead", "Trailhead", "Hiking maps that work without signal", ["ada-park/trailhead"], ["mobile"], trailF, `${YEAR}-04-02`, `${YEAR}-07-18`),
  product("p:roomcall", "Roomcall", "Meeting rooms booked from Slack", ["ada-park/roomcall"], ["web", "backend"], roomF, `${YEAR}-06-20`, `${YEAR}-11-05`),
  product("p:stash", "Stash", "A searchable clipboard for macOS", ["ada-park/stash"], ["other"], stashF, `${YEAR}-10-01`, `${YEAR}-11-28`),
  product("x:formkit-labs/formkit", "FormKit", "Form library for React", ["formkit-labs/formkit"], ["web"], ossF, `${YEAR}-05-01`, `${YEAR}-05-20`, false),
];

export const DEMO_FEATURES: RankedFeature[] = [...tallyF, ...trailF, ...roomF, ...stashF, ...ossF, fix];

export const DEMO_PROFILE: UserProfile = {
  login: "ada-park",
  name: "Ada Park",
  avatarUrl:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2a313c"/><text x="32" y="41" font-family="system-ui,sans-serif" font-size="24" font-weight="600" fill="#e6edf3" text-anchor="middle">AP</text></svg>`,
    ),
};

export const DEMO_STATS: YearStats = {
  totalCommitContributions: 1284,
  totalPullRequestContributions: 96,
  prsMerged: 88,
  reposTouched: 9,
  unitsAnalyzed: 214,
  unitsKept: 61,
  productsShipped: 4,
  featuresShipped: 9,
  relevantFixes: 1,
  effectiveLinesInFeatures: 48210,
  languages: [
    { name: "TypeScript", share: 0.58 },
    { name: "Swift", share: 0.22 },
    { name: "Go", share: 0.12 },
    { name: "SQL", share: 0.08 },
  ],
};

const byId = new Map(DEMO_FEATURES.map((f) => [f.id, f]));
const own = DEMO_PRODUCTS.filter((p) => p.owned);

export const DEMO_SLIDES: Slide[] = [
  { type: "intro", name: DEMO_PROFILE.name!, avatarUrl: DEMO_PROFILE.avatarUrl, year: YEAR, headline: "Four products, one of them in every pocket." },
  { type: "at_a_glance", stats: DEMO_STATS },
  { type: "archetype", label: "The Finisher", reason: "Every product you started this year made it to a release." },
  ...own.slice(0, 3).map(
    (p, i): Slide => ({
      type: "product",
      rank: i + 1,
      product: p,
      highlights: p.highlightFeatureIds.map((id) => byId.get(id)!).filter(Boolean),
    }),
  ),
  {
    type: "timeline",
    products: own.map((p) => ({ name: p.name, start: p.startDate.slice(0, 7), end: p.endDate.slice(0, 7) })),
  },
  {
    type: "tech",
    tech: [
      { name: "TypeScript", count: 34 },
      { name: "SwiftUI", count: 19 },
      { name: "Stripe", count: 11 },
      { name: "Postgres", count: 9 },
      { name: "Go", count: 7 },
      { name: "Mapbox", count: 5 },
    ],
  },
  { type: "open_source", contributions: [{ repo: "formkit-labs/formkit", features: ["Async validation rules"] }] },
  { type: "fix_that_mattered", feature: fix },
  { type: "also_shipped", products: own.slice(3).map((p) => ({ name: p.name, tagline: p.tagline, repos: p.repos })) },
  { type: "outro", line: "Next year, ship the thing you keep putting off.", productCount: 4, featureCount: 9 },
];
