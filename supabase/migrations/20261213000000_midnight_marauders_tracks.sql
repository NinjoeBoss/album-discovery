-- Midnight Marauders (A Tribe Called Quest) showed the wrong song list (reported Dec 10, 2026).
-- Apple's album index doesn't return this album, so the lookup could only land on another release
-- that shares the title (instrumentals, a tribute, or whatever the fallback found).
-- Set to the real 14 songs (Jive, Nov 9 1993; Apple album 265670545, checked against Apple Music,
-- MusicBrainz and retail listings) and remember that edition. The old list is kept in kv for the record.
insert into club.kv (key, value)
select 'trackfix|' || id, jsonb_build_object('album', album, 'old', tracks, 'old_apple_id', apple_id, 'at', now())
  from club.albums
 where lower(trim(album)) = 'midnight marauders' and lower(artist) like '%tribe called quest%'
on conflict (key) do nothing;

update club.albums set tracks = '[
  "Midnight Marauders Tour Guide", "Steve Biko (Stir It Up)", "Award Tour", "8 Million Stories",
  "Sucka Nigga", "Midnight", "We Can Get Down", "Electric Relaxation", "Clap Your Hands", "Oh My God",
  "Keep It Rollin''", "The Chase, Part II", "Lyrics to Go", "God Lives Through"
]'::jsonb, apple_id = 265670545
 where lower(trim(album)) = 'midnight marauders' and lower(artist) like '%tribe called quest%';

delete from club.kv where key like 'trackcheck|%';
