# Evolving creatures simulator

Do predators make prey smarter, or just faster?

This project will answer that with a simulation: creatures with small neural networks evolve in the browser, with and without predators. It is under construction. So far, creatures see food and land through seven rays, sense predators all around, and are steered by small neural networks that evolve from random. Scripted predators hunt them. Predators with evolving brains come next.

Early runs, 8 per row, 60 generations each. The score is food eaten per creature, in identical bodies and worlds not used for training:

| Brains | No predators in the test | Predators in the test |
|---|---|---|
| Random | 1.6 | 1.0 |
| Wandering, no senses | 6.2 | 3.3 |
| Wired by hand | 30.6 | 19.6 |
| Evolved without predators | 32.3 (30.2 to 34.0) | 18.2 (16.2 to 19.9) |
| Evolved with predators | 33.3 (32.4 to 34.8) | 19.8 (17.3 to 20.8) |

Brackets show the lowest and highest run. These runs are for tuning, not an answer: the real experiment will use a plan written in advance, at least 20 runs per condition, and fresh test worlds.

`npm run evolve -- --seeds 8 --predators 6` repeats the last row.

## Run it

Needs Node 20 or newer.

```sh
npm install
npm run dev      # open the app
npm run check    # lint, types, and tests
npm run evolve   # evolve without a browser and compare with the baselines
npm run bench    # simulation speed without a browser
```

## Read more

- [Plan and milestones](docs/PLAN.md)
- [Decision records](docs/decisions)
- [Performance log](docs/performance.md)
