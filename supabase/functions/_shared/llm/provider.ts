// Provider-agnostic interface for structured LLM output.
// Implementations: Gemini, Groq, and FallbackProvider (which wraps several and fails over).

import type { ZodType } from "zod";

export interface StructuredRequest<T> {
  /** Stable name used in logs/errors, e.g. "summarize-units". */
  task: string;
  system: string;
  prompt: string;
  /** Validates (and types) the parsed output. */
  zod: ZodType<T>;
  /** Provider-facing schema, written once in Gemini's OpenAPI-subset style (OBJECT/ARRAY/STRING…). */
  jsonSchema: Record<string, unknown>;
  temperature?: number;
}

export interface LLMLimits {
  /** Max estimated input tokens for one request (prompt + system). Used to size batches. */
  maxRequestTokens: number;
}

export interface LLMProvider {
  readonly name: string; // e.g. "gemini:gemini-3.8-flash"
  /** Which API/account this instance uses ("gemini", "groq"); models of one provider share a key. */
  readonly providerKey?: string;
  readonly limits: LLMLimits;
  generateStructured<T>(req: StructuredRequest<T>): Promise<T>;
  /** Requests made so far (all providers). */
  requestCount: number;
  /** Requests per provider name, for run reports. */
  usage: Record<string, number>;
  /** Name of the provider that served the most recent successful request. */
  lastServedBy: string | null;
}

/** Quota / rate limit that won't clear within the provider's inline wait budget. */
export class LLMQuotaError extends Error {
  constructor(
    public provider: string,
    public retryAfterMs: number,
    public daily: boolean,
    message: string,
  ) {
    super(message);
    this.name = "LLMQuotaError";
  }
}

/** Bad or missing credentials: retrying this provider is pointless. */
export class LLMAuthError extends Error {
  constructor(
    public provider: string,
    message: string,
  ) {
    super(message);
    this.name = "LLMAuthError";
  }
}

/** The model doesn't exist, was retired, or isn't available to this key. Skip just this model. */
export class LLMModelError extends Error {
  constructor(
    public provider: string,
    message: string,
  ) {
    super(message);
    this.name = "LLMModelError";
  }
}

/** Provider down or unreachable after retries (5xx, network). */
export class LLMUnavailableError extends Error {
  constructor(
    public provider: string,
    message: string,
  ) {
    super(message);
    this.name = "LLMUnavailableError";
  }
}

/** Rough token estimate (~4 chars per token) used for budgeting, not billing. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);
