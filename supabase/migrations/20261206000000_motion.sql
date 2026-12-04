-- Moving covers (Dec 4, 2026): Apple Music's own motion artwork for each album.
-- The "Motion covers" workflow (.github/workflows/motion-covers.yml, script supabase/scripts/motion.py,
-- adapted from bunnykek's Fetcher) asks Apple for the album's square motion clip, saves it as an MP4 in the
-- public Storage bucket "motion" and puts its address here.
--   motion         = address of the clip; '' = Apple has none for this album (checked again weekly); null = not checked yet
--   motion_checked = when it was last looked up
-- Changing or removing an album clears both, so the new album gets looked up.
alter table club.albums add column if not exists motion text;
alter table club.albums add column if not exists motion_checked timestamptz;
