# GitHub Wrapped: what you *built*

A year-in-review that shows the features you shipped, not your commit counts.

## Phase 0: analysis spike (CLI)

1. `npm install`
2. Copy `.env.example` to `.env.local` and set:
   - `GITHUB_TOKEN`: a personal access token with public read-only access
   - `GEMINI_API_KEY` and/or `GROQ_API_KEY` (the free tiers of both work)
3. Run the analysis on your account:

   ```bash
   npm run analyze -- <your-github-username> 2026
   ```

4. Open `out/<username>-2026/report.md` and grade it:
   - Are the right repos merged into products (for example a mobile app and its website)?
   - Are the product names right?
   - Are the ★ highlight features the most impressive work?
   - Is anything important missing from the "Dropped work" section?

**How the wrap is structured:**
- Repos are grouped into **products**. Owned repos that share a name once suffixes like `-Mobile-Application`, `-Website` or `-Landing-Page` are removed become one product.
- Each product gets 2–3 highlight features. The top products (6 by default) each get a hero slide, and the rest go to an "also shipped" slide.
- Foundation work (scaffolding, generic auth, the app shell) is folded into its product instead of counting as a feature.

All GitHub responses and LLM results (unit summaries, feature groups, narrative) are cached in `.cache/`. Re-runs after tuning are fast and use no quota, and a run that stops on quota resumes where it left off. Pass `--refresh` to re-fetch from GitHub.

**Switching LLM models and providers:**
- Free-tier quotas are per model, so the analysis runs over a chain of models: every model in `GEMINI_MODELS`, then every model in `GROQ_MODELS` (with the default `LLM_PROVIDERS=gemini,groq`).
- When a model hits a rate limit or its daily quota, the next model takes over. A model that was only rate-limited comes back once its cooldown ends.
- Models that don't exist for your key are skipped with a warning. A rejected API key disables all of that provider's models.
- Override for one run with `--llm`:
  - `--llm groq` uses all Groq models.
  - `--llm gemini:gemini-3.5-flash-lite,groq` uses that one Gemini model first, then all Groq models.
- Groq's free tier is limited by tokens per minute, so requests to it are packed into smaller batches automatically. Set `GROQ_TPM` to match your limits, or set it per model with `model@tpm` in `GROQ_MODELS`.
- Lighter models (flash-lite, gpt-oss-20b) judge significance less reliably. `report.md` shows which model produced each result. Their summaries are cached, so to redo them with a stronger model, bump `PROMPT_VERSION` in `prompts.ts` or delete `.cache/sum`.

**Tuning knobs:**

| What to change | Where |
|---|---|
| Pre-filter thresholds | `--min-lines N`, or `DEFAULT_PREFILTER` in `supabase/functions/_shared/analysis/prefilter.ts` |
| Keep/drop rules and summary prompt | `supabase/functions/_shared/llm/prompts.ts` (bump `PROMPT_VERSION` to invalidate cached summaries) |
| Feature ranking weights | `RANK_WEIGHTS` in `supabase/functions/_shared/analysis/rank.ts` |
| Product ranking weights, repo grouping | `PRODUCT_WEIGHTS` and `groupRepos` in `supabase/functions/_shared/analysis/products.ts` |

## Layout
- `supabase/functions/_shared/`: the pipeline (GitHub client, units, filters, LLM, ranking, slides). It is runtime-agnostic TypeScript, so the same code runs in Node (the CLI) and in Supabase Edge Functions (Deno).
- `scripts/analyze.ts`: the Phase 0 CLI.
- `tests/`: Vitest unit tests (`npm test`). Type-check with `npm run typecheck`.
