// Gemini implementation over the REST API (plain fetch: works in Node and Deno).
// Short rate-limit waits are absorbed here; long ones throw LLMQuotaError so a fallback can take over.

import {
  LLMAuthError,
  LLMModelError,
  LLMQuotaError,
  LLMUnavailableError,
  type LLMProvider,
  type StructuredRequest,
} from "./provider.ts";
import { sleep } from "../util.ts";

export interface GeminiOptions {
  apiKey: string;
  model?: string;
  /** Max requests per minute. Keep under your quota (free tier is low). */
  rpm?: number;
  maxRetries?: number;
  /** Wait in place for a 429 only if the suggested delay is at most this. Default 15s. */
  maxInlineWaitMs?: number;
  /** Injectable for tests. */
  fetch?: typeof fetch;
}

/** Default model chain, most preferred first. Override with GEMINI_MODELS. */
export const DEFAULT_GEMINI_MODELS = ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"];

export class GeminiProvider implements LLMProvider {
  readonly name: string;
  readonly providerKey = "gemini";
  readonly limits = { maxRequestTokens: 200_000 };
  requestCount = 0;
  usage: Record<string, number> = {};
  lastServedBy: string | null = null;
  private model: string;
  private minIntervalMs: number;
  private nextSlot = 0;
  private fetchImpl: typeof fetch;

  constructor(private opts: GeminiOptions) {
    this.model = opts.model ?? DEFAULT_GEMINI_MODELS[0]!;
    this.name = `gemini:${this.model}`;
    this.minIntervalMs = Math.ceil(60_000 / (opts.rpm ?? 8));
    this.fetchImpl = opts.fetch ?? fetch;
  }

  /** Serialize requests so we never exceed the configured RPM. */
  private async throttle(): Promise<void> {
    const now = Date.now();
    const slot = Math.max(now, this.nextSlot);
    this.nextSlot = slot + this.minIntervalMs;
    if (slot > now) await sleep(slot - now);
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<T> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`;
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [{ role: "user", parts: [{ text: req.prompt }] }],
      generationConfig: {
        temperature: req.temperature ?? 0.2,
        responseMimeType: "application/json",
        responseSchema: req.jsonSchema,
      },
    });

    const maxRetries = this.opts.maxRetries ?? 4;
    const maxInlineWait = this.opts.maxInlineWaitMs ?? 15_000;
    let lastError: Error = new Error("no attempt made");
    let unavailable = false;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      await this.throttle();
      this.requestCount++;
      this.usage[this.name] = (this.usage[this.name] ?? 0) + 1;
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": this.opts.apiKey },
          body,
        });
      } catch (e) {
        lastError = e as Error;
        unavailable = true;
        await sleep(2 ** attempt * 1000);
        continue;
      }

      if (res.status === 401 || res.status === 403) {
        throw new LLMAuthError(this.name, `Gemini ${res.status} (${req.task}): ${(await res.text()).slice(0, 300)}`);
      }
      if (res.status === 429) {
        const errBody = await res.json().catch(() => null);
        const msg = `Gemini 429 (${req.task}): ${errBody?.error?.message?.slice(0, 200) ?? "rate limited"}`;
        if (isDailyQuotaExhausted(errBody)) throw new LLMQuotaError(this.name, 24 * 3_600_000, true, msg);
        const delay = retryDelayMs(errBody) ?? 2 ** attempt * 2000;
        if (delay > maxInlineWait || attempt === maxRetries) throw new LLMQuotaError(this.name, delay, false, msg);
        await sleep(delay + 500);
        continue;
      }
      if (res.status >= 500) {
        lastError = new Error(`Gemini ${res.status} (${req.task})`);
        unavailable = true;
        await sleep(2 ** attempt * 2000);
        continue;
      }
      if (!res.ok) {
        const text = await res.text();
        if (res.status === 404 || (res.status === 400 && /not found|is not supported for generateContent|unknown model|invalid model/i.test(text))) {
          throw new LLMModelError(this.name, `Gemini model "${this.model}" is not available: ${text.slice(0, 200)}`);
        }
        throw new Error(`Gemini ${res.status} (${req.task}): ${text.slice(0, 500)}`);
      }

      const json: any = await res.json();
      const cand = json?.candidates?.[0];
      const text: string = (cand?.content?.parts ?? [])
        .filter((p: any) => typeof p.text === "string" && !p.thought)
        .map((p: any) => p.text)
        .join("");
      if (!text) {
        lastError = new Error(`Gemini returned no text (${req.task}), finishReason=${cand?.finishReason}`);
        continue;
      }
      try {
        const parsed = req.zod.parse(JSON.parse(text));
        this.lastServedBy = this.name;
        return parsed;
      } catch (e) {
        lastError = new Error(`Gemini output failed validation (${req.task}): ${(e as Error).message.slice(0, 500)}`);
        continue; // structured output occasionally truncates; retry
      }
    }
    if (unavailable) throw new LLMUnavailableError(this.name, lastError.message);
    throw lastError;
  }
}

function retryDelayMs(errBody: any): number | null {
  const details: any[] = errBody?.error?.details ?? [];
  const info = details.find((d) => String(d["@type"]).endsWith("RetryInfo"));
  const m = typeof info?.retryDelay === "string" ? info.retryDelay.match(/^([\d.]+)s$/) : null;
  return m ? Number(m[1]) * 1000 : null;
}

function isDailyQuotaExhausted(errBody: any): boolean {
  const details: any[] = errBody?.error?.details ?? [];
  return details.some(
    (d) =>
      String(d["@type"]).endsWith("QuotaFailure") &&
      (d.violations ?? []).some((v: any) => /PerDay/i.test(String(v.quotaId ?? ""))),
  );
}
