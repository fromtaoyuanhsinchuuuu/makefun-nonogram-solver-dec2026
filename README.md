# Make.fun Nonogram Solver v2

Unofficial local build for
https://make.fun/bounty/nonogram-solver-01-run-20261202.
The standalone entry point is `main.ts`. It has no external dependencies.

## Results

| Set | v2 | v1 | Official house baseline |
| --- | ---: | ---: | ---: |
| Official practice | 6 / 10 | 5 / 10 | 2 / 10 |
| New, separately generated confirmation set | 6 / 10 | 4 / 10 | 4 / 10 |

The official kit's local process driver ran v2 twice on practice (19.3 and
19.7 seconds against the 60-second cap). Its regrade reproduced byte for byte.
The runs used Node 24; the match uses a pinned Node 22 container, which was not
available here. The confirmation set is synthesized with the official
generator, not the hidden contest set. There is no guarantee of a prize.

v2 caches exact line deductions. It tests both values for selected cells,
propagates the consequences of each, and can keep deductions shared by both
branches. It uses deterministic work budgets, tries multiple branching
orders and falls back to v1 for coverage. The largest four puzzles remained
unsolved on both reported sets.

Download and unpack the [official kit](https://make.fun/c/nonogram-solver-01-run-20261202/kit).
Then, from the directory containing this README:

```sh
node /path/to/official-kit/cli/makefun.mjs grade-local \
  --kit /path/to/official-kit --bot "$PWD" --driver process
```

Use the kit's Docker driver to match the contest runtime more closely.
