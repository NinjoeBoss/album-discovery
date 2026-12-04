-- Tall motion art, checked for zoom (Dec 4, 2026): some of Apple's tall cuts are the middle of the art blown up
-- (Spooky: 1.8x), which looks zoomed in next to every other album. The Motion covers workflow now keeps a tall cut only
-- when it shows the art at the same size as the square one (motion.py tall_ok). Look the existing ones up again.
update club.albums set motion_tall = null where motion is not null and motion <> '';
