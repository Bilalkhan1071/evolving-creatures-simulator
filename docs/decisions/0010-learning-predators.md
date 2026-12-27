# 10. Predators that learn

> Some numbers here changed later. See [decision 11](0011-a-fair-world.md) for the current world.

**Decision.** 48 hunters evolve alongside the prey. They use the same kind of network (15 inputs, 12 hidden neurons, 2 outputs) and the same selection, crossover, and mutation. Their fitness is the number of prey they catch. Their bodies never change.

**Why 48, when only 6 hunt at once.** Six is too few to evolve. One lucky hunter's children would replace all variety within a few generations.

**How they are scored.** Each generation, the 48 are shuffled into eight groups of six. Every group hunts the same 50 prey on the same map, so scores differ because of the hunters and not their luck. The groups are shuffled because the elites would otherwise always hunt together and compete.

**Keeping the comparison fair.** Prey live in one main world per generation, with six predators, exactly as in the scripted mode. Their visitors are six hunters drawn at random. The extra worlds score hunters only and never count for prey. If they did, prey in this mode would be judged on more evidence than prey in the others.

**Seeing progress.** When both sides improve, catches can stay flat. Two measures get around that:
- *Fixed prey:* hunters are tested against the hand-wired prey brain, which never changes.
- *Generations meet:* the runner saves both sides at four points in a run and lets every pair meet, in standard bodies.

**First result.** Over 8 runs of 160 generations, catches per hunter when generations meet:

| | Prey 1 | Prey 40 | Prey 80 | Prey 160 |
|---|---|---|---|---|
| Hunters 1 | 0.53 | 0.74 | 0.72 | 0.71 |
| Hunters 40 | 2.60 | 2.58 | 2.48 | 2.55 |
| Hunters 80 | 2.77 | 2.80 | 2.80 | 2.76 |
| Hunters 160 | 3.14 | 3.07 | 2.91 | 2.97 |

Reading down, hunters improve. Reading across, prey barely change. This is not yet an arms race.

**How hunters might exploit it.** Waiting where prey gather, or trailing a groupmate that flushes them out. Both count as hunting.

**Rejected.**
- *Scoring hunters in the main world only:* 42 of the 48 would go untested each generation.
- *Always sending the best six to the main world:* prey would face stronger predators than average, which is a different experiment.

**Still open.** Letting hunters evolve speed. The code already stores a top speed for each hunter, but does not use it.
