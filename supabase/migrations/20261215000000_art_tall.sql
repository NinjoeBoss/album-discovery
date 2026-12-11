-- Still tall art (Dec 11, 2026). Albums with no motion art can still have Apple's tall still album page picture
-- (editorialArtwork.staticDetailTall, Continuum). motion.py saves it lined up like the live covers:
--   art_tall = address of our 960x1280 JPEG; '' = Apple has none (or the album is live); null = not checked yet
-- Every album without motion art is null now, so the next Motion covers run checks all of them.
alter table club.albums add column if not exists art_tall text;
