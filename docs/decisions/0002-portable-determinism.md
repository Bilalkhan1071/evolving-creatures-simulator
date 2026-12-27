# 2. Same result in every browser

**Decision.** The simulation uses its own `sin`, `cos`, `exp`, and `tanh`, a seeded generator (sfc32), and a separate random stream for each purpose. A lint rule rejects `Math.random`, `Math.sin`, and similar calls inside `src/sim`.

**Why.** JavaScript lets each engine approximate functions like `Math.sin` differently. One differing bit grows until two worlds have nothing in common, so a shared link or a replay could show a different run in Safari than in Chrome. Addition, multiplication, division, and square root are fixed exactly by IEEE 754, so functions built from them agree everywhere.

Separate streams matter for the experiment. With one shared stream, an extra random draw in one condition would change everything after it.

**How it is checked.** A test compares a 3,600-tick run with a recorded fingerprint of the full state. The production build gave the same fingerprint in Chromium, Firefox, and WebKit.

**Rejected.**
- *Recording positions for replays:* large files, and visitors would watch a recording rather than the real simulation.
- *Fixed-point arithmetic:* also portable, but harder to read.
