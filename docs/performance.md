# Performance log

Targets: 500 creatures at 60 fps on a laptop, 150 at 30 fps on a phone.

## Milestone 1: movement, collisions, and food only

MacBook with Apple M1 Pro, Node 20.10, `npm run bench`:

| Creatures | Per tick | Ticks per second |
|---|---|---|
| 150 | 0.038 ms | 26,264 |
| 500 | 0.090 ms | 11,093 |
| 1,000 | 0.186 ms | 5,375 |

Same laptop, headless Chrome, 1440 × 900 at 2x, 500 creatures, 475 frames: median frame 16.7 ms, 99th percentile 16.8 ms, which is 60 fps.

## Milestone 2: vision and brains added

Same laptop, `npm run bench`. Every creature now casts 7 rays and runs its network on every tick, and there is about 1,500 food in the world, against 260 in the app:

| Creatures | Per tick | Ticks per second |
|---|---|---|
| 150 | 0.765 ms | 1,307 |
| 500 | 2.602 ms | 384 |
| 1,000 | 4.954 ms | 202 |

At 500 creatures this is about 29 times slower than milestone 1, though the world only needs 30 ticks per second. Drawing 500 creatures plus the brain view, in headless Chrome as above: median frame 16.7 ms, 99th percentile 16.8 ms.

## Milestone 3: evolution

Ruling out land beyond sight once per creature, instead of once per ray, with identical results:

| Creatures | Before | After |
|---|---|---|
| 150 | 0.800 ms | 0.665 ms |
| 500 | 2.629 ms | 2.244 ms |
| 1,000 | 4.918 ms | 4.179 ms |

Evolution on the same laptop, including the skill test after each generation:

- Command line: 8 runs of 60 generations took 49 seconds on 8 processes.
- Fast-forward in headless Chromium: 16 generations in 8.2 seconds, with two other browsers running at the same time.

## Scripted predators

Same laptop, headless Chrome, 1440 × 900 at 2x, 500 evolving creatures and 6 predators: median frame 16.7 ms, 99th percentile 16.8 ms, which is 60 fps. Eight runs of 60 generations, now with a second skill test that includes predators, took 1.1 to 1.3 minutes on 8 processes.

## Phase 2: learning predators

Profiling one co-evolution run (8 generations, one process) showed three avoidable costs: `tanh`, sines and cosines for every ray, and rebuilding the food index when no food had changed. Fixing them, and giving the hunters' scoring worlds food in proportion to their smaller number of prey, took a generation from 2.42 to 1.93 seconds. What remained was mostly the network itself, and about half the work was testing skill rather than evolving. Testing every fifth generation instead of every one cut 8 scripted runs of 60 generations from 1.1 to 0.4 minutes.

Fast-forward with learning hunters, in headless Chromium while other work ran on the same laptop: 15 generations in 12 seconds.

No phone has been measured yet.
