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

The experiment runner will feel this cost more than the app does, so profile vision before the final runs. No phone has been measured yet.
