-- Top 4 (Dec 1, 2026): each member's four favorite albums of all time, shown on their
-- profile like Letterboxd's four favorite films. Any album counts, not only club picks.
-- An ordered JSON list of up to 4 { album, artist, year, cover }; the api checks every field.
alter table club.members add column if not exists favorites jsonb not null default '[]'::jsonb;
