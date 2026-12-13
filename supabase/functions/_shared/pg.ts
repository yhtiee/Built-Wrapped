// Postgres-backed implementations used by the Edge Functions (direct connection, "github-wrap" schema).
// Typed against a minimal tagged-template interface so this file has no driver import (postgres.js in Deno).

import type { KVCache, Progress } from "./types.ts";
import type { PipelineState, StoredUnit, WrapStatus, WrapStore } from "./store.ts";
import type { WrapResult } from "./pipeline.ts";
import type { FallbackStateStore, ModelState } from "./llm/fallback.ts";

// deno-lint-ignore no-explicit-any
export type Sql = <T = any>(strings: TemplateStringsArray, ...values: any[]) => Promise<T[]>;

export class PgKVCache implements KVCache {
  constructor(private sql: Sql) {}

  async get<T = unknown>(key: string): Promise<T | undefined> {
    const rows = await this.sql<{ value: T }>`select value from "github-wrap".kv_cache where key = ${key}`;
    return rows[0]?.value;
  }

  async set(key: string, value: unknown): Promise<void> {
    await this.sql`
      insert into "github-wrap".kv_cache (key, value) values (${key}, ${JSON.stringify(value)}::text::jsonb)
      on conflict (key) do update set value = excluded.value, created_at = now()`;
  }
}

export class PgModelState implements FallbackStateStore {
  constructor(private sql: Sql) {}

  async load(): Promise<Record<string, ModelState>> {
    const rows = await this.sql<{ model: string; until_ms: string; reason: ModelState["reason"] }>`
      select model, (extract(epoch from until) * 1000)::bigint::text as until_ms, reason
      from "github-wrap".llm_model_state where until > now()`;
    return Object.fromEntries(rows.map((r) => [r.model, { until: Number(r.until_ms), reason: r.reason }]));
  }

  async save(model: string, state: ModelState): Promise<void> {
    const until = new Date(state.until).toISOString();
    await this.sql`
      insert into "github-wrap".llm_model_state (model, until, reason, updated_at) values (${model}, ${until}::timestamptz, ${state.reason}, now())
      on conflict (model) do update set until = excluded.until, reason = excluded.reason, updated_at = now()`;
  }
}

export class PgWrapStore implements WrapStore {
  constructor(
    private sql: Sql,
    private wrapId: string,
    private runId: string,
    private initial: () => PipelineState,
  ) {}

  async getState(): Promise<PipelineState> {
    const rows = await this.sql<{ state: PipelineState | null }>`select state from "github-wrap".wrap_data where wrap_id = ${this.wrapId}`;
    return rows[0]?.state ?? this.initial();
  }

  async setState(state: PipelineState): Promise<void> {
    await this.sql`
      update "github-wrap".wrap_data set state = ${JSON.stringify(state)}::text::jsonb, updated_at = now()
      where wrap_id = ${this.wrapId}`;
  }

  async putUnits(units: StoredUnit[]): Promise<void> {
    if (!units.length) return;
    const rows = units.map((u) => ({
      unit_id: u.unit.id,
      unit: u.unit,
      prefilter: u.prefilter,
      llm_input: u.llmInput,
      input_hash: u.inputHash,
      summary: u.summary,
      attempts: u.attempts,
    }));
    await this.sql`
      insert into "github-wrap".work_units (wrap_id, unit_id, unit, prefilter, llm_input, input_hash, summary, attempts)
      select ${this.wrapId}::uuid, e.v->>'unit_id', e.v->'unit', e.v->'prefilter', e.v->>'llm_input', e.v->>'input_hash',
        nullif(e.v->'summary', 'null'::jsonb), (e.v->>'attempts')::int
      from jsonb_array_elements(${JSON.stringify(rows)}::text::jsonb) with ordinality as e(v, n)
      order by e.n
      on conflict (wrap_id, unit_id) do update set
        unit = excluded.unit, prefilter = excluded.prefilter, llm_input = excluded.llm_input,
        input_hash = excluded.input_hash, summary = excluded.summary, attempts = excluded.attempts`;
  }

  async getUnits(): Promise<StoredUnit[]> {
    const rows = await this.sql<{
      unit: StoredUnit["unit"];
      prefilter: StoredUnit["prefilter"];
      llm_input: string | null;
      input_hash: string | null;
      summary: StoredUnit["summary"];
      attempts: number;
    }>`
      select unit, prefilter, llm_input, input_hash, summary, attempts
      from "github-wrap".work_units where wrap_id = ${this.wrapId} order by seq`;
    return rows.map((r) => ({
      unit: r.unit,
      prefilter: r.prefilter,
      llmInput: r.llm_input,
      inputHash: r.input_hash,
      summary: r.summary,
      attempts: r.attempts,
    }));
  }

  async setProgress(status: WrapStatus, progress: Progress): Promise<void> {
    await this.sql`
      update "github-wrap".wraps set status = ${status}, progress = ${JSON.stringify(progress)}::text::jsonb, updated_at = now()
      where id = ${this.wrapId} and run_id = ${this.runId} and status <> 'ready'`;
  }

  async setResult(result: WrapResult): Promise<void> {
    await this.sql`update "github-wrap".wrap_data set result = ${JSON.stringify(result)}::text::jsonb, updated_at = now() where wrap_id = ${this.wrapId}`;
    const done = { stage: "done", message: `Done: ${result.products.length} products, ${result.features.length} features.` };
    await this.sql`
      update "github-wrap".wraps set status = 'ready', progress = ${JSON.stringify(done)}::text::jsonb, error = null,
        updated_at = now(), finished_at = now()
      where id = ${this.wrapId} and run_id = ${this.runId}`;
  }

  async clearLlmInputs(): Promise<void> {
    await this.sql`update "github-wrap".work_units set llm_input = null where wrap_id = ${this.wrapId}`;
  }
}
