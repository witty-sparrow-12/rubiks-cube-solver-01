// Rubik's cube solver for make.fun's rubiks-cube-solver-01.
//
// Approach: Herbert Kociemba's two-phase algorithm (coordinates and tables in lib/tables.mjs,
// after cubejs 1.3.2 — see NOTICE), driven by our own search (lib/search.mjs):
//   1. A guaranteed solution of at most 22 moves for every cube, so nothing is left unsolved.
//   2. A node-budgeted improvement over six reference frames (lib/frames.mjs): the cube in
//      three axis orientations, each normal and inverted. Two-phase is axis-sensitive, so a
//      scramble that is awkward in one frame is often cheap in another. The frames run in two
//      waves: a short scouting pass over all six, then the rest of the budget poured into the
//      two frames that scouted best. The shortest solution found anywhere wins.
// All budgets are search nodes, never wall-clock time, so the output is deterministic: two
// runs write the same bytes. The improvement budget is one pool shared by all instances:
// each cube may spend an equal share of what is left, so budget an easy cube does not use
// rolls on to the harder ones.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './lib/cube.mjs';
import { buildEngine } from './lib/tables.mjs';
import { Searcher } from './lib/search.mjs';
import { ROTATIONS, rotateFacelets, unrotateMoves, invertCube, invertMoves } from './lib/frames.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Total improvement nodes across all instances (the guarantee passes are not metered). */
const IMPROVE_POOL = Number(process.env.MAKEFUN_IMPROVE_NODES ?? 120000000);
/** Nodes each frame gets in the scouting wave. */
const SCOUT_NODES = 2000000;

/** The six frames: three axis orientations, each normal then inverted. */
const FRAMES = [];
for (const rot of ROTATIONS) for (const inv of [false, true]) FRAMES.push({ rot, inv });

const engine = buildEngine();
const searcher = new Searcher(engine);

/** The cube of one instance seen in one frame. */
function frameCubeOf(facelets, { rot, inv }) {
  const c = Cube.fromFacelets(rotateFacelets(facelets, rot));
  return inv ? invertCube(c) : c;
}

/** Maps a frame solution back to the original cube's moves. */
function mapBack(moves, { rot, inv }) {
  return unrotateMoves(inv ? invertMoves(moves) : moves, rot);
}

const ids = readdirSync(I).sort();
let pool = IMPROVE_POOL;
for (let k = 0; k < ids.length; k++) {
  const id = ids[k];
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  let best = searcher.firstSolution(cube, 22);
  if (best === null) best = searcher.firstSolution(cube, 26); // cannot happen; belt and braces
  if (best === null) throw new Error(`${id}: no guaranteed solution found`);

  let remaining = Math.floor(pool / (ids.length - k));
  const spentBefore = remaining;
  if (best.length > 14 && remaining > 0) {
    // Wave 1: scout every frame with a small cap; remember each frame's best length.
    const frameBest = FRAMES.map((f) => {
      if (f.rot === ROTATIONS[0] && !f.inv) return best.length; // the plain frame is `best` itself
      const fb = searcher.firstSolution(frameCubeOf(facelets, f), 22);
      return fb === null ? Infinity : fb.length;
    });
    const order = FRAMES.map((f, i) => i).sort((a, b) => frameBest[a] - frameBest[b] || a - b);
    const frameScore = frameBest.slice();
    for (const fi of order) {
      if (remaining <= 0 || best.length <= 14) break;
      const f = FRAMES[fi];
      const fc = frameCubeOf(facelets, f);
      const start = f.rot === ROTATIONS[0] && !f.inv ? best : searcher.firstSolution(fc, 22);
      if (start === null) continue;
      const cap = Math.min(SCOUT_NODES, remaining);
      const r = searcher.improve(fc, start, cap, best.length);
      remaining -= r.spent;
      const mapped = mapBack(r.moves, f);
      frameScore[fi] = mapped.length;
      if (mapped.length < best.length) best = mapped;
    }
    // Wave 2: the two frames that scouted best (shortest solution after the scouting pass)
    // split the rest of the budget; a frame that cannot beat the global best is cut short
    // by improve's limit on its own.
    const finalists = FRAMES.map((f, i) => i)
      .sort((a, b) => frameScore[a] - frameScore[b] || a - b)
      .slice(0, 2);
    for (let w = 0; w < finalists.length && remaining > 0 && best.length > 14; w++) {
      const f = FRAMES[finalists[w]];
      const fc = frameCubeOf(facelets, f);
      const start = searcher.firstSolution(fc, 22);
      if (start === null) continue;
      const cap = w === finalists.length - 1 ? remaining : Math.ceil(remaining / 2);
      const r = searcher.improve(fc, start, cap, best.length);
      remaining -= r.spent;
      const mapped = mapBack(r.moves, f);
      if (mapped.length < best.length) best = mapped;
    }
  }
  pool -= spentBefore - remaining;
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), best.map(moveName).join(' ') + '\n');
}
