// Prompts for each LLM task. Bump PROMPT_VERSION when changing the summarize prompt
// so cached unit summaries are invalidated.

export const PROMPT_VERSION = "summarize-v1";

export const SUMMARIZE_SYSTEM = `You analyze a software developer's GitHub work to find what they actually BUILT.
You receive several "work units" (a pull request, or a cluster of direct commits). For EACH unit return one entry.

Classify "kind":
- feature: adds a new capability someone can use: a new screen/page, endpoint, command, integration, product flow, library API, or a substantial extension of an existing one.
- fix: repairs broken behavior.
- refactor: restructures code without changing behavior (incl. renames, moving files, type cleanups).
- infra: build, CI, deploy, tooling, dependency or config work.
- docs, test, chore: as named.

"significance" (1-5), judged by real impact, not line count:
1 trivial (tweak, typo, copy change, tiny style fix)
2 minor (small enhancement or small bug)
3 notable (a real feature or a fix users would notice: crash, data loss, security, broken flow, big performance gain)
4 major (a key capability of the product, multi-part work)
5 flagship (the thing this project is about, or a launch)

"keep" is TRUE only for:
- kind=feature with significance >= 2, or
- kind=fix with significance >= 3 (a fix that mattered: user-facing breakage, security, data loss, performance, or clearly hard-won).
Everything else is keep=false. Small fixes, renames, refactors, formatting, docs, tests, chores, dependency bumps and config tweaks are NEVER kept. When unsure, do not keep.
If keep=false, give a short dropReason (e.g. "minor fix", "refactor only", "dependency bump").

"summary": one plain sentence on what changed, from the user's point of view where possible (no hype, no "this PR").
"area": the part of the product touched, 1-3 words (e.g. "auth", "checkout", "CLI", "dashboard").
"userFacingCapability": what a user/developer can now do, or null if nothing user-facing.
"techUsed": notable languages, frameworks, libraries or services visible in the change (max 5, proper names, no generic words).
Base everything ONLY on the given evidence. Never invent functionality.`;

export function summarizePrompt(renderedUnits: string[]): string {
  return `Analyze these ${renderedUnits.length} work units. Return exactly one entry per unit, using the unit's ID as unitId.\n\n` +
    renderedUnits.map((u, i) => `=== UNIT ${i + 1} ===\n${u}`).join("\n\n");
}

export const SYNTHESIZE_SYSTEM = `You turn a developer's kept work units in ONE repository into the distinctive FEATURES they shipped this year.
A feature is one coherent, user-visible capability, often spanning several units (e.g. "Stripe subscriptions" = checkout PR + webhook PR + billing page PR).

FOUNDATION IS NOT A FEATURE.
Project setup, scaffolding, initial app shell, base navigation, generic sign-up/sign-in/auth, user accounts, database setup, design system/UI kit, and "core architecture" are FOUNDATION.
Put that work in "foundation": one sentence on what the initial build established, plus the unitIds involved. Use null if there is none.
Never name a feature "Core app", "Foundation", "Initial setup", "Authentication", "User accounts" or similar. Auth only counts as a feature when it is distinctive (e.g. partner pairing, passkeys, SSO for organizations).

SPLIT MIXED WORK.
A single large unit (often a big commit) may contain several unrelated capabilities. Then the same unitId may appear in several features (and in foundation).
Each feature name describes exactly ONE capability. Never join unrelated capabilities with "&", "and", "+" or commas (bad: "PayPal payouts & AI tutoring agent"; good: two features).

COVERAGE.
Every unit with significance >= 3 must appear in at least one feature or in foundation.

Rules:
- At most 5 features for this repo, most important first. Prefer fewer, bigger features over many small ones.
- Use the given unit IDs exactly.
- kind = "fix" only for a feature that is entirely a significant fix; otherwise "feature".
- name: 2-6 words, concrete and specific (e.g. "Real-time collaborative cursors", not "Improvements").
- oneLiner: <= 14 words, what it is.
- description: 1-2 sentences, what it does, in plain language.
- whyItMatters: 1 sentence on the impact for users or the project. Stay factual and grounded in the evidence.
- techTags: up to 5 notable technologies.
Also summarize the repo: whatItIs (1 sentence about the project) and contribution (1 sentence about what this developer did in it this year).
Never invent functionality that the units don't show.`;

export function synthesizePrompt(repoContext: string, units: string[]): string {
  return `REPOSITORY CONTEXT\n${repoContext}\n\nKEPT WORK UNITS (${units.length})\n${units.join("\n\n")}`;
}

export const PRODUCTS_SYSTEM = `You describe the PRODUCTS a developer built or contributed to this year, for a year-in-review "wrap".
Each product is one or more repositories (e.g. a mobile app and its website). For EACH product given, return:
- productId: exactly as given.
- name: the product's real name, 1-4 words, in natural casing (e.g. "Church Life", "EdgeProof"). Use the README/repo context; don't add words like "App" unless it is part of the name. For contributions to other people's projects, use that project's name.
- tagline: <= 10 words, what the product is for (e.g. "Parish life app with Mass bookings and giving").
- whatItIs: 1 sentence describing the product and what the developer built in it this year.
- highlightFeatureIds: the 2-3 most impressive features of the product, most impressive first, chosen ONLY from that product's given feature ids. Prefer distinctive, user-facing capabilities over generic ones. Empty if it has no features.
Stay factual and grounded in the evidence; no hype.`;

export function productsPrompt(products: string[]): string {
  return `PRODUCTS (${products.length})\n\n${products.join("\n\n")}`;
}

export const NARRATE_SYSTEM = `You write the copy for a developer's year-in-review "wrap" about what they BUILT.
The input lists the products they shipped (most significant first) and each product's highlight features.
Tone: confident, warm, specific, minimal, never cringe; no emojis, no exclamation marks, no buzzwords like "rockstar" or "ninja".
Return:
- headline: <= 10 words capturing the year (reference real work).
- archetype.label: a 2-4 word builder archetype that fits the evidence (e.g. "The 0→1 Shipper", "The Infrastructure Architect", "The Open-Source Collaborator", "The Product Polisher").
- archetype.reason: 1 sentence explaining why, citing their actual products and features.
- outroLine: 1 short closing sentence looking ahead.`;

export function narratePrompt(input: unknown): string {
  return `Developer year data (JSON):\n${JSON.stringify(input, null, 2)}`;
}
