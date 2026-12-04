-- Line up Apple's tall cuts (Dec 4, 2026). Some of Apple's tall motion cuts put the art higher in the frame, with more
-- picture under it, or aren't exactly 3:4, so in the album popup their art sat offset from our own tall clips (art on
-- the bottom edge). motion.py now cuts them so the art sits on the bottom edge at exactly 960x1280 and saves them as
-- {id}-{appleId}-fit.mp4. Redo the albums that use Apple's tall cut.
update club.albums set motion_tall = null where motion_tall like '%-tall.mp4';
