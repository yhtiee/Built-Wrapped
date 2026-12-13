// Phase 0 CLI: run the full analysis pipeline for one GitHub user and year.
//
//   npm run analyze -- <username> [year] [--llm gemini,groq] [--refresh] [--max-prs N] [--max-repos N] [--min-lines N]
//
// Reads GITHUB_TOKEN plus GEMINI_API_KEY and/or GROQ_API_KEY from .env.local (see .env.example).
// --llm sets provider order (first = preferred, rest = fallbacks); default comes from LLM_PROVIDERS.
// Writes to out/<username>-<year>/: report.md (read this first), features.json,
// dropped.json, summaries.json, slides.json, wrap.json.

import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { GitHubClient } from "../supabase/functions/_shared/github/client.ts";
import { createLLM, parseChain } from "../supabase/functions/_shared/llm/factory.ts";
import { LLMAuthError, LLMQuotaError } from "../supabase/functions/_shared/llm/provider.ts";
import type { WrapResult } from "../supabase/functions/_shared/pipeline.ts";
import { runPipeline } from "../supabase/functions/_shared/steps.ts";
import { DEFAULT_PREFILTER } from "../supabase/functions/_shared/analysis/prefilter.ts";
import { FileCache } from "./file-cache.ts";

function parseArgs(argv: string[]) {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else flags[key] = true;
    } else positional.push(a);
  }
  return { positional, flags };
}

async function main() {
  for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);

  const { positional, flags } = parseArgs(process.argv.slice(2));
  const login = positional[0];
  const year = Number(positional[1] ?? new Date().getFullYear());
  if (!login) {
    console.error("Usage: npm run analyze -- <github-username> [year] [--llm gemini,groq] [--refresh] [--max-prs N] [--max-repos N] [--min-lines N]");
    process.exit(1);
  }
  const { GITHUB_TOKEN } = process.env;
  if (!GITHUB_TOKEN) {
    console.error("Missing GITHUB_TOKEN. Copy .env.example to .env.local and fill it in.");
    process.exit(1);
  }

  const t0 = Date.now();
  const stamp = () => ((Date.now() - t0) / 1000).toFixed(0).padStart(4) + "s";
  const cache = new FileCache(".cache");
  const gh = new GitHubClient({ token: GITHUB_TOKEN, cache, refresh: !!flags.refresh });
  const llm = createLLM(
    process.env,
    typeof flags.llm === "string" ? flags.llm : undefined,
    (msg) => console.log(`${stamp()}  ${"llm".padEnd(10)} ${msg}`),
  );
  console.log(`LLM: ${llm.name}`);
  const chain = parseChain(process.env, typeof flags.llm === "string" ? flags.llm : undefined);
  for (const p of ["gemini", "groq"] as const) {
    const hasKey = !!process.env[`${p.toUpperCase()}_API_KEY`];
    const models = chain.filter((c) => c.provider === p).length;
    if (hasKey && models === 1) {
      console.log(
        `Tip: only one ${p} model in the chain. Free-tier quotas are per model, so listing more in ${p.toUpperCase()}_MODELS gives more headroom and fewer waits.`,
      );
    }
  }

  const result = await runPipeline(login, year, {
    gh,
    llm,
    cache,
    options: {
      ...(flags["max-prs"] ? { maxPRs: Number(flags["max-prs"]) } : {}),
      ...(flags["max-repos"] ? { maxRepos: Number(flags["max-repos"]) } : {}),
      prefilter: { ...DEFAULT_PREFILTER, ...(flags["min-lines"] ? { minLines: Number(flags["min-lines"]) } : {}) },
    },
    onProgress: (p) => {
      const frac = p.total ? ` [${p.done}/${p.total}]` : "";
      console.log(`${stamp()}  ${p.stage.padEnd(10)} ${p.message}${frac}`);
    },
  });

  const outDir = join("out", `${login}-${year}`);
  await mkdir(outDir, { recursive: true });
  const write = (name: string, data: unknown) => writeFile(join(outDir, name), JSON.stringify(data, null, 2));
  await Promise.all([
    write("wrap.json", result),
    write("features.json", result.features),
    write("dropped.json", result.dropped),
    write("summaries.json", result.summaries),
    write("slides.json", result.slides),
    writeFile(join(outDir, "report.md"), renderReport(result)),
  ]);

  console.log(
    `\nDone in ${((Date.now() - t0) / 1000).toFixed(0)}s. GitHub requests: ${result.meta.githubRequests}. ` +
      `LLM requests: ${result.meta.llmRequests} (${formatUsage(result.meta.llmUsage)}).`,
  );
  console.log(`Read ${join(outDir, "report.md")} to grade the results.`);
}

function renderReport(r: WrapResult): string {
  const L: string[] = [];
  const s = r.stats;
  L.push(`# ${r.profile.name ?? r.profile.login}: ${r.year} wrap (analysis report)`);
  L.push("");
  L.push(`> **${r.narrative.headline}**`);
  L.push(`> Archetype: **${r.narrative.archetype.label}**. ${r.narrative.archetype.reason}`);
  L.push("");
  L.push(`LLM: \`${r.meta.model}\` · prompt \`${r.meta.promptVersion}\` · ${Math.round(r.meta.durationMs / 1000)}s · ${r.meta.githubRequests} GitHub requests · ${r.meta.llmRequests} LLM requests this run (${formatUsage(r.meta.llmUsage)})`);
  L.push("");
  const byModel = countBy([...r.summaries.map((x) => x.model), ...r.features.map((f) => f.model)].map((m) => m ?? "unknown (cached before model tracking)"));
  L.push(`Produced by: ${Object.entries(byModel).map(([m, n]) => `\`${m}\` ${n}`).join(" · ")} (summaries + features)`);
  L.push("");
  L.push("## Funnel");
  const pre = r.dropped.filter((d) => d.stage === "prefilter").length;
  const llmDrop = r.dropped.filter((d) => d.stage === "llm").length;
  L.push(`| Stage | Count |`);
  L.push(`|---|---|`);
  L.push(`| Work units found (PRs + commit clusters) | ${s.unitsAnalyzed} |`);
  L.push(`| Dropped by pre-filter | ${pre} |`);
  L.push(`| Dropped by LLM gate | ${llmDrop} |`);
  L.push(`| Kept (features + relevant fixes) | ${s.unitsKept} |`);
  L.push(`| Folded into product foundations | ${r.foundationUnitIds.length} |`);
  L.push(`| Products (own) | ${s.productsShipped} |`);
  L.push(`| Contributions to other projects | ${r.products.length - s.productsShipped} |`);
  L.push(`| Features | ${s.featuresShipped} |`);
  L.push(`| Relevant fixes | ${s.relevantFixes} |`);
  L.push(`| Significance ≥3 units placed by safety net | ${r.attachedUnits.length} |`);
  L.push(`| Kept units in no feature or foundation (sig < 3) | ${r.unassignedKeptUnits.length} |`);
  L.push("");
  L.push(`Repos touched: ${s.reposTouched} · PRs merged: ${s.prsMerged} · Commit contributions: ${s.totalCommitContributions}`);
  L.push(`Languages: ${s.languages.map((l) => `${l.name} ${Math.round(l.share * 100)}%`).join(", ") || "n/a"}`);
  L.push("");

  const featureById = new Map(r.features.map((f) => [f.id, f]));
  const heroIds = new Set(r.slides.flatMap((sl) => (sl.type === "product" ? [sl.product.id] : [])));

  L.push("## Ranked products");
  L.push("Grade: right products merged? right names? are the ★ highlights the most impressive work? Hero products (own slide) are marked 🎬.");
  L.push("");
  r.products.forEach((p, i) => {
    L.push(`### ${i + 1}. ${heroIds.has(p.id) ? "🎬 " : ""}${p.name}${p.owned ? "" : " _(contribution)_"}  · score ${p.score}`);
    L.push(`_${p.tagline}_`);
    L.push("");
    L.push(`${p.whatItIs}`);
    L.push("");
    L.push(`- Repos: ${p.repos.join(", ")} · platforms: ${p.platforms.join(", ")} · ${p.startDate.slice(0, 10)} → ${p.endDate.slice(0, 10)}`);
    L.push(`- ${p.stats.features} feature(s), ${p.stats.units} kept unit(s), ${p.stats.effectiveLines} lines, ${p.stats.activeDays} active days`);
    L.push(`- Score: ${Object.entries(p.scoreBreakdown).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
    if (p.foundation.length) L.push(`- Foundation: ${p.foundation.join(" ")}`);
    for (const id of p.featureIds) {
      const f = featureById.get(id);
      if (!f) continue;
      const star = p.highlightFeatureIds.includes(id) ? "★ " : "";
      L.push(`  - ${star}**${f.name}**${f.kind === "fix" ? " _(fix)_" : ""} (${f.score}): ${f.oneLiner}`);
    }
    L.push("");
  });

  L.push("## All features");
  L.push("| # | Feature | Repo | Score | Units | Lines | Grouped by |");
  L.push("|---|---|---|---|---|---|---|");
  r.features.forEach((f, i) => {
    L.push(
      `| ${i + 1} | ${f.name}${f.kind === "fix" ? " (fix)" : ""} | ${f.repo} | ${f.score} | ${f.stats.units} | ${f.stats.effectiveLines} | ${f.model ?? "?"} |`,
    );
  });
  L.push("");

  if (r.attachedUnits.length) {
    L.push("## Placed by the safety net (the model left these out)");
    for (const a of r.attachedUnits) {
      L.push(`- \`${a.unitId}\` → ${a.how === "new" ? "new feature" : "joined"} **${featureById.get(a.featureId)?.name ?? a.featureId}**`);
    }
    L.push("");
  }

  if (r.unassignedKeptUnits.length) {
    L.push("## Kept but in no feature or foundation (significance < 3)");
    for (const u of r.unassignedKeptUnits) L.push(`- \`${u.unitId}\` (sig ${u.significance}) ${u.title}: ${u.summary}`);
    L.push("");
  }

  L.push("## Dropped work (audit this for mistakes)");
  const byReason = new Map<string, typeof r.dropped>();
  for (const d of r.dropped) {
    const key = d.stage === "llm" ? `LLM: ${d.reason.split(":")[0]}` : `Pre-filter: ${d.reason.replace(/\(.*\)/, "").trim()}`;
    byReason.set(key, [...(byReason.get(key) ?? []), d]);
  }
  for (const [reason, items] of [...byReason.entries()].sort((a, b) => b[1].length - a[1].length)) {
    L.push(`<details><summary>${reason}: ${items.length}</summary>`);
    L.push("");
    for (const d of items.sort((a, b) => b.effectiveLines - a.effectiveLines))
      L.push(`- [${d.title.replace(/[[\]]/g, "")}](${d.url}) · ${d.repo} · ${d.effectiveLines} lines · ${d.reason}`);
    L.push("");
    L.push(`</details>`);
    L.push("");
  }

  L.push("## Slides");
  r.slides.forEach((sl, i) => {
    const detail =
      sl.type === "product"
        ? `: ${sl.product.name} (${sl.highlights.map((h) => h.name).join(", ")})`
        : sl.type === "fix_that_mattered"
          ? `: ${sl.feature.name}`
          : sl.type === "also_shipped"
            ? `: ${sl.products.map((p) => p.name).join(", ")}`
            : "";
    L.push(`${i + 1}. \`${sl.type}\`${detail}`);
  });
  L.push("");
  return L.join("\n");
}

function formatUsage(usage: Record<string, number>): string {
  const parts = Object.entries(usage).map(([k, v]) => `${k}: ${v}`);
  return parts.length ? parts.join(", ") : "all cached";
}

function countBy(xs: string[]): Record<string, number> {
  return xs.reduce<Record<string, number>>((acc, x) => ((acc[x] = (acc[x] ?? 0) + 1), acc), {});
}

main().catch((e) => {
  console.error("\nAnalysis failed:", e instanceof Error ? e.message : e);
  if (e instanceof LLMQuotaError) {
    console.error("Every LLM provider is out of quota. Finished work is cached in .cache/; re-run later (or add another provider key) and it resumes where it stopped.");
  } else if (e instanceof LLMAuthError) {
    console.error("Check the API key for that provider in .env.local.");
  }
  process.exit(1);
});
