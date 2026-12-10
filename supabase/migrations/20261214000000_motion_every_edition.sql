-- Live art from any edition (Dec 10, 2026). Continuum has motion art on Apple Music, but not on the edition saved in
-- the app, so the motion job marked it "none". motion.py now also checks the album's other editions.
-- Check every album marked "none" again right away instead of waiting for the weekly recheck.
update club.albums set motion = null, motion_tall = null, motion_checked = null where motion = '';
