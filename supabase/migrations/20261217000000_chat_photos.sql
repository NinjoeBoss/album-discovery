-- Photos in the club chat (Dec 3, 2026).
-- A private Storage bucket: no policies, so the public key can't list, read or upload anything.
-- The api function hands a member a one time upload link, then shows photos through short lived
-- signed links. Phones shrink every photo to a JPEG before sending, so 5 MB is plenty.
-- Guarded so the throwaway Postgres used by the tests (no storage schema) skips it.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('club-photos', 'club-photos', false, 5242880, array['image/jpeg'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;
