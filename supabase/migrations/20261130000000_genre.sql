-- Genre tags (Nov 30, 2026): one genre per album from Apple's listing, tidied into the
-- club's buckets (lookups.ts tidyGenre). Null = not looked up yet; the api fills it in
-- a few albums at a time on normal loads, the same way it fills covers and tracklists.
alter table club.albums add column if not exists genre text;
