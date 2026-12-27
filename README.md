# Evolving creatures simulator

Do predators make prey smarter, or just faster?

This project will answer that with a simulation: creatures with small neural networks evolve in the browser, with and without predators. It is under construction. So far, creatures see food and land through seven rays, sense predators all around, and are steered by small neural networks that evolve from random. Predators either follow a script or evolve brains of their own alongside the prey.

### Early runs

Eight runs per row, 60 generations each. The score is food eaten per creature, in identical bodies and worlds not used for training. Brackets show the lowest and highest run.

| Prey brains | No predators in the test | Scripted predators in the test | Average top speed |
|---|---|---|---|
| Random | 1.6 | 0.9 | |
| Wandering, no senses | 6.2 | 3.3 | |
| Wired by hand | 30.9 | 19.1 | |
| Evolved without predators | 33.0 (31.1 to 37.9) | 17.7 (15.5 to 20.3) | 99.0 |
| Evolved with scripted predators | 33.9 (30.6 to 36.7) | 19.2 (16.7 to 21.3) | 104.5 |
| Evolved with learning predators | 32.7 (27.0 to 34.8) | 18.0 (15.1 to 20.2) | 102.4 |

The arms race looks one-sided. In eight longer runs of 160 generations, hunters from generation 160 caught 3.0 prey each from their own time, and 3.1 from generation 1. Generation 1 hunters caught 0.5 to 0.7. So hunters improved a lot, while prey, once put in identical bodies, became no harder to catch. Learning hunters still catch fewer of the hand-wired prey than the script does: 1.4 against 2.0.

These runs are for tuning, not an answer. The real experiment will use a plan written in advance, at least 20 runs per condition, and fresh test worlds.

`npm run evolve -- --seeds 8 --mode learning` repeats the last row. The other modes are `none` and `scripted`.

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
