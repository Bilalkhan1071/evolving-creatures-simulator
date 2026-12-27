# 9. Scripted predators

> Some numbers here changed later. See [decision 11](0011-a-fair-world.md) for the current world.

**Decision.** Predators chase the nearest creature they can see and patrol when they see none. After a catch they rest for 2 seconds. They have a fixed body, never starve, and never die.

**Two ways to escape.** A predator's top speed is 110, a little above the average creature's, and it turns at 2.4 radians per second against a creature's 3.5. Prey can evolve to outrun it, at a high energy cost, or to out-turn it, which takes timing. If only one were possible, the experiment would have a single possible answer.

**Prey sense predators in every direction.** They see food and land only ahead, but predators all around, in seven slices of 51 degrees. If a chase from behind were invisible, running faster would be the only defence. Land still blocks the view.

**The script sees only what a brain could.** It reads the same kind of rays that evolving predators will get: prey, walls, and its own speed. When predators get brains, the two kinds will differ only in how they use what they see.

**Fitness does not change.** A caught creature stops eating, and that is punishment enough.

**Rejected.**
- *Predators that starve or multiply:* their number would drift, and conditions would no longer be comparable.
- *No rest after a catch:* one predator in a crowd could clear it in seconds, which rewards luck.

**Baseline.** The hand-wired prey brain now steers away from predators too, so that evolution has a fair opponent.
