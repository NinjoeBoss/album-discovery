-- Checked song lists (Nov 30, 2026).
-- apple_id: Apple's id for the exact edition a member tapped in album search when adding the album.
-- The song list is read from that edition and only saved if its title, artist and song count check out
-- (lookups.ts checkedTracks). Null for albums typed in by hand and for albums added before this.
alter table club.albums add column if not exists apple_id bigint;

-- Swimming (Mac Miller) had the wrong song list: the old lookup accepted any Apple release whose title
-- started with the album's, which can pick up "Swimming In Circles" (the Swimming + Circles box set).
-- Set to the real 13 songs (Warner, Aug 3 2018; Apple album 1408996052) and remember that edition.
update club.albums set tracks = '[
  "Come Back to Earth", "Hurt Feelings", "What''s the Use?", "Perfecto", "Self Care", "Wings",
  "Ladders", "Small Worlds", "Conversation, Pt. 1", "Dunno", "Jet Fuel", "2009", "So It Goes"
]'::jsonb, apple_id = 1408996052
 where lower(trim(album)) = 'swimming' and lower(artist) like '%mac miller%';

delete from club.kv where key like 'trackcheck|%';
