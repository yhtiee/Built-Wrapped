-- Let a signed-in user delete everything Built stored about them. The auth user itself is left alone:
-- the auth table is shared with another app in this project and the same person may use it.
create or replace function public.gw_delete_my_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  -- Queued jobs for these wraps are dropped by the worker (wrap no longer exists).
  delete from "github-wrap".wraps where user_id = v_uid; -- cascades to wrap_data and work_units
  delete from "github-wrap".github_tokens where user_id = v_uid;
  delete from "github-wrap".profiles where user_id = v_uid;
end $$;

revoke all on function public.gw_delete_my_data() from public, anon;
grant execute on function public.gw_delete_my_data() to authenticated;
