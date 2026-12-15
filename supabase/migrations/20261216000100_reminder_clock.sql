-- Reminder clock (Dec 15, 2026).
--
-- GitHub's scheduled runs of push-reminders.yml were landing 12 to 22 hours late, so the
-- Tuesday reminders arrived Wednesday and the Thursday morning run (which only sent on a
-- Thursday) ran on Friday and skipped New Album Thursday. Now the database calls the api's
-- pushCron itself every 15 minutes with pg_cron + pg_net; the api works out from the Pacific
-- day and hour what is due and never sends a note twice. push-reminders.yml stays as a backup.
--
-- The call carries a random token kept in club.kv (never leaves the database except in that
-- call). Where pg_cron or pg_net isn't available (the throwaway Postgres the deploy tests
-- use), only the token is made and the clock is skipped.

insert into club.kv (key, value)
values ('crontoken', to_jsonb(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')))
on conflict (key) do nothing;

do $outer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron or pg_net is not available here, so the reminder clock was skipped.';
    return;
  end if;

  create extension if not exists pg_cron with schema pg_catalog;
  create extension if not exists pg_net with schema extensions;

  -- cron.schedule with an existing name replaces that job, so running this again is harmless.
  perform cron.schedule('club-reminders', '*/15 * * * *', $job$
    select net.http_post(
      url := 'https://lhkaypazgkithnriwxpv.supabase.co/functions/v1/api',
      body := jsonb_build_object('action', 'pushCron', 'args',
                jsonb_build_array((select value #>> '{}' from club.kv where key = 'crontoken'))),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 30000
    );
  $job$);
end
$outer$;
