-- Album themes (Dec 4, 2026): each member can color the app from an album cover.
-- { week: bool, album: { album, artist, year, cover } | null }
--   week  = follow this week's club pick (changes every Thursday)
--   album = an album the member chose themselves; when set it wins over week
-- Null means the club's usual purple. Saved to the account so it follows the member to every device.
alter table club.members add column if not exists theme jsonb;
