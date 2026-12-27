# 7. How creatures evolve

> Some numbers here changed later. See [decision 11](0011-a-fair-world.md) for the current world.

**Decision.** Generations of 150 live for 40 simulated seconds, each in a new world. Then:

1. **Fitness** is the number of pieces of food eaten.
2. **Elitism:** the best 4 are copied unchanged.
3. **Selection:** for every other child, 4 creatures are drawn at random and the fittest becomes a parent.
4. **Crossover:** half the children have a second parent. Each neuron comes whole from one parent or the other.
5. **Mutation:** each weight has an 8% chance of a random nudge, and top speed always shifts a little.

**Why this fitness.** It is the same in every predator mode, so it cannot favour an answer to the research question. Being caught already ends a creature's meals, so predators need no extra term.

**How creatures might exploit it.**
- *Being fast instead of clever.* A quick body reaches shared food first. That is why skill is measured separately, in identical bodies.
- *Luck.* Starting on a food patch looks like talent. New worlds each generation and tournament selection both limit how far one lucky life spreads.
- *Learning the map.* Prevented by changing it every generation.
- *Overeating.* Food counts even at full energy, so sitting in a patch and eating pays. We accept that: it is foraging.

**Rejected.**
- *Parents in proportion to fitness:* one lucky creature with 59 pieces in a generation averaging 2 would take over at once.
- *Mixing parents weight by weight:* it splits neurons, whose weights only make sense together.
- *Points for surviving:* rewards sitting still.

**Not tested yet.** Whether crossover helps at all. Milestone 6 compares runs with and without it.
