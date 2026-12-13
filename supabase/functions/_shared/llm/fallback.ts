// Wraps several providers and fails over between them on quota, auth and availability errors.

import {
  LLMAuthError,
  LLMModelError,
  LLMQuotaError,
  LLMUnavailableError,
  type LLMProvider,
  type StructuredRequest,
} from "./provider.ts";
import { sleep } from "../util.ts";

interface Slot {
  provider: LLMProvider;
  /** Epoch ms until which this provider should not be used. */
  coolUntil: number;
  /** Disabled for the rest of the run (daily quota or bad credentials). */
  disabled: string | null;
}

/** A model's cooldown as shared between runs (e.g. a Postgres table read by every worker invocation). */
export interface ModelState {
  /** Epoch ms until which the model should not be called. */
  until: number;
  /** Why: "daily" (quota for the day), "rate" (short limit), "model" (not available) or "unavailable". */
  reason: "daily" | "rate" | "model" | "unavailable";
}

export interface FallbackStateStore {
  load(): Promise<Record<string, ModelState>>;
  save(model: string, state: ModelState): Promise<void>;
}

export interface FallbackOptions {
  onEvent?: (message: string) => void;
  /** Don't wait longer than this for a cooling provider before giving up. Default 10 min. */
  maxWaitMs?: number;
  /** Injectable for tests. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Share cooldowns across runs, so a model that's out of quota isn't retried by every invocation. */
  state?: FallbackStateStore;
  /** How long a daily-exhausted model is skipped when the provider gives no reset time. Default 1h. */
  dailyCooldownMs?: number;
}

export class FallbackProvider implements LLMProvider {
  readonly name: string;
  lastServedBy: string | null = null;
  private slots: Slot[];
  private loaded = false;

  constructor(
    providers: LLMProvider[],
    private opts: FallbackOptions = {},
  ) {
    if (!providers.length) throw new Error("FallbackProvider needs at least one provider");
    this.slots = providers.map((provider) => ({ provider, coolUntil: 0, disabled: null }));
    this.name = providers.map((p) => p.name).join(" → ");
  }

  get limits() {
    const active = this.slots.filter((s) => !s.disabled);
    const pool = active.length ? active : this.slots;
    return { maxRequestTokens: Math.min(...pool.map((s) => s.provider.limits.maxRequestTokens)) };
  }

  get requestCount(): number {
    return this.slots.reduce((n, s) => n + s.provider.requestCount, 0);
  }

  get usage(): Record<string, number> {
    return Object.assign({}, ...this.slots.map((s) => s.provider.usage));
  }

  private now() {
    return (this.opts.now ?? Date.now)();
  }

  /** Name of the next usable model after `slot`, for log messages. */
  private nextName(slot: Slot): string {
    const i = this.slots.indexOf(slot);
    const usable = (s: Slot) => !s.disabled && s.coolUntil <= this.now();
    const next = this.slots.slice(i + 1).find(usable) ?? this.slots.slice(0, i).find(usable);
    return next?.provider.name ?? "the next model to free up";
  }

  /** Apply cooldowns saved by earlier runs (once). */
  private async loadState() {
    if (this.loaded || !this.opts.state) return;
    this.loaded = true;
    let saved: Record<string, ModelState> = {};
    try {
      saved = await this.opts.state.load();
    } catch (e) {
      this.opts.onEvent?.(`Couldn't load shared model state: ${(e as Error).message.slice(0, 120)}`);
      return;
    }
    const now = this.now();
    for (const slot of this.slots) {
      const st = saved[slot.provider.name];
      if (!st || st.until <= now) continue;
      if (st.reason === "daily") slot.disabled = "daily quota exhausted";
      else if (st.reason === "model") slot.disabled = "model not available";
      else slot.coolUntil = Math.max(slot.coolUntil, st.until);
    }
  }

  private persist(slot: Slot, state: ModelState) {
    // Best effort: a failed write only means another run may hit the same limit once.
    this.opts.state?.save(slot.provider.name, state).catch(() => {});
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<T> {
    await this.loadState();
    const wait = this.opts.sleep ?? sleep;
    const maxWait = this.opts.maxWaitMs ?? 10 * 60_000;
    let waited = 0;

    while (true) {
      const active = this.slots.filter((s) => !s.disabled);
      if (!active.length) {
        const reasons = this.slots.map((s) => `${s.provider.name}: ${s.disabled}`).join("; ");
        throw new LLMQuotaError(this.name, 0, true, `All LLM models are unavailable (${reasons}).`);
      }

      const ready = active.filter((s) => s.coolUntil <= this.now());
      if (!ready.length) {
        const soonest = Math.min(...active.map((s) => s.coolUntil));
        const ms = Math.max(0, soonest - this.now());
        if (waited + ms > maxWait) {
          throw new LLMQuotaError(this.name, ms, false, `All LLM providers are rate-limited; next one frees up in ${Math.round(ms / 1000)}s.`);
        }
        this.opts.onEvent?.(`All providers rate-limited; waiting ${Math.round(ms / 1000)}s…`);
        await wait(ms);
        waited += ms;
        continue;
      }

      for (const slot of ready) {
        // A sibling model's auth failure may have disabled this slot during this pass.
        if (slot.disabled || slot.coolUntil > this.now()) continue;
        try {
          const result = await slot.provider.generateStructured(req);
          this.lastServedBy = slot.provider.lastServedBy ?? slot.provider.name;
          return result;
        } catch (e) {
          const name = slot.provider.name;
          if (e instanceof LLMQuotaError) {
            if (e.daily) {
              slot.disabled = "daily quota exhausted";
              this.persist(slot, { until: this.now() + (e.retryAfterMs > 0 ? e.retryAfterMs : (this.opts.dailyCooldownMs ?? 3_600_000)), reason: "daily" });
              this.opts.onEvent?.(`${name} daily quota exhausted; switching to ${this.nextName(slot)}.`);
            } else {
              slot.coolUntil = this.now() + Math.max(e.retryAfterMs, 1000);
              this.persist(slot, { until: slot.coolUntil, reason: "rate" });
              this.opts.onEvent?.(`${name} rate-limited for ${Math.round(e.retryAfterMs / 1000)}s; switching to ${this.nextName(slot)}.`);
            }
          } else if (e instanceof LLMModelError) {
            slot.disabled = "model not available";
            this.persist(slot, { until: this.now() + 24 * 3_600_000, reason: "model" });
            this.opts.onEvent?.(`${name} not available (${e.message.slice(0, 120)}); skipping it.`);
          } else if (e instanceof LLMAuthError) {
            // Models of one provider share the key: disable all of them.
            const key = slot.provider.providerKey ?? name;
            const siblings = this.slots.filter((s) => (s.provider.providerKey ?? s.provider.name) === key && !s.disabled);
            siblings.forEach((s) => (s.disabled = "authentication failed (check the API key)"));
            this.opts.onEvent?.(`${key} rejected the API key; disabling ${siblings.length} ${key} model(s) for this run.`);
          } else if (e instanceof LLMUnavailableError) {
            slot.coolUntil = this.now() + 30_000;
            this.persist(slot, { until: slot.coolUntil, reason: "unavailable" });
            this.opts.onEvent?.(`${name} unavailable; switching to ${this.nextName(slot)}.`);
          } else {
            throw e; // validation/bad-request errors are not a provider problem
          }
        }
      }
      // Every ready provider failed: loop again to wait for a cooled one or report all-disabled.
    }
  }
}
