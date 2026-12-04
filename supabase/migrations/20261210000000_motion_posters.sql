-- Motion posters and the stretch fix (Dec 4, 2026). Our own tall clips came out with a 40:1 pixel shape, so phones
-- stretched them sideways (motion.py tall_filter now ends with setsar=1). Every clip now also gets a poster (its first
-- frame, same name .jpg) that the app shows the moment an album opens. Redo every live album: clips, tall clips, posters.
update club.albums set motion_tall = null where motion is not null and motion <> '';
