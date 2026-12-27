# 11. A world where being smart or fast could both pay

**The problem.** In the first version of this world, prey never learned to dodge. Hiding predators from evolved prey (a blindfold) changed almost nothing: 69% were caught with or without it. An experiment there could never have found that predators make prey smarter.

**What was wrong.**

1. *Dodging was punished.* Hand-wired prey that dodged were caught far less than hand-wired prey that did not (28% against 91% in a world with 12 tiring predators), yet ate 24% less. Worlds began full of food and held 150 prey, so more than half of all food was eaten in the first 10 seconds. The best plan was to grab food and die.
2. *Escaping one chase only started the next.* Predators never tired.
3. *There was no room to get faster.* Once food was plentiful enough for a long life to matter, prey evolved top speeds near the limit even without predators.

**Decision.**

- 50 prey per world. The population is still 150, split over three worlds.
- Food starts at 30% of capacity and grows steadily. Lives last 60 seconds instead of 40.
- Predators sprint for 2.5 seconds, then must slow down and recover.
- Speed costs twice as much energy, and the limit is 220 instead of 140.

**How these were chosen without choosing the answer.** Settings were judged by two tests that say nothing about what evolution does under predators:

- *Does it pay?* Hand-wired prey with and without a dodge, and with slow and fast bodies, shared a world with predators. In the final world, dodging earned about 55% more food for slow prey, and a faster body earned non-dodgers about 19% more.
- *Is there room?* Without predators, evolved top speed had to settle below the predators' 110 and far from the limit. It settles at about 80 to 95.

Evolved results were looked at along the way, to find out why dodging failed to appear. This is why the experiment uses new seeds and new test worlds.

**Outcome.** Prey now learn to dodge, and only when dodging is useful. The experiment's results are in [results/experiment.md](../../results/experiment.md).

**Tried and dropped.** None of these clearly helped prey learn to dodge:

| Change | Effect of the blindfold, in extra captures per 100 |
|---|---|
| None, in the improved world at 60 generations | 7.4 ± 1.3 |
| Memory: each neuron also sees last tick's values | 2.7 ± 1.3 |
| 8 or 20 hidden neurons instead of 12 | 7.0 ± 1.7, 4.4 ± 0.8 |
| No crossover | 5.6 ± 1.1 |
| Tournaments of 7 instead of 4 | 8.6 ± 2.5 |

The ± is one standard error over 8 runs. At 200 generations, memory made no clear difference: 10.6 ± 2.5 with it and 9.9 ± 1.4 without. These rows predate the higher cost of speed.
