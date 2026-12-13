-- Where cron and gw_enqueue_wrap send worker pings (not a secret). Project: oya ai (dwtazfxmkytxglbquqca).
insert into "github-wrap".app_config (key, value)
values ('worker_url', 'https://dwtazfxmkytxglbquqca.supabase.co/functions/v1/gw-wrap-worker')
on conflict (key) do update set value = excluded.value;
