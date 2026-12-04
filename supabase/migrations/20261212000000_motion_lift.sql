-- Live art placed album by album (Dec 4, 2026). motion.py now lifts the art in the tall clip when what catches the eye
-- sits low in it (Folklore's figure at the bottom of the woods was under the popup's title), up to 15% of the height.
-- Redo every live album's tall clip.
update club.albums set motion_tall = null where motion is not null and motion <> '';
