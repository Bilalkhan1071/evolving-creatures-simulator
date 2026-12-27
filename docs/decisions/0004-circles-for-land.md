# 4. Walls are made of circles

**Decision.** All land is a union of circles.

**Why.** Collisions and vision rays against a circle are short, exact formulas. The wall tool only has to drop circles along a stroke. Growing every circle by the same amount gives the depth contours on the chart, so what you see is exactly what creatures collide with.

**Rejected.**
- *Tile grid:* fast, but blocky, and smoothing the drawing would make it disagree with the collisions.
- *Polygons:* flexible, but more code and more edge cases.

**Limit.** Long straight walls need many circles.
