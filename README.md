# Evolving creatures simulator

Do predators make prey smarter, or just faster?

This project will answer that with a simulation: creatures with small neural networks evolve in the browser, with and without predators. It is under construction. So far, creatures see food and land through seven rays, and a small neural network steers each one. You can watch any network work, live. The networks are wired by hand or random: evolution comes next.

## Run it

Needs Node 20 or newer.

```sh
npm install
npm run dev      # open the app
npm run check    # lint, types, and tests
npm run bench    # simulation speed without a browser
```

## Read more

- [Plan and milestones](docs/PLAN.md)
- [Decision records](docs/decisions)
- [Performance log](docs/performance.md)
