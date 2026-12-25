# Night Shift (working title)

A top-down horror game about the worst job in the world. You're the Company's newest hire, sent
down into a run-down underground facility every night to fix the broken elevator before 6 AM.

- **Find parts** from your work order (START shows it, plus a map of the rooms you've seen).
  Small parts go in your bag (6 slots). Heavy parts take both hands and slow you down, one at a time.
- **Flashlight:** Y on a controller, F on a keyboard, or LIGHT switches it off to save battery.
  The Weeper eats batteries even when it's off, so a battery dropping in the dark means it's close.
  Its eyes shine in the dark, it sniffles when it spots you, and you can hear which side it's on.
- **Three floors down:** B1 offices, B2 labs, B3 containment. The facility is rebuilt
  differently every shift.
- **Rotten floors** creak, then give way if you walk on them normally or carry something heavy.
  Hold B to tiptoe. Holes are shortcuts, and you can drop parts down them.
- **The clock** runs from 12 AM to 6 AM (about 9 real minutes). Don't be late.
- **Anomalies** each have a rule, and you learn it from classified files you find. The first
  (test) one is the Weeper: it hates light, eats batteries, and cried once.

**First-person test:** add `?fp` to the address to play the same shift in first person, PS1-style
(`js/fp.js`, using three.js from `lib/`). On a tablet: the left stick walks, the right stick looks
around (up and down too), RUN toggles running. SETUP changes the picture size, button size and
see-through, and lets you drag every button wherever you like (saved on that device).

Plain HTML and JavaScript, no build step. To test locally: `node serve.js`, then open
http://localhost:8645 (add `?dev` for the test helpers in `tools/dev.js`).
