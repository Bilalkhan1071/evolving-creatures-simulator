# Plan

**Research question:** do predators make prey smarter, or just faster?

"Smarter" means that evolved brains, moved into identical standard bodies, gather more food in worlds they have never seen. It is measured with and without predators, and the two results are reported separately:

| With predators | Without predators | We call it |
|---|---|---|
| Better | No worse | Smarter |
| Better | Worse | Specialized |
| No better | Any | Not smarter |

Exact metrics, margins, and tests will be fixed in `EXPERIMENT.md` before the final runs.

## Conditions

1. No predators.
2. Scripted predators.
3. Co-evolving predators. Only their brains evolve. Their speed and number match the scripted ones, so the two conditions differ only in how predators behave.
4. Control: prey die at random, at the rate seen in condition 2. This separates avoidable danger from extra deaths alone.

Evolving predator speed as well is an open option. If we add it, it is a separate, exploratory condition.

## Open question before the experiment

Prey do not seem to get better at dodging, only at finding food. Before freezing the plan, find out whether dodging pays too little to evolve, or whether something in the setup prevents it. An experiment where prey cannot get smarter about predators could not answer the question.

## Phases

- **Phase 1, done** (tag `phase-1`): a world, brains, evolution, and scripted predators.
- **Phase 2, done** (tag `phase-2`): predators that learn, evolving alongside the prey.

The milestones below are the finer steps.

## Milestones

| # | Contents | Status |
|---|---|---|
| 1 | World, movement, energy, food | Done |
| 2 | Senses and brains, plus the live brain view from milestone 4 | Done |
| 3 | Evolution, progress chart, experiment runner, baselines, replay format, first public demo | Done, not yet published |
| 4 | Comparison, lineage of one creature, world tools | |
| 5 | Scripted predators, random-death control, co-evolving predators | Scripted predators done, learning predators done, random-death control still to do. Started before milestone 4 |
| 6 | Pilot, frozen plan, final runs, brain/body swap, crossover and brain-size tests | |
| 7 | Performance, visual polish, guided intro, results page, README | |

## Starting choices, to be tuned in the pilot

- **Brain:** 7 rays, each sensing food, predators, and walls, plus energy and speed: 23 inputs, 12 hidden neurons, 2 outputs, 314 weights and biases.
- **Fitness:** pieces of food eaten, the same in every condition. Being caught already costs a creature its remaining meals.
- **Edited worlds:** drawing walls, triggering a famine, or adding predators marks a run as modified and keeps it out of the experiment.
- **Left out:** sound, 3D, multiple species, evolving network shapes. WebGL only if profiling shows Canvas misses the target.
