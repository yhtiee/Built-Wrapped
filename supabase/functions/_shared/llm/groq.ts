// Groq implementation over its OpenAI-compatible Chat Completions API (plain fetch: Node + Deno).
// Groq's free tier is limited mainly by tokens per minute, so requests are budgeted in a sliding window.

import {
  estimateTokens,
  LLMAuthError,
  LLMModelError,
  LLMQuotaError,
  LLMUnavailableError,
  type LLMProvider,
  type StructuredRequest,
} from "./provider.ts";
import { toJsonSchema } from "./json-schema.ts";
import { sleep } from "../util.ts";

export interface GroqOptions {
  apiKey: string;
  model?: string;
  rpm?: number;
  /** Tokens per minute allowed by your Groq plan for this model. */
  tpm?: number;
  /** Tokens reserved for the model's output when budgeting a request. */
  expectedOutputTokens?: number;
  maxRetries?: number;
  /** Wait in place for a 429 only if the delay is at most this. Default 20s. */
  maxInlineWaitMs?: number;
  fetch?: typeof fetch;
}

const URL = "https://api.groq.com/openai/v1/chat/completions";

/** Default model chain, most preferred first. Override with GROQ_MODELS. */
export const DEFAULT_GROQ_MODELS = ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "openai/gpt-oss-20b"];

const MODEL_UNAVAILABLE = /model_not_found|model_decommissioned|model_terminated|does not exist|has been decommissioned|blocked at the (organization|project) level/i;

export class GroqProvider implements LLMProvider {
  readonly name: string;
  readonly providerKey = "groq";
  readonly limits: { maxRequestTokens: number };
  requestCount = 0;
  usage: Record<string, number> = {};
  lastServedBy: string | null = null;

  private model: string;
  private tpm: number;
  private outputReserve: number;
  private minIntervalMs: number;
  private nextSlot = 0;
  /** Sliding 60s window of token spend. */
  private window: { at: number; tokens: number }[] = [];
  /** Flips to json_object if the model rejects json_schema. */
  private mode: "json_schema" | "json_object" = "json_schema";
  private fetchImpl: typeof fetch;

  constructor(private opts: GroqOptions) {
    this.model = opts.model ?? DEFAULT_GROQ_MODELS[0]!;
    this.name = `groq:${this.model}`;
    this.tpm = opts.tpm ?? 6000;
    this.outputReserve = opts.expectedOutputTokens ?? Math.min(2000, Math.floor(this.tpm * 0.3));
    this.limits = { maxRequestTokens: Math.max(1000, Math.floor(this.tpm * 0.6)) };
    this.minIntervalMs = Math.ceil(60_000 / (opts.rpm ?? 25));
    this.fetchImpl = opts.fetch ?? fetch;
  }

  /** Wait until both the RPM spacing and the TPM window allow a request of `tokens`. */
  private async throttle(tokens: number): Promise<void> {
    const now = Date.now();
    const slot = Math.max(now, this.nextSlot);
    this.nextSlot = slot + this.minIntervalMs;
    if (slot > now) await sleep(slot - now);

    while (true) {
      const t = Date.now();
      this.window = this.window.filter((w) => t - w.at < 60_000);
      const used = this.window.reduce((n, w) => n + w.tokens, 0);
      if (used + tokens <= this.tpm || this.window.length === 0) break;
      const oldest = this.window[0]!;
      await sleep(60_000 - (t - oldest.at) + 250);
    }
  }

  private record(tokens: number): { at: number; tokens: number } {
    const entry = { at: Date.now(), tokens };
    this.window.push(entry);
    return entry;
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<T> {
    const schema = toJsonSchema(req.jsonSchema as Record<string, any>);
    const maxRetries = this.opts.maxRetries ?? 4;
    const maxInlineWait = this.opts.maxInlineWaitMs ?? 20_000;
    let lastError: Error = new Error("no attempt made");
    let unavailable = false;
    let validationRetries = 0;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const system =
        this.mode === "json_object"
          ? `${req.system}\n\nRespond with ONLY a JSON object matching this JSON Schema:\n${JSON.stringify(schema)}`
          : req.system;
      const estimate = estimateTokens(system) + estimateTokens(req.prompt) + this.outputReserve;
      await this.throttle(estimate);
      this.requestCount++;
      this.usage[this.name] = (this.usage[this.name] ?? 0) + 1;
      const spend = this.record(estimate);

      const body: Record<string, unknown> = {
        model: this.model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: req.prompt },
        ],
        temperature: req.temperature ?? 0.2,
        response_format:
          this.mode === "json_schema"
            ? { type: "json_schema", json_schema: { name: req.task.replace(/[^a-zA-Z0-9_-]/g, "_"), schema } }
            : { type: "json_object" },
      };
      if (this.model.includes("gpt-oss")) body.reasoning_effort = "low";

      let res: Response;
      try {
        res = await this.fetchImpl(URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.opts.apiKey}` },
          body: JSON.stringify(body),
        });
      } catch (e) {
        lastError = e as Error;
        unavailable = true;
        await sleep(2 ** attempt * 1000);
        continue;
      }

      if (res.status === 404 || res.status === 400 || res.status === 403) {
        const text = await res.clone().text();
        if (res.status === 404 || MODEL_UNAVAILABLE.test(text)) {
          throw new LLMModelError(this.name, `Groq model "${this.model}" is not available: ${extractMessage(text).slice(0, 200)}`);
        }
      }
      if (res.status === 401 || res.status === 403) {
        throw new LLMAuthError(this.name, `Groq ${res.status} (${req.task}): ${(await res.text()).slice(0, 300)}`);
      }
      if (res.status === 429) {
        const text = await res.text();
        const msg = `Groq 429 (${req.task}): ${extractMessage(text).slice(0, 200)}`;
        const delay = retryAfterMs(res.headers) ?? 2 ** attempt * 2000;
        const daily = /per day|\bTPD\b|\bRPD\b/i.test(text) || delay > 3_600_000;
        if (daily) throw new LLMQuotaError(this.name, Math.max(delay, 3_600_000), true, msg);
        if (delay > maxInlineWait || attempt === maxRetries) throw new LLMQuotaError(this.name, delay, false, msg);
        await sleep(delay + 250);
        continue;
      }
      if (res.status >= 500) {
        lastError = new Error(`Groq ${res.status} (${req.task})`);
        unavailable = true;
        await sleep(2 ** attempt * 2000);
        continue;
      }
      if (res.status === 400) {
        const text = await res.text();
        if (this.mode === "json_schema" && /response_format|json_schema/i.test(text) && !/json_validate_failed/i.test(text)) {
          this.mode = "json_object"; // model doesn't support json_schema: fall back for the rest of the run
          attempt--; // don't count the mode switch as a retry
          continue;
        }
        if (/json_validate_failed|failed to generate json/i.test(text) && validationRetries++ < 2) {
          lastError = new Error(`Groq could not produce valid JSON (${req.task})`);
          continue;
        }
        throw new Error(`Groq 400 (${req.task}): ${extractMessage(text).slice(0, 400)}`);
      }
      if (!res.ok) throw new Error(`Groq ${res.status} (${req.task}): ${(await res.text()).slice(0, 400)}`);

      const json: any = await res.json();
      const actual = json?.usage?.total_tokens;
      if (typeof actual === "number") spend.tokens = actual; // replace estimate with real spend
      const content: string | undefined = json?.choices?.[0]?.message?.content;
      if (!content) {
        lastError = new Error(`Groq returned no content (${req.task}), finish_reason=${json?.choices?.[0]?.finish_reason}`);
        continue;
      }
      try {
        const parsed = req.zod.parse(JSON.parse(stripFences(content)));
        this.lastServedBy = this.name;
        return parsed;
      } catch (e) {
        lastError = new Error(`Groq output failed validation (${req.task}): ${(e as Error).message.slice(0, 500)}`);
        if (validationRetries++ >= 1) break;
      }
    }
    if (unavailable) throw new LLMUnavailableError(this.name, lastError.message);
    throw lastError;
  }
}

function retryAfterMs(h: Headers): number | null {
  const ra = h.get("retry-after");
  if (ra && !Number.isNaN(Number(ra))) return Number(ra) * 1000;
  // e.g. "7.66s", "2m59.56s", "1h2m3s"
  const reset = h.get("x-ratelimit-reset-tokens") ?? h.get("x-ratelimit-reset-requests");
  return reset ? parseDuration(reset) : null;
}

export function parseDuration(s: string): number | null {
  const m = s.match(/^(?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?(?:([\d.]+)ms)?$/);
  if (!m || !m[0]) return null;
  const [, h, min, sec, ms] = m;
  return (Number(h ?? 0) * 3600 + Number(min ?? 0) * 60 + Number(sec ?? 0)) * 1000 + Number(ms ?? 0);
}

function extractMessage(text: string): string {
  try {
    return JSON.parse(text)?.error?.message ?? text;
  } catch {
    return text;
  }
}

function stripFences(s: string): string {
  return s.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}
