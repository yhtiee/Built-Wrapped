// Queue worker: takes jobs from pgmq "gw_wrap_jobs" and runs one pipeline step per job.
// Called by pg_cron (every 10s, only when a job is due) and by gw_enqueue_wrap, with the
// x-worker-secret header that only the database knows. Deploy with --no-verify-jwt.

import postgres from "postgres";
import { GitHubClient, GitHubError, GitHubRateLimitError } from "../_shared/github/client.ts";
import { createLLM } from "../_shared/llm/factory.ts";
import { LLMAuthError, LLMQuotaError } from "../_shared/llm/provider.ts";
import { runStep } from "../_shared/steps.ts";
import { initialState, type Job } from "../_shared/store.ts";
import { PgKVCache, PgModelState, PgWrapStore, type Sql } from "../_shared/pg.ts";
import { importKey, open } from "../_shared/crypto.ts";
import { safeEqual, stripPrefix } from "../_shared/edge.ts";

const QUEUE = "gw_wrap_jobs";
/** Stop picking up new steps after this long (Edge wall clock is ~150s). */
const BUDGET_MS = 75_000;
/** A message seen this often has failed repeatedly: give up on the wrap. */
const MAX_READS = 5;
const VT_SECONDS = 180;

interface Message {
  msg_id: number;
  read_ct: number;
  message: Job & { wrapId: string; runId: string };
}

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2, idle_timeout: 20 }) as unknown as Sql &
  ReturnType<typeof postgres>;

Deno.serve(async (req) => {
  const [cfg] = await sql<{ value: string }>`select value from "github-wrap".app_config where key = 'worker_secret'`;
  if (!cfg || !safeEqual(req.headers.get("x-worker-secret") ?? "", cfg.value)) return new Response("forbidden", { status: 403 });

  const holder = crypto.randomUUID();
  const [lease] = await sql`
    update "github-wrap".worker_lease set until = now() + interval '150 seconds', holder = ${holder}
    where id = 1 and until < now() returning id`;
  if (!lease) return Response.json({ busy: true });

  const started = Date.now();
  let processed = 0;
  try {
    while (Date.now() - started < BUDGET_MS) {
      const [msg] = await sql<Message>`select msg_id, read_ct, message from pgmq.read(${QUEUE}, ${VT_SECONDS}, 1)`;
      if (!msg) break;
      await handle(msg);
      processed++;
    }
  } finally {
    await sql`update "github-wrap".worker_lease set until = now() where id = 1 and holder = ${holder}`;
  }
  // More due work? Hand over to a fresh invocation instead of waiting for the next cron tick.
  if (processed) await sql`select "github-wrap".kick_worker()`.catch(() => {});
  return Response.json({ processed, ms: Date.now() - started });
});

async function handle(msg: Message) {
  const job = msg.message;
  const [wrap] = await sql<{ user_id: string; login: string; year: number; run_id: string; status: string }>`
    select user_id, login, year, run_id, status from "github-wrap".wraps where id = ${job.wrapId}`;
  // Superseded by a newer run, deleted, or already finished.
  if (!wrap || wrap.run_id !== job.runId || wrap.status === "ready" || wrap.status === "failed") {
    await sql`select pgmq.delete(${QUEUE}, ${msg.msg_id}::bigint)`;
    return;
  }
  if (msg.read_ct > MAX_READS) {
    await fail(job, "This wrap kept failing at the same step. Please try again later.");
    await sql`select pgmq.archive(${QUEUE}, ${msg.msg_id}::bigint)`;
    return;
  }

  try {
    const token = await githubToken(wrap.user_id);
    if (!token) {
      await fail(job, "Your GitHub connection is missing. Sign in with GitHub again.");
      await sql`select pgmq.delete(${QUEUE}, ${msg.msg_id}::bigint)`;
      return;
    }
    const gh = new GitHubClient({ token, userAgent: "github-wrap-worker", maxWaitMs: 20_000 });
    const llm = createLLM(stripPrefix(Deno.env.toObject()), undefined, (m) => console.log(`[llm] ${m}`), {
      maxWaitMs: 20_000,
      state: new PgModelState(sql),
    });
    const store = new PgWrapStore(sql, job.wrapId, job.runId, () => initialState(wrap.login, wrap.year));
    const { wrapId, runId, ...step } = job;

    const res = await runStep({ gh, llm, store, cache: new PgKVCache(sql) }, step);
    if (res.next) {
      const delay = Math.ceil((res.delayMs ?? 0) / 1000);
      await sql`select pgmq.send(${QUEUE}, ${JSON.stringify({ ...res.next, wrapId, runId })}::text::jsonb, ${delay}::int)`;
    }
    await sql`select pgmq.delete(${QUEUE}, ${msg.msg_id}::bigint)`;
  } catch (e) {
    console.error(`[worker] ${job.wrapId} ${job.step}:${job.cursor ?? ""}`, e);
    if (e instanceof LLMQuotaError && e.daily) {
      await fail(job, "The AI models have used up today's free quota. Try again tomorrow; finished work is kept.");
      await sql`select pgmq.delete(${QUEUE}, ${msg.msg_id}::bigint)`;
    } else if (e instanceof LLMAuthError) {
      await fail(job, "The AI service rejected our credentials. We're on it; please try again later.");
      await sql`select pgmq.delete(${QUEUE}, ${msg.msg_id}::bigint)`;
    } else if (e instanceof GitHubRateLimitError) {
      await sql`select pgmq.set_vt(${QUEUE}, ${msg.msg_id}::bigint, ${Math.ceil(e.retryAfterMs / 1000)}::int)`;
    } else if (e instanceof GitHubError && e.status === 401) {
      await fail(job, "GitHub no longer accepts your sign-in. Sign in with GitHub again.");
      await sql`select pgmq.delete(${QUEUE}, ${msg.msg_id}::bigint)`;
    } else {
      // Retry soon; after MAX_READS attempts the wrap is failed above.
      await sql`select pgmq.set_vt(${QUEUE}, ${msg.msg_id}::bigint, 30)`;
    }
  }
}

async function githubToken(userId: string): Promise<string | null> {
  const [row] = await sql<{ ciphertext: string; iv: string }>`
    select ciphertext, iv from "github-wrap".github_tokens where user_id = ${userId}`;
  if (!row) return null;
  const key = await importKey(Deno.env.get("GW_TOKEN_ENCRYPTION_KEY") ?? "");
  return open(key, row, userId);
}

async function fail(job: { wrapId: string; runId: string }, error: string) {
  await sql`
    update "github-wrap".wraps set status = 'failed', error = ${error}, updated_at = now()
    where id = ${job.wrapId} and run_id = ${job.runId}`;
}
