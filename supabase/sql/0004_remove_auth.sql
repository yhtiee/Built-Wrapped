-- Remove sign-in: wraps become keyed by (login, year) and public, and the stored GitHub OAuth tokens go.
-- For a database set up before this change: run this file, then re-run 0001_github_wrap.sql (which
-- installs the new RPCs and grants). On a fresh database it does nothing harmful. Idempotent.

-- The OAuth-era RPCs (0003's gw_delete_my_data included).
drop function if exists public.gw_my_wrap(int);
drop function if exists public.gw_set_published(int, boolean);
drop function if exists public.gw_delete_my_data();
drop function if exists public.gw_enqueue_wrap(int, boolean);
drop policy if exists "owner reads own wraps" on "github-wrap".wraps;

-- One wrap per login and year from now on: if several accounts built one for the same login, keep the newest.
delete from "github-wrap".wraps w
  using "github-wrap".wraps newer
  where w.login = newer.login and w.year = newer.year and (w.updated_at, w.id) < (newer.updated_at, newer.id);

alter table "github-wrap".wraps drop column if exists user_id; -- also drops unique (user_id, year)
alter table "github-wrap".wraps drop column if exists published;
drop index if exists "github-wrap".wraps_login_year;
create unique index if not exists wraps_login_year_key on "github-wrap".wraps (login, year);

-- Encrypted GitHub tokens and profiles of signed-in users: no longer used.
drop table if exists "github-wrap".github_tokens;
drop table if exists "github-wrap".profiles;
