# Experiment plan

Written and committed before the experiment was run. Anything decided afterwards will be listed under "Changes" at the end.

## Question

Do predators make prey smarter, or just faster?

- **Smarter:** evolved brains, moved into identical standard bodies, gather more food among predators, and are not worse without them.
- **Faster:** evolved top speed is higher.

Both, either, or neither can be true.

## Hypotheses

1. Prey evolved among scripted predators gather more food among predators than prey evolved without any, when all have the same body.
2. The same holds for prey evolved among predators that learn.

For speed we have no firm expectation. Outrunning predators should pay, but so should saving energy.

## Conditions

Everything else is the same: the number of generations (200), population (150 in three worlds of 50), food, energy costs, and brain size.

| Condition | Predators |
|---|---|
| None | None |
| Scripted | 6 per world, chasing the nearest creature they can see |
| Learning | 6 per world, drawn from 48 whose brains evolve too. Same bodies as scripted ones |
| Random deaths | None. Creatures die at random, as many and at the same moments as in the scripted run with the same seed |

Random deaths are a control. They separate the effect of predators that can be avoided from the effect of more creatures dying.

## Runs

- 40 runs per condition, seeds 2001 to 2040. One run is one sample. Creatures within a run are not independent.
- Runs with the same seed begin with the same population and maps in every condition, so comparisons are paired by seed.
- In the pilot, differences between paired runs had a standard deviation of about 3.7 to 3.9 pieces of food. With 40 pairs, a true difference of 1.8, as the pilot suggested for learning predators, would be detected about four times in five.
- All runs are kept. If the computer stops, finished runs are kept and the rest are run with the same settings.

## Measurements

The population of generation 200 is tested in 60 worlds that were used for neither training nor tuning, with 10 prey in each, for 60 seconds.

- **Food among predators** (primary): pieces eaten per creature in standard bodies (top speed 80) with 3 scripted predators.
- **Food without predators:** the same without predators.
- **Top speed:** the average heritable top speed of generation 200.
- **Captures avoided by seeing:** how many more creatures per 100 are caught when predators are hidden from their senses. This shows whether brains use what they see.

## Analysis

1. **Primary tests.** Paired t-tests of food among predators, scripted against none and learning against none, with Holm's correction for two tests. We report the average difference, its 95% confidence interval, and Hedges' g.
2. **Verdict for each kind of predator:**
   - *Smarter:* the primary difference is above 0 (interval and corrected p < 0.05), and food without predators is at most 10% lower than with none (the whole interval above that loss).
   - *Specialized:* the primary difference is above 0, but the loss without predators is more than 10% (the whole interval below that).
   - *Unclear without predators:* the primary difference is above 0 and neither of the above holds.
   - *Not shown to be smarter:* anything else.
   - *Faster* or *slower:* the 95% interval for top speed excludes 0.
3. **Secondary comparisons**, not corrected and read as supporting evidence:
   - Random deaths against none, and scripted against random deaths. If prey exposed to random deaths improve as much, avoidable danger is not the cause.
   - Slow (50) and fast (110) standard bodies.
   - The brain and body swap: evolved brains in their own bodies, and evolved bodies with the hand-wired brain.
   - Hunters and prey of generations 1, 20, 50, 100, and 200 meeting each other.
4. **Baselines:** random brains, a blind wanderer, and the hand-wired brain. We say so if evolution does not beat them.
5. **Side tests**, with 20 runs each (seeds 2001 to 2020), scripted predators only: 6 and 24 hidden neurons instead of 12, and no crossover.

## What we already know

The world and its settings were tuned on other seeds, and evolved results were seen during tuning. [Decision 11](docs/decisions/0011-a-fair-world.md) says how settings were chosen. In the final pilot (8 runs per condition, seeds 1 to 8, separate test worlds), scripted predators gave +4.0 food (95% interval +0.9 to +7.0), learning predators +1.8 (−1.4 to +5.1), and neither clearly changed speed.

Fixed in advance and known to matter: with a faster standard body, the pilot's differences were larger, and with a slow one they were close to 0. The standard body stays at 80, as chosen before any predators existed.

## Reproducing it

```sh
npm run experiment -- --seeds 40 --groups "none;scripted;learning;chance"
npm run experiment -- --seeds 20 --groups "scripted, 6 hidden;scripted, 24 hidden;scripted, no crossover"
npm run analyze
```

## Changes

None to the plan or the analysis. The laptop's battery ran out a few minutes into the first runs. The computer hibernated and the runs resumed from memory when it woke. No run was lost or repeated.

Results: [results/experiment.md](results/experiment.md).
