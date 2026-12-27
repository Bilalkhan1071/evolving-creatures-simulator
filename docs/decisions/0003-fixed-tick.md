# 3. 30 ticks per second, drawn smoothly

**Decision.** Every tick simulates exactly 1/30 of a second. The display asks the worker for ticks slightly ahead of time and draws between the two nearest frames.

**Why.** Wall-clock time decides how many ticks run, never what happens in one, so a slow device shows the same world more slowly. 30 ticks cost half as much as 60, which allows more seeds in the experiment. At top speed a creature moves 4.7 units per tick, less than its own radius of 6, so it cannot jump through a wall.

The display asks for work, instead of the worker pushing frames. A slow screen therefore never builds up a queue, and a hidden tab pauses by itself.

**Cost.** The picture trails the simulation by a tick or two, under 0.1 seconds at normal speed.
