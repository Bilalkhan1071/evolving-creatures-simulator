# Evolving creatures simulator

Do predators make prey smarter, or just faster?

This project will answer that with a simulation: creatures with small neural networks evolve in the browser, with and without predators. It is under construction. So far, creatures see food and land through seven rays, a small neural network steers each one, and the networks evolve from random. Predators come later, so the question is still open.

An early check that evolution works, without predators. This is food eaten per creature, in identical bodies and worlds not used for training:

| Brains | Score |
|---|---|
| Random | 1.6 |
| Wandering, no senses | 6.2 |
| Wired by hand | 30.6 |
| Evolved for 60 generations, 8 runs | 32.3 on average (30.2 to 34.0) |

Six of the eight runs beat the hand-wired brain. `npm run evolve -- --seeds 8` repeats this.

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
