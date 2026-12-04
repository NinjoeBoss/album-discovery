-- Our own tall clips (Dec 4, 2026): albums with a square motion clip but no usable tall cut (none, or Apple's is zoomed
-- in) now get a tall version of the square clip made by the Motion covers workflow (motion.py tall_filter), so every
-- live album fills the top of the album popup the same way. Look those albums up again.
update club.albums set motion_tall = null where motion is not null and motion <> '' and motion_tall = '';
