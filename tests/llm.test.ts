import { describe, expect, it } from "vitest";
import { z } from "zod";
import { FallbackProvider } from "../supabase/functions/_shared/llm/fallback.ts";
import { DEFAULT_GROQ_MODELS, GroqProvider, parseDuration } from "../supabase/functions/_shared/llm/groq.ts";
import { DEFAULT_GEMINI_MODELS, GeminiProvider } from "../supabase/functions/_shared/llm/gemini.ts";
import { createLLM, parseChain } from "../supabase/functions/_shared/llm/factory.ts";
import { toJsonSchema } from "../supabase/functions/_shared/llm/json-schema.ts";
import {
  LLMAuthError,
  LLMModelError,
  LLMQuotaError,
  LLMUnavailableError,
  type LLMProvider,
  type StructuredRequest,
} from "../supabase/functions/_shared/llm/provider.ts";
import { NarrativeSchema, RepoFeaturesSchema, UnitSummaryBatchSchema } from "../supabase/functions/_shared/llm/schemas.ts";
import { packByTokens } from "../supabase/functions/_shared/util.ts";

const req: StructuredRequest<{ ok: boolean }> = {
  task: "t",
  system: "sys",
  prompt: "p",
  zod: z.object({ ok: z.boolean() }),
  jsonSchema: { type: "OBJECT", properties: { ok: { type: "BOOLEAN" } }, required: ["ok"] },
};

/** Fake provider that plays a script of outcomes, one per call. */
function fake(name: string, script: (Error | "ok")[], maxRequestTokens = 1000): LLMProvider & { calls: number } {
  return {
    name,
    limits: { maxRequestTokens },
    requestCount: 0,
    usage: {},
    lastServedBy: null,
    calls: 0,
    async generateStructured<T>(): Promise<T> {
      const step = script[this.calls++] ?? "ok";
      this.requestCount++;
      this.usage[name] = (this.usage[name] ?? 0) + 1;
      if (step instanceof Error) throw step;
      this.lastServedBy = name;
      return { ok: true } as T;
    },
  };
}

function clock() {
  let t = 1_000_000;
  const waits: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => {
      waits.push(ms);
      t += ms;
    },
    waits,
  };
}

describe("FallbackProvider", () => {
  it("uses the first provider when it works", async () => {
    const a = fake("a", ["ok"]);
    const b = fake("b", []);
    const fb = new FallbackProvider([a, b]);
    await expect(fb.generateStructured(req)).resolves.toEqual({ ok: true });
    expect(fb.lastServedBy).toBe("a");
    expect(b.calls).toBe(0);
  });

  it("switches to the next provider on a rate limit and cools the first down", async () => {
    const c = clock();
    const events: string[] = [];
    const a = fake("a", [new LLMQuotaError("a", 30_000, false, "429")]);
    const b = fake("b", ["ok", "ok"]);
    const fb = new FallbackProvider([a, b], { now: c.now, sleep: c.sleep, onEvent: (m) => events.push(m) });
    await fb.generateStructured(req);
    expect(fb.lastServedBy).toBe("b");
    expect(events[0]).toMatch(/a rate-limited for 30s; switching to b/);
    // Still cooling: the next call goes straight to b.
    await fb.generateStructured(req);
    expect(a.calls).toBe(1);
    expect(b.calls).toBe(2);
    expect(fb.usage).toEqual({ a: 1, b: 2 });
  });

  it("returns to the preferred provider after its cooldown", async () => {
    const c = clock();
    const a = fake("a", [new LLMQuotaError("a", 5_000, false, "429"), "ok"]);
    const b = fake("b", ["ok"]);
    const fb = new FallbackProvider([a, b], { now: c.now, sleep: c.sleep });
    await fb.generateStructured(req);
    await c.sleep(6_000);
    await fb.generateStructured(req);
    expect(fb.lastServedBy).toBe("a");
  });

  it("waits for the soonest provider when all are rate-limited", async () => {
    const c = clock();
    const a = fake("a", [new LLMQuotaError("a", 20_000, false, "429"), "ok"]);
    const b = fake("b", [new LLMQuotaError("b", 40_000, false, "429")]);
    const fb = new FallbackProvider([a, b], { now: c.now, sleep: c.sleep });
    await fb.generateStructured(req);
    expect(c.waits).toEqual([20_000]);
    expect(fb.lastServedBy).toBe("a");
  });

  it("disables daily-exhausted and bad-key providers, then throws when none are left", async () => {
    const a = fake("a", [new LLMQuotaError("a", 0, true, "daily")]);
    const b = fake("b", [new LLMAuthError("b", "401")]);
    const fb = new FallbackProvider([a, b]);
    const err = await fb.generateStructured(req).catch((e) => e);
    expect(err).toBeInstanceOf(LLMQuotaError);
    expect(err.message).toMatch(/daily quota exhausted.*authentication failed/);
  });

  it("fails over on outages but rethrows ordinary errors", async () => {
    const a = fake("a", [new LLMUnavailableError("a", "503")]);
    const b = fake("b", ["ok"]);
    await new FallbackProvider([a, b]).generateStructured(req);
    expect(b.calls).toBe(1);

    const c = fake("c", [new Error("validation failed")]);
    const d = fake("d", ["ok"]);
    await expect(new FallbackProvider([c, d]).generateStructured(req)).rejects.toThrow("validation failed");
    expect(d.calls).toBe(0);
  });

  it("gives up instead of waiting longer than maxWaitMs", async () => {
    const c = clock();
    const a = fake("a", [new LLMQuotaError("a", 3_600_000, false, "429")]);
    const fb = new FallbackProvider([a], { now: c.now, sleep: c.sleep, maxWaitMs: 60_000 });
    await expect(fb.generateStructured(req)).rejects.toBeInstanceOf(LLMQuotaError);
  });

  it("budgets batches by the smallest active provider", () => {
    const fb = new FallbackProvider([fake("a", [], 200_000), fake("b", [], 3_600)]);
    expect(fb.limits.maxRequestTokens).toBe(3_600);
  });
});

describe("parseChain", () => {
  const names = (env: Record<string, string>, override?: string) =>
    parseChain(env, override).map((c) => `${c.provider}:${c.model}${c.tpm ? "@" + c.tpm : ""}`);

  it("expands providers to their default model chains, Gemini first", () => {
    expect(names({})).toEqual([
      ...DEFAULT_GEMINI_MODELS.map((m) => `gemini:${m}`),
      ...DEFAULT_GROQ_MODELS.map((m) => `groq:${m}`),
    ]);
  });

  it("uses <P>_MODELS, then <P>_MODEL, and parses @tpm", () => {
    expect(names({ GEMINI_MODELS: "a, b", GEMINI_MODEL: "ignored" }, "gemini")).toEqual(["gemini:a", "gemini:b"]);
    expect(names({ GEMINI_MODEL: "solo" }, "gemini")).toEqual(["gemini:solo"]);
    expect(names({ GROQ_MODELS: "x@12000,openai/y" }, "groq")).toEqual(["groq:x@12000", "groq:openai/y"]);
  });

  it("pins provider:model entries and removes duplicates", () => {
    expect(names({ GROQ_MODELS: "g1,g2" }, "groq:g2, groq, groq:g1")).toEqual(["groq:g2", "groq:g1"]);
    expect(names({}, "gemini:gemini-3.5-flash-lite,groq:openai/gpt-oss-20b@8000")).toEqual([
      "gemini:gemini-3.5-flash-lite",
      "groq:openai/gpt-oss-20b@8000",
    ]);
  });

  it("rejects unknown providers", () => {
    expect(() => parseChain({}, "openai")).toThrow(/Unknown LLM provider/);
    expect(() => parseChain({}, "claude:opus")).toThrow(/Unknown LLM provider/);
  });
});

describe("createLLM", () => {
  it("builds one instance per model, skips providers without keys, and unwraps a single model", () => {
    const events: string[] = [];
    const chain = createLLM({ GEMINI_API_KEY: "g", GROQ_API_KEY: "q", GEMINI_MODELS: "m1,m2", GROQ_MODELS: "q1" }, "groq,gemini");
    expect(chain.name).toBe("groq:q1 → gemini:m1 → gemini:m2");

    const groqOnly = createLLM({ GROQ_API_KEY: "q", GROQ_MODELS: "q1,q2" }, undefined, (m) => events.push(m));
    expect(groqOnly).toBeInstanceOf(FallbackProvider);
    expect(groqOnly.name).toBe("groq:q1 → groq:q2");
    expect(events).toContainEqual(expect.stringMatching(/Skipping Gemini/));

    expect(createLLM({ GEMINI_API_KEY: "g" }, "gemini:only")).toBeInstanceOf(GeminiProvider);
    expect(createLLM({ GROQ_API_KEY: "q" }, "groq:only")).toBeInstanceOf(GroqProvider);
  });

  it("warns when a legacy single GEMINI_MODEL pins the chain", () => {
    const events: string[] = [];
    createLLM({ GEMINI_API_KEY: "g", GEMINI_MODEL: "gemini-2.5-flash" }, "gemini", (m) => events.push(m));
    expect(events[0]).toMatch(/GEMINI_MODEL=gemini-2.5-flash pins a single Gemini model/);
  });

  it("errors when no provider has a key", () => {
    expect(() => createLLM({})).toThrow(/No LLM provider configured/);
  });
});

describe("FallbackProvider across models", () => {
  const keyed = (providerKey: string, model: string, script: (Error | "ok")[]) =>
    Object.assign(fake(`${providerKey}:${model}`, script), { providerKey });

  it("tries the next model of the same provider before switching provider", async () => {
    const events: string[] = [];
    const g1 = keyed("gemini", "m1", [new LLMQuotaError("gemini:m1", 60_000, false, "429")]);
    const g2 = keyed("gemini", "m2", ["ok"]);
    const q1 = keyed("groq", "q1", ["ok"]);
    const fb = new FallbackProvider([g1, g2, q1], { onEvent: (m) => events.push(m) });
    await fb.generateStructured(req);
    expect(fb.lastServedBy).toBe("gemini:m2");
    expect(q1.calls).toBe(0);
    expect(events[0]).toBe("gemini:m1 rate-limited for 60s; switching to gemini:m2.");
  });

  it("skips a missing model but keeps its siblings", async () => {
    const g1 = keyed("gemini", "nope", [new LLMModelError("gemini:nope", "404")]);
    const g2 = keyed("gemini", "m2", ["ok", "ok"]);
    const fb = new FallbackProvider([g1, g2]);
    await fb.generateStructured(req);
    await fb.generateStructured(req);
    expect(g1.calls).toBe(1); // disabled after the first failure
    expect(g2.calls).toBe(2);
  });

  it("disables every model of a provider when its key is rejected", async () => {
    const events: string[] = [];
    const g1 = keyed("gemini", "m1", [new LLMAuthError("gemini:m1", "401")]);
    const g2 = keyed("gemini", "m2", ["ok"]);
    const q1 = keyed("groq", "q1", ["ok"]);
    const fb = new FallbackProvider([g1, g2, q1], { onEvent: (m) => events.push(m) });
    await fb.generateStructured(req);
    expect(fb.lastServedBy).toBe("groq:q1");
    expect(g2.calls).toBe(0);
    expect(events[0]).toMatch(/gemini rejected the API key; disabling 2 gemini model/);
  });
});

describe("model-not-found detection", () => {
  const stub = (res: () => Response) => (async () => res()) as unknown as typeof fetch;

  it("Gemini 404 -> LLMModelError", async () => {
    const p = new GeminiProvider({ apiKey: "k", model: "gemini-0-nope", rpm: 60_000, fetch: stub(() => new Response('{"error":{"message":"models/gemini-0-nope is not found"}}', { status: 404 })) });
    await expect(p.generateStructured(req)).rejects.toBeInstanceOf(LLMModelError);
  });

  it("Groq decommissioned model -> LLMModelError", async () => {
    const body = JSON.stringify({ error: { message: "The model `old` has been decommissioned", code: "model_decommissioned" } });
    const p = new GroqProvider({ apiKey: "k", model: "old", rpm: 60_000, tpm: 1_000_000, fetch: stub(() => new Response(body, { status: 400 })) });
    await expect(p.generateStructured(req)).rejects.toBeInstanceOf(LLMModelError);
  });

  it("Groq bad key is still LLMAuthError", async () => {
    const p = new GroqProvider({ apiKey: "k", rpm: 60_000, tpm: 1_000_000, fetch: stub(() => new Response('{"error":{"message":"Invalid API Key"}}', { status: 401 })) });
    await expect(p.generateStructured(req)).rejects.toBeInstanceOf(LLMAuthError);
  });
});

describe("GroqProvider", () => {
  const ok = (content: unknown) =>
    new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }], usage: { total_tokens: 50 } }), { status: 200 });

  function groq(responses: (() => Response)[], bodies: any[] = []) {
    let i = 0;
    const fetchStub = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return responses[i++]!();
    }) as unknown as typeof fetch;
    return new GroqProvider({ apiKey: "k", rpm: 60_000, tpm: 1_000_000, fetch: fetchStub, maxInlineWaitMs: 1_000 });
  }

  it("sends json_schema structured output and parses the reply", async () => {
    const bodies: any[] = [];
    const p = groq([() => ok({ ok: true })], bodies);
    await expect(p.generateStructured(req)).resolves.toEqual({ ok: true });
    expect(bodies[0].response_format.type).toBe("json_schema");
    expect(bodies[0].response_format.json_schema.schema.properties.ok.type).toBe("boolean");
    expect(bodies[0].reasoning_effort).toBe("low");
    expect(p.lastServedBy).toBe("groq:openai/gpt-oss-120b");
  });

  it("falls back to json_object when the model rejects json_schema", async () => {
    const bodies: any[] = [];
    const p = groq(
      [
        () => new Response(JSON.stringify({ error: { message: "response_format json_schema is not supported by this model" } }), { status: 400 }),
        () => ok({ ok: true }),
        () => ok({ ok: false }),
      ],
      bodies,
    );
    await p.generateStructured(req);
    expect(bodies[1].response_format).toEqual({ type: "json_object" });
    expect(bodies[1].messages[0].content).toContain("JSON Schema");
    await p.generateStructured(req); // mode is remembered
    expect(bodies[2].response_format).toEqual({ type: "json_object" });
  });

  it("waits out a short 429 and throws LLMQuotaError for a long one", async () => {
    const short = groq([() => new Response("{}", { status: 429, headers: { "retry-after": "0" } }), () => ok({ ok: true })]);
    await expect(short.generateStructured(req)).resolves.toEqual({ ok: true });

    const long = groq([() => new Response("{}", { status: 429, headers: { "retry-after": "60" } })]);
    const err = await long.generateStructured(req).catch((e) => e);
    expect(err).toBeInstanceOf(LLMQuotaError);
    expect(err.daily).toBe(false);
    expect(err.retryAfterMs).toBe(60_000);
  });

  it("flags a daily token limit as daily", async () => {
    const p = groq([
      () =>
        new Response(JSON.stringify({ error: { message: "Rate limit reached on tokens per day (TPD): Limit 200000" } }), {
          status: 429,
          headers: { "retry-after": "120" },
        }),
    ]);
    const err = await p.generateStructured(req).catch((e) => e);
    expect(err).toBeInstanceOf(LLMQuotaError);
    expect(err.daily).toBe(true);
  });

  it("maps 401 to LLMAuthError and retries once on invalid JSON", async () => {
    await expect(groq([() => new Response("bad key", { status: 401 })]).generateStructured(req)).rejects.toBeInstanceOf(LLMAuthError);
    const p = groq([() => ok({ nope: 1 }), () => ok({ ok: true })]);
    await expect(p.generateStructured(req)).resolves.toEqual({ ok: true });
  });

  it("parses Groq reset durations", () => {
    expect(parseDuration("7.66s")).toBe(7660);
    expect(parseDuration("2m59.56s")).toBe(179_560);
    expect(parseDuration("1h2m3s")).toBe(3_723_000);
    expect(parseDuration("450ms")).toBe(450);
  });
});

describe("toJsonSchema", () => {
  it("converts Gemini-style schemas to standard JSON Schema", () => {
    const s = toJsonSchema(UnitSummaryBatchSchema);
    const item = s.properties.units.items;
    expect(s.type).toBe("object");
    expect(s.additionalProperties).toBe(false);
    expect(item.properties.dropReason.type).toEqual(["string", "null"]);
    expect(item.properties.kind.enum).toContain("feature");
    expect(item.properties.significance.type).toBe("integer");
    expect(item.propertyOrdering).toBeUndefined();
    expect(JSON.stringify(toJsonSchema(RepoFeaturesSchema))).not.toMatch(/"[A-Z]+"/);
    expect(toJsonSchema(NarrativeSchema).required).toEqual(["headline", "archetype", "outroLine"]);
  });
});

describe("packByTokens", () => {
  it("respects the budget and max items, and isolates oversized items", () => {
    const sizes = [400, 400, 400, 5000, 100, 100, 100, 100];
    const batches = packByTokens(sizes, (n) => n, 1000, 3);
    expect(batches).toEqual([[400, 400], [400], [5000], [100, 100, 100], [100]]);
  });
});
