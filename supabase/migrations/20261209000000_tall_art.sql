-- Our own tall covers (Dec 4, 2026): every album gets a tall (3:4) version of its cover made by the Motion covers
-- workflow (motion.py tall_filter), so the album popup looks the same for every album, not only the ones Apple made a
-- tall motion cut for.
--   tall_art     = address of our tall JPEG
--   tall_art_src = the cover it was made from; when the cover changes (new pick, found later, edited) the two no longer
--                  match, the app ignores tall_art and the workflow makes a new one
-- Albums with a square clip but no usable tall cut now get our tall version of the clip in motion_tall: look them up again.
alter table club.albums add column if not exists tall_art text;
alter table club.albums add column if not exists tall_art_src text;
update club.albums set motion_tall = null where motion is not null and motion <> '' and motion_tall = '';
