# Rubik's Cube solver — make.fun rubiks-cube-solver-01

A Node 22 program (standard library only) that reads ten scrambled 3x3x3 cubes from
`/input/i001..i010/cube.txt` and writes a half-turn-metric solution to
`/output/<id>/solution.txt` for each.

## Approach

Herbert Kociemba's two-phase algorithm (coordinates and tables after cubejs 1.3.2 — see
`NOTICE`), driven by a custom search:

1. **Guarantee first.** A baseline-style pass always lands a solution of at most 22 moves,
   so no cube is ever left unsolved.
2. **Improve in six reference frames.** Two-phase is axis-sensitive: the solver re-solves
   each cube in three axis orientations, each normal and inverted (`lib/frames.mjs`), first
   with a short scouting pass over all six frames, then pouring the remaining budget into
   the two frames that scouted best. Phase 1 is enumerated once per pass with children
   ordered by their distance estimate, and every phase-1 leaf that could beat the current
   best gets an immediate IDA* phase 2.
3. **One extra pruning table.** Besides the classic (slice x twist) and (slice x flip)
   tables, a combined (twist x flip) exact-distance table raises the phase-1 lower bound
   on about a quarter of states, which cuts the enumeration substantially.

All search budgets are node counts, never wall-clock time, so the program is fully
deterministic: two runs write byte-identical output.

## Layout

- `main.ts` — entry point: I/O, the shared node-budget pool, the two-wave frame schedule.
- `lib/cube.mjs` — cubie model and face turns (derived from cubejs, see `NOTICE`).
- `lib/tables.mjs` — two-phase coordinates, move tables, pruning tables.
- `lib/search.mjs` — the search driver (guarantee pass + single-pass improvement).
- `lib/frames.mjs` — cube rotations, inversion, and mapping solutions between frames.

## Local run

```
mkdir -p out
MAKEFUN_INPUT_DIR=<dir with i001..i010/cube.txt> MAKEFUN_OUTPUT_DIR=out node main.ts
```
