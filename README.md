# Smarter or faster?

A small world that runs in your browser, where creatures evolve their own brains. I made it for fun, to answer one question: **do predators make prey smarter, or just faster?**

**What it is.** Each creature has a tiny neural network for a brain, and it starts out random, so at first most of them are hopeless. The ones that eat the most have children with slightly changed brains. Over many generations they learn to find food and dodge hunters, and nobody programs them to. The hunters can evolve too. You can click any creature and watch its brain work.

**What it shows.** Predators made prey smarter, and barely any faster. Prey that grew up with hunters found about 10% more food when hunted, even with every brain tested in an identical body. When just as many creatures died at random instead, they got no smarter. Danger only taught them something when they could avoid it.

![Creatures with random brains wander among islands while red hunters circle. Evolution then runs for 100 generations and the skill charts climb. The evolved prey steer toward food, with one creature's vision and neural network shown live.](docs/images/demo.gif)

*One evolving population, from random brains to generation 100. The panel on the right is a single creature's neural network, working live.*

## What I found

I ran 160 evolutions, 40 for each way of growing up. The analysis was [written and committed](EXPERIMENT.md) before any of them began.

![Three scatter plots, one mark per evolutionary run. Prey evolved with scripted or learning predators sit higher, meaning smarter, than prey evolved without predators, and at a similar speed. Prey that died at random sit lower in speed and no higher in skill.](docs/images/answer.svg)

Changes compared with prey that evolved without predators. Brackets are 95% confidence intervals.

| Prey evolved with | Food among predators, same body | Food without predators, same body | Top speed |
|---|---|---|---|
| Predators following a script | **+2.9** (+1.9 to +3.9) | −0.8 (−1.9 to +0.3) | +2.3 (+0.1 to +4.5) |
| Predators that learn too | **+2.6** (+1.7 to +3.5) | −0.7 (−1.8 to +0.5) | −0.7 (−3.0 to +1.6) |
| No predators, but random deaths | −0.4 (−1.4 to +0.5) | −0.6 (−1.8 to +0.6) | −6.4 (−9.0 to −3.8) |

Prey evolved without predators scored 27.7 pieces of food among predators and 53.5 without, and had an average top speed of 94.9.

- **Smarter: yes, for both kinds of predator.** The effects are large (Hedges' g of 1.35 and 1.14), and I found no clear cost when no predators are around.
- **Faster: barely, if at all.** Scripted predators made prey about 2% faster, an effect that only just clears the bar. Learning predators did not.
- **They use what they see.** Hiding predators from their senses gets about 6 more in 100 of these prey caught. For prey evolved without predators, it changes nothing.
- **Danger has to be avoidable.** When just as many creatures died at random, prey got no smarter. They got slower.

[All the numbers](results/experiment.md) · [The plan](EXPERIMENT.md) · [Differences as a chart](docs/images/differences.svg)

### An arms race

When predators evolve too, I can let generations meet. This is the average number of prey each hunter caught, all in standard bodies:

| | Prey, generation 1 | Prey, generation 50 | Prey, generation 200 |
|---|---|---|---|
| **Hunters, generation 1** | 0.42 | 0.61 | 0.46 |
| **Hunters, generation 50** | 2.08 | 1.89 | 1.68 |
| **Hunters, generation 200** | 2.43 | 2.22 | 2.03 |

Later hunters catch more. Later prey are harder for experienced hunters to catch. Looking only at how each generation does against its own rivals would hide the prey's half of that.

### What this does not show

- It is one simulated world, not biology. Another world could give another answer: in an earlier version of this one, prey never learned to dodge at all.
- "Smarter" means better at finding food while avoiding predators, not intelligence in general.
- The advantage depends on the body. It is larger in fast bodies (+5.8) and absent in slow ones (+0.0), where a hunted creature has little chance either way.
- Evolved prey found more food than the brain I wired by hand (30.6 against 26.0 among scripted predators), but mine was caught less often (48% against 64%). Evolution did not find the best dodge.
- Learning hunters never beat my scripted ones at catching the hand-wired prey.

## Run it

Needs Node 20 or newer.

```sh
npm install
npm run dev         # open the app
npm run check       # lint, types, and tests
npm run evolve      # a quick evolution without a browser
npm run analyze     # redo the statistics and charts from the saved results
npm run experiment  # redo the experiment itself: about an hour and a half on an M1 Pro
```

`experiment` skips runs already in `results/experiment.json`, so move that file away to start fresh. The exact commands are in the [plan](EXPERIMENT.md).

## How it works

**A creature** senses food and land through seven rays ahead of it, and predators all around. Those senses, its energy, and its speed make 23 numbers. A network with 12 hidden neurons turns them into two: which way to turn, and whether to speed up.

**Evolution** has no teacher. A creature's score is the food it eats in 60 seconds. The better eaters are more likely to become parents, and children get their parents' brains and top speeds with small random changes.

**Speed is expensive.** Energy use grows with the square of speed, and a fast body costs more even at rest.

**Hunters** sprint, tire, and turn less sharply than prey, so prey can escape by outrunning them or by out-turning them.

Everything is written from scratch in TypeScript, with no machine learning or charting libraries.

```
src/sim      the simulation: no browser, no clock, no Math.random
src/worker   runs it off the main thread
src/render   the map, the brain view, and the charts
src/ui       controls and smooth playback
scripts      experiment runner, statistics, and figures
```

The same seed gives the same run, to the last bit, in Node, Chromium, Firefox, and WebKit. That took [writing our own sine and exponential](docs/decisions/0002-portable-determinism.md).

## What I tried and what failed

- **The first world could not answer the question.** Prey never learned to dodge, because dodging was a mistake: most of the food was gone in 10 seconds, so the best plan was to grab some and die. I found this by putting hand-wired dodgers and non-dodgers in the same world and counting who ate more. [The full story](docs/decisions/0011-a-fair-world.md).
- **The second had no room to get faster.** Prey reached nearly the speed limit even without predators, so "faster" could never have shown up.
- **Fitness looked flat while skill climbed.** Everyone improves at once and competes for the same food. Skill needs [its own test](docs/decisions/0008-measuring-skill.md).
- **Memory did not help.** Neither did 6 or 24 hidden neurons instead of 12.
- **Crossover did help.** Without it, prey found about 2 fewer pieces of food.

## Read more

- [Decision records](docs/decisions): each major choice and what was rejected
- [Performance log](docs/performance.md): 60 fps with 500 creatures on an M1 Pro
- [Plan](docs/PLAN.md)
