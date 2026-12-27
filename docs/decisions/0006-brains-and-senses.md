# 6. A small fixed network, fed by wide rays

**Decision.** Each brain is a feedforward network with 23 inputs, 12 hidden neurons, and 2 outputs, using `tanh`. Its 314 numbers sit in one flat array. The calculation is two plain loops.

**Why.**
- *Flat array:* evolution can copy, mix, and mutate brains without knowing what the numbers mean.
- *`tanh`:* outputs land in (-1, 1), which maps directly onto left/right and slower/faster.
- *Fixed shape:* every condition gets the same brain capacity, so shape cannot explain a difference between them.

**Senses.** Each ray covers a 25 degree slice and reports the nearest food in it. A thin ray would miss almost every small piece. Closer things read higher, so "nothing there" is 0 and sends no signal. Speed is a share of the creature's own top speed, so a brain still makes sense when moved into another body, as the final experiment requires.

**Rejected.**
- *Memory (a recurrent network):* could remember where food was, but is harder to explain and to evolve. A possible later extension.
- *Evolving the network's shape (NEAT):* powerful, but it would mix "bigger brain" with "better brain".
- *Learning by gradient descent:* needs a correct answer to learn from at each moment. We only know how well a whole life went.
- *An ML library:* the network is about 15 lines, and writing it is part of the point.

**Limits.** A wall in the middle of a slice hides food across the whole slice. A creature cannot see food or land behind itself, though it does sense predators there (see record 9).
