-- Tall motion art (Dec 4, 2026): Apple Music's album page plays a taller (about 3:4) cut of the motion art, so the
-- subject sits lower and the art fills more of the screen. The Motion covers workflow now saves that clip too.
--   motion_tall = address of the tall clip; '' = Apple has only the square one (or none); null = not checked yet
-- Albums that already have a square clip get looked up again for the tall one. Changing or removing an album clears it.
alter table club.albums add column if not exists motion_tall text;
