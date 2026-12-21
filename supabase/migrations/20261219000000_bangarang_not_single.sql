-- Nathan's pick Bangarang (Skrillex) was saved as the one song single (reported Dec 19, 2026).
-- Point it at the full release: Apple album 491596645, Dec 23 2011, 8 songs (checked against Apple Music,
-- Shazam and Wikipedia). What was saved before is kept in kv for the record.
insert into club.kv (key, value)
select 'trackfix|' || id, jsonb_build_object('album', album, 'old', tracks, 'old_apple_id', apple_id, 'old_apple', apple,
                                             'old_spotify', spotify, 'old_cover', cover, 'at', now())
  from club.albums
 where lower(album) like 'bangarang%' and lower(artist) like '%skrillex%'
on conflict (key) do nothing;

-- Shown in the deploy log: what the fix found, and any other saved album short enough to be a single.
do $$
declare r record;
begin
  for r in select id, album, artist, apple_id, apple, spotify, jsonb_array_length(tracks) n from club.albums
            where album is not null and ((lower(album) like 'bangarang%' and lower(artist) like '%skrillex%')
               or (jsonb_typeof(tracks) = 'array' and jsonb_array_length(tracks) between 1 and 3)) loop
    raise notice 'singles check: % % by %, % songs, apple id %, %, %', r.id, r.album, r.artist, r.n, r.apple_id, r.apple, r.spotify;
  end loop;
end $$;

-- The cover and Spotify link are looked up again by the new server code. Hold that off for a few minutes,
-- so the old code can't fill the single back in while the new one is still being deployed.
insert into club.kv (key, value, expires)
select 'miss|' || c || '|' || a.id, 'true'::jsonb, now() + interval '4 minutes'
  from club.albums a, unnest(array['cover', 'spotify']) c
 where lower(a.album) like 'bangarang%' and lower(a.artist) like '%skrillex%'
on conflict (key) do update set value = excluded.value, expires = excluded.expires;

-- Saved song links may open the single.
delete from club.kv k using club.albums a, unnest(array['spotify', 'apple']) p, unnest(array[
  'Bangarang', 'Bangarang (feat. Sirah)']) song
 where lower(a.album) like 'bangarang%' and lower(a.artist) like '%skrillex%'
   and k.key = 'song|' || p || '|' || left(encode(sha256(convert_to(lower(a.album || '|' || a.artist || '|' || song), 'UTF8')), 'hex'), 32);

delete from club.kv where key in (
  select 'trackcheck|' || id from club.albums where lower(album) like 'bangarang%' and lower(artist) like '%skrillex%');

update club.albums set album = 'Bangarang', artist = 'Skrillex', year = '2011', apple_id = 491596645,
  apple = 'https://music.apple.com/us/album/bangarang-ep/491596645', spotify = null, cover = null,
  tracks = '["Right In", "Bangarang (feat. Sirah)", "Breakn'' a Sweat", "The Devil''s Den", "Right On Time",
             "Kyoto (feat. Sirah)", "Summit (feat. Ellie Goulding)", "Skrillex Orchestral Suite by Varien (Bonus Track)"]'::jsonb,
  motion = null, motion_tall = null, art_tall = null, motion_checked = null
 where lower(album) like 'bangarang%' and lower(artist) like '%skrillex%';
