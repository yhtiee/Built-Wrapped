-- GitHub Wrapped: everything lives in the "github-wrap" schema of the shared project, plus a few
-- public.gw_* RPCs for the web app (so the schema never has to be exposed to the Data API).
-- Applied with `supabase db query --remote=<ref> -f` (not `db push`: the project's migration history
-- belongs to another app). Idempotent: safe to re-run.

create extension if not exists pgmq;

create schema if not exists "github-wrap";
revoke all on schema "github-wrap" from public, anon;
-- Signed-in users need schema usage only for Realtime on their own wrap row (RLS-checked).
grant usage on schema "github-wrap" to authenticated;

-- ---------------------------------------------------------------------------
-- Tables

create table if not exists "github-wrap".profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  github_id bigint not null unique,
  login extensions.citext not null unique,
  name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Encrypted (AES-GCM) GitHub OAuth tokens. Only the Edge Functions (direct DB connection) read these.
create table if not exists "github-wrap".github_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  ciphertext text not null,
  iv text not null,
  updated_at timestamptz not null default now()
);

-- One wrap per user and year. Kept small: it's in the Realtime publication and every update is broadcast.
create table if not exists "github-wrap".wraps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  login extensions.citext not null,
  year int not null,
  run_id uuid not null default gen_random_uuid(),
  status text not null default 'queued' check (
    status in ('queued', 'discovering', 'reading', 'summarizing', 'synthesizing', 'products', 'narrating', 'ready', 'failed')
  ),
  progress jsonb not null default '{}'::jsonb,
  error text,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (user_id, year)
);
create index if not exists wraps_login_year on "github-wrap".wraps (login, year);

-- The heavy parts of a wrap: pipeline scratch state and the final result.
create table if not exists "github-wrap".wrap_data (
  wrap_id uuid primary key references "github-wrap".wraps (id) on delete cascade,
  state jsonb,
  result jsonb,
  updated_at timestamptz not null default now()
);

-- Work units between steps. llm_input holds code excerpts and is cleared when the wrap finishes.
create table if not exists "github-wrap".work_units (
  wrap_id uuid not null references "github-wrap".wraps (id) on delete cascade,
  unit_id text not null,
  seq bigint generated always as identity,
  unit jsonb not null,
  prefilter jsonb not null,
  llm_input text,
  input_hash text,
  summary jsonb,
  attempts int not null default 0,
  primary key (wrap_id, unit_id)
);
create index if not exists work_units_order on "github-wrap".work_units (wrap_id, seq);

-- LLM result cache shared by all users (keys are hashes of the exact prompt).
create table if not exists "github-wrap".kv_cache (
  key text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);

-- Model cooldowns shared by every worker run (quota, rate limits, unavailable models).
create table if not exists "github-wrap".llm_model_state (
  model text primary key,
  until timestamptz not null,
  reason text not null,
  updated_at timestamptz not null default now()
);

-- Private settings: the worker secret (generated here, never leaves the database) and the worker URL.
create table if not exists "github-wrap".app_config (
  key text primary key,
  value text not null
);

-- One worker at a time: the free-tier LLM limits are global, so parallel workers only collide.
create table if not exists "github-wrap".worker_lease (
  id int primary key default 1 check (id = 1),
  until timestamptz not null default 'epoch',
  holder text
);

-- Fixed-window rate limits (e.g. the public username preview).
create table if not exists "github-wrap".rate_limits (
  key text primary key,
  window_start timestamptz not null,
  hits int not null
);

insert into "github-wrap".worker_lease (id) values (1) on conflict do nothing;
insert into "github-wrap".app_config (key, value)
values ('worker_secret', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Access: RLS everywhere; only the owner may read their wrap row (for Realtime). Everything else goes
-- through the definer RPCs below or the Edge Functions' direct connection.

do $$
declare t text;
begin
  foreach t in array array['profiles','github_tokens','wraps','wrap_data','work_units','kv_cache','llm_model_state','app_config','worker_lease','rate_limits'] loop
    execute format('alter table "github-wrap".%I enable row level security', t);
    execute format('revoke all on "github-wrap".%I from public, anon, authenticated', t);
  end loop;
end $$;

grant select (id, user_id, login, year, status, progress, error, published, updated_at, finished_at)
  on "github-wrap".wraps to authenticated;
drop policy if exists "owner reads own wraps" on "github-wrap".wraps;
create policy "owner reads own wraps" on "github-wrap".wraps
  for select to authenticated using (user_id = (select auth.uid()));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'github-wrap' and tablename = 'wraps'
  ) then
    alter publication supabase_realtime add table "github-wrap".wraps;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Queue + worker trigger

select pgmq.create('gw_wrap_jobs')
where not exists (select 1 from pgmq.list_queues() where queue_name = 'gw_wrap_jobs');

-- Call the worker if there's a job it can take now and no worker is running.
create or replace function "github-wrap".kick_worker()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from pgmq.q_gw_wrap_jobs where vt <= now()) then return; end if;
  if exists (select 1 from "github-wrap".worker_lease where until > now()) then return; end if;
  select value into v_url from "github-wrap".app_config where key = 'worker_url';
  select value into v_secret from "github-wrap".app_config where key = 'worker_secret';
  if v_url is null then return; end if;
  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-secret', v_secret),
    timeout_milliseconds := 5000
  );
end $$;
revoke all on function "github-wrap".kick_worker() from public, anon, authenticated;

select cron.unschedule('gw-wrap-worker') where exists (select 1 from cron.job where jobname = 'gw-wrap-worker');
select cron.schedule('gw-wrap-worker', '10 seconds', $$select "github-wrap".kick_worker()$$);

-- ---------------------------------------------------------------------------
-- RPCs for the web app (public schema, gw_ prefix, security definer)

-- Start (or restart) the signed-in user's wrap for a year. Returns the wrap id.
create or replace function public.gw_enqueue_wrap(p_year int, p_force boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_login extensions.citext;
  v_wrap "github-wrap".wraps;
  v_run uuid := gen_random_uuid();
begin
  if v_uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if p_year < 2008 or p_year > extract(year from now())::int then raise exception 'Invalid year' using errcode = '22023'; end if;
  select login into v_login from "github-wrap".profiles where user_id = v_uid;
  if v_login is null or not exists (select 1 from "github-wrap".github_tokens where user_id = v_uid) then
    raise exception 'Connect GitHub first' using errcode = 'P0001';
  end if;

  select * into v_wrap from "github-wrap".wraps where user_id = v_uid and year = p_year for update;
  if found then
    -- Already running (and not stuck): keep it. Already done: keep it unless forced.
    if v_wrap.status not in ('ready', 'failed') and v_wrap.updated_at > now() - interval '15 minutes' then return v_wrap.id; end if;
    if v_wrap.status = 'ready' and not p_force then return v_wrap.id; end if;
    -- Rate limit re-runs.
    if v_wrap.status = 'ready' and v_wrap.finished_at > now() - interval '10 minutes' then return v_wrap.id; end if;
    update "github-wrap".wraps
      set run_id = v_run, status = 'queued', login = v_login, error = null, updated_at = now(), finished_at = null,
          progress = jsonb_build_object('stage', 'queued', 'message', 'Waiting for a worker…')
      where id = v_wrap.id;
    delete from "github-wrap".work_units where wrap_id = v_wrap.id;
    update "github-wrap".wrap_data set state = null, updated_at = now() where wrap_id = v_wrap.id;
  else
    insert into "github-wrap".wraps (user_id, login, year, run_id, progress)
      values (v_uid, v_login, p_year, v_run, jsonb_build_object('stage', 'queued', 'message', 'Waiting for a worker…'))
      returning * into v_wrap;
    insert into "github-wrap".wrap_data (wrap_id) values (v_wrap.id);
  end if;

  perform pgmq.send('gw_wrap_jobs', jsonb_build_object('wrapId', v_wrap.id, 'runId', v_run, 'step', 'discover'));
  perform "github-wrap".kick_worker();
  return v_wrap.id;
end $$;

-- The signed-in user's wrap for a year (status only), or null.
create or replace function public.gw_my_wrap(p_year int)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', w.id, 'login', w.login, 'year', w.year, 'status', w.status, 'progress', w.progress,
    'error', w.error, 'published', w.published, 'updatedAt', w.updated_at, 'finishedAt', w.finished_at,
    'hasResult', d.result is not null
  )
  from "github-wrap".wraps w left join "github-wrap".wrap_data d on d.wrap_id = w.id
  where w.user_id = auth.uid() and w.year = p_year;
$$;

-- A wrap by login and year: anyone if published, otherwise only its owner.
create or replace function public.gw_get_wrap(p_login text, p_year int)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', w.id, 'login', w.login, 'year', w.year, 'status', w.status, 'published', w.published,
    'isOwner', w.user_id is not distinct from auth.uid(), 'finishedAt', w.finished_at, 'result', d.result
  )
  from "github-wrap".wraps w join "github-wrap".wrap_data d on d.wrap_id = w.id
  where w.login = p_login::extensions.citext and w.year = p_year and d.result is not null
    and (w.published or w.user_id = auth.uid());
$$;

create or replace function public.gw_set_published(p_year int, p_published boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update "github-wrap".wraps set published = p_published, updated_at = now()
    where user_id = auth.uid() and year = p_year and status = 'ready';
  return found;
end $$;

revoke all on function public.gw_enqueue_wrap(int, boolean) from public, anon;
revoke all on function public.gw_my_wrap(int) from public, anon;
revoke all on function public.gw_set_published(int, boolean) from public, anon;
revoke all on function public.gw_get_wrap(text, int) from public;
grant execute on function public.gw_enqueue_wrap(int, boolean) to authenticated;
grant execute on function public.gw_my_wrap(int) to authenticated;
grant execute on function public.gw_set_published(int, boolean) to authenticated;
grant execute on function public.gw_get_wrap(text, int) to anon, authenticated;
