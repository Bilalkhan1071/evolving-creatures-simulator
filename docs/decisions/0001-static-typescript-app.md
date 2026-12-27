# 1. Static TypeScript app with a separate core

**Decision.** Strict TypeScript, Vite, and Canvas 2D, with no runtime libraries. `src/sim` holds the simulation and imports nothing from the rest of the app. It is type-checked without browser or Node types, so it cannot depend on either.

**Why.** The same core has to run in a Web Worker, in the command-line experiment runner, and in tests. If they shared less than the whole core, the demo and the experiment could disagree.

**Rejected.**
- *React:* the interface is one canvas and a few controls.
- *WebGL:* Canvas already meets the frame-rate target at 500 creatures. Revisit if profiling says otherwise.
- *Rust and WebAssembly:* faster, but harder to read, and the TypeScript core is already far quicker than real time.

**Tool versions.** Vite 6, Vitest 3, and ESLint 9 are the newest majors that support the Node 20.10 this was started on.
