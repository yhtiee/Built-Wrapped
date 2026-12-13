// Build the LLM model chain from config. Order = preference; later models are fallbacks.
//
// Chain entries (LLM_PROVIDERS or the CLI --llm flag, comma-separated):
//   gemini                      -> every model in GEMINI_MODELS (or the defaults)
//   groq                        -> every model in GROQ_MODELS (or the defaults)
//   gemini:gemini-3.8-flash     -> exactly that model
//   groq:openai/gpt-oss-20b@8000 -> exactly that model, with its own tokens-per-minute limit
//
// Free-tier quotas are per model, so each model is its own provider instance with its own counters.

import type { LLMProvider } from "./provider.ts";
import { DEFAULT_GEMINI_MODELS, GeminiProvider } from "./gemini.ts";
import { DEFAULT_GROQ_MODELS, GroqProvider } from "./groq.ts";
import { FallbackProvider, type FallbackOptions } from "./fallback.ts";

export type LLMEnv = Record<string, string | undefined>;

export const KNOWN_PROVIDERS = ["gemini", "groq"] as const;
export type ProviderName = (typeof KNOWN_PROVIDERS)[number];

export interface ChainEntry {
  provider: ProviderName;
  model: string;
  /** Groq only: tokens-per-minute override for this model. */
  tpm?: number;
}

/** Split "model@tpm" into its parts. */
function parseModelSpec(spec: string): { model: string; tpm?: number } {
  const m = spec.trim().match(/^(.+?)@(\d+)$/);
  return m ? { model: m[1]!.trim(), tpm: Number(m[2]) } : { model: spec.trim() };
}

function list(v: string | undefined): string[] {
  return (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

/** The configured model list for a provider: <P>_MODELS, else <P>_MODEL, else built-in defaults. */
export function providerModels(env: LLMEnv, provider: ProviderName): { model: string; tpm?: number }[] {
  const prefix = provider.toUpperCase();
  const many = list(env[`${prefix}_MODELS`]);
  if (many.length) return many.map(parseModelSpec);
  const single = env[`${prefix}_MODEL`]?.trim();
  if (single) return [parseModelSpec(single)];
  return (provider === "gemini" ? DEFAULT_GEMINI_MODELS : DEFAULT_GROQ_MODELS).map((model) => ({ model }));
}

export function parseChain(env: LLMEnv, override?: string): ChainEntry[] {
  const entries = list(override ?? env.LLM_PROVIDERS ?? "gemini,groq");
  const chain: ChainEntry[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    const colon = entry.indexOf(":");
    const provider = (colon === -1 ? entry : entry.slice(0, colon)).trim().toLowerCase();
    if (!(KNOWN_PROVIDERS as readonly string[]).includes(provider)) {
      throw new Error(`Unknown LLM provider "${provider}" in "${entry}". Known: ${KNOWN_PROVIDERS.join(", ")}.`);
    }
    const p = provider as ProviderName;
    const models = colon === -1 ? providerModels(env, p) : [parseModelSpec(entry.slice(colon + 1))];
    for (const m of models) {
      if (!m.model) continue;
      const key = `${p}:${m.model}`;
      if (seen.has(key)) continue;
      seen.add(key);
      chain.push({ provider: p, ...m });
    }
  }
  return chain;
}

/**
 * @param env      process.env / Deno.env values
 * @param override chain spec (CLI --llm), e.g. "groq" or "gemini:gemini-3.5-flash-lite,groq"
 */
export function createLLM(
  env: LLMEnv,
  override?: string,
  onEvent?: (msg: string) => void,
  fallback: Omit<FallbackOptions, "onEvent"> = {},
): LLMProvider {
  const chain = parseChain(env, override);

  for (const p of KNOWN_PROVIDERS) {
    const P = p.toUpperCase();
    const label = p === "gemini" ? "Gemini" : "Groq";
    if (!env[`${P}_MODELS`] && env[`${P}_MODEL`] && chain.some((c) => c.provider === p)) {
      onEvent?.(`${P}_MODEL=${env[`${P}_MODEL`]} pins a single ${label} model. Set ${P}_MODELS (or remove ${P}_MODEL) to use a model chain.`);
    }
  }

  const skipped = new Set<ProviderName>();
  const providers: LLMProvider[] = [];
  for (const c of chain) {
    if (c.provider === "gemini") {
      if (!env.GEMINI_API_KEY) {
        skipped.add("gemini");
        continue;
      }
      providers.push(new GeminiProvider({ apiKey: env.GEMINI_API_KEY, model: c.model, rpm: num(env.GEMINI_RPM, 8) }));
    } else {
      if (!env.GROQ_API_KEY) {
        skipped.add("groq");
        continue;
      }
      providers.push(
        new GroqProvider({
          apiKey: env.GROQ_API_KEY,
          model: c.model,
          rpm: num(env.GROQ_RPM, 25),
          tpm: c.tpm ?? num(env.GROQ_TPM, 6000),
        }),
      );
    }
  }
  for (const p of skipped) onEvent?.(`Skipping ${p === "gemini" ? "Gemini" : "Groq"}: ${p.toUpperCase()}_API_KEY is not set.`);

  if (!providers.length) {
    throw new Error(
      `No LLM provider configured. Set GEMINI_API_KEY and/or GROQ_API_KEY (chain: ${chain.map((c) => `${c.provider}:${c.model}`).join(", ")}).`,
    );
  }
  // Shared state needs the wrapper even for a single model.
  return providers.length === 1 && !fallback.state ? providers[0]! : new FallbackProvider(providers, { ...fallback, onEvent });
}

function num(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return v && Number.isFinite(n) && n > 0 ? n : fallback;
}
