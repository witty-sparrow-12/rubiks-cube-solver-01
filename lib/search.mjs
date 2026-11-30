// The search driver: our own code, written for this entry.
//
// Strategy (Kociemba two-phase, on the coordinates and tables of tables.mjs):
//   1. Guarantee first. A baseline-style pass (phase-1 length ascending, first phase-2 hit wins)
//      always lands a solution of at most 22 moves, so no cube is ever left unsolved.
//   2. Then improve in a single pass: phase-1 prefixes are enumerated once (pruned by the exact
//      phase-1 distance tables, children ordered by their distance estimate), and at each
//      phase-1 leaf whose phase-2 lower bound could beat the current best, an IDA* phase-2
//      runs immediately; every hit tightens the bound for the leaves that follow.
// Everything is metered in search nodes from a fixed budget — never the clock, never
// randomness — so two runs of the program produce byte-identical output.

import { IN_MOVES2, NEXT1, NEXT2, PARITY_MOVE } from './tables.mjs';

function parityMove(parity, m) {
  return PARITY_MOVE[parity][m];
}

export class Searcher {
  constructor(engine) {
    this.E = engine;
    this.path = new Int8Array(64);
    this.budget = 0; // nodes left in the current operation
    this.aborted = false;
  }

  /** Spends one node; returns false when the budget is gone (the search then unwinds). */
  tick() {
    if (--this.budget < 0) {
      this.aborted = true;
      return false;
    }
    return true;
  }

  /** Coordinates of the phase-1 prefix currently in this.path[0..d1). */
  phase2Start(c0, d1) {
    const E = this.E;
    let urftodlf = c0.urftodlf;
    let frtobr = c0.frtobr;
    let parity = c0.parity;
    let urtoul = c0.urtoul;
    let ubtodf = c0.ubtodf;
    for (let i = 0; i < d1; i++) {
      const m = this.path[i];
      urftodlf = E.URFtoDLF[urftodlf * 18 + m];
      frtobr = E.FRtoBR[frtobr * 18 + m];
      parity = parityMove(parity, m);
      urtoul = E.URtoUL[urtoul * 18 + m];
      ubtodf = E.UBtoDF[ubtodf * 18 + m];
    }
    return { urftodlf, frtobr, parity, urtodf: E.merge[urtoul * 336 + ubtodf] };
  }

  /**
   * IDA* inside the subgroup: can the phase-2 state be solved in exactly `togo` more moves?
   * On success this.path[depth..depth+togo) holds the moves.
   */
  phase2(depth, togo, urtodf, urftodlf, slice2, parity, last) {
    if (!this.tick()) return false;
    const E = this.E;
    if (E.dist2(urtodf, urftodlf, slice2, parity) > togo) return false;
    if (togo === 0) return true;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      this.path[depth] = m;
      if (
        this.phase2(
          depth + 1,
          togo - 1,
          E.URtoDF[urtodf * 18 + m],
          E.URFtoDLF[urftodlf * 18 + m],
          E.FRtoBR[slice2 * 18 + m],
          parityMove(parity, m),
          (m / 3) | 0,
        )
      )
        return true;
      if (this.aborted) return false;
    }
    return false;
  }

  /**
   * Tries phase 2 from the phase-1 leaf in this.path[0..d1): lengths d2min..maxExtra.
   * Returns the total length of the solution found, or 0.
   */
  tryPhase2(c0, d1, maxExtra) {
    const s = this.phase2Start(c0, d1);
    const d2min = this.E.dist2(s.urtodf, s.urftodlf, s.frtobr, s.parity);
    const last = d1 === 0 ? 6 : (this.path[d1 - 1] / 3) | 0;
    for (let d2 = d2min; d2 <= maxExtra; d2++) {
      if (this.phase2(d1, d2, s.urtodf, s.urftodlf, s.frtobr, s.parity, last)) return d1 + d2;
      if (this.aborted) return 0;
    }
    return 0;
  }

  /**
   * Enumerates phase-1 prefixes of exactly `togo` further moves. At each leaf (a state in the
   * subgroup whose last move is not itself a phase-2 move) calls onLeaf(depth) which returns a
   * total solution length, or 0 to keep going; a nonzero return stops the enumeration.
   */
  phase1(depth, togo, flip, twist, frtobr, last, onLeaf) {
    if (!this.tick()) return 0;
    const E = this.E;
    const slice = (frtobr / 24) | 0;
    const d = E.dist1(flip, twist, slice);
    if (d > togo) return 0;
    if (togo === 0) {
      if (d !== 0) return 0;
      if (depth > 0 && IN_MOVES2[this.path[depth - 1]]) return 0;
      return onLeaf(depth);
    }
    // Children ordered by their phase-1 distance estimate (ties by move number): good
    // phase-1 prefixes come first, which is what makes the descending-T passes cheap.
    const next = NEXT1[last];
    const kids = [];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const nf = E.flip[flip * 18 + m];
      const nt = E.twist[twist * 18 + m];
      const nb = E.FRtoBR[frtobr * 18 + m];
      kids.push([E.dist1(nf, nt, (nb / 24) | 0), m, nf, nt, nb]);
    }
    kids.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    for (const [, m, nf, nt, nb] of kids) {
      this.path[depth] = m;
      const r = this.phase1(depth + 1, togo - 1, nf, nt, nb, (m / 3) | 0, onLeaf);
      if (r !== 0 || this.aborted) return r;
    }
    return 0;
  }

  /** Enumerates phase-1 lengths 0..maxD1, calling back at every leaf; stops at the first hit. */
  search(c0, maxD1, onLeaf) {
    for (let d1 = 0; d1 <= maxD1; d1++) {
      const r = this.phase1(0, d1, c0.flip, c0.twist, c0.frtobr, 6, onLeaf);
      if (r !== 0 || this.aborted) return r;
    }
    return 0;
  }

  /**
   * The guaranteed solution: first two-phase solution of at most maxLength moves
   * (22 always exists; the length is then what the house baseline would report or better).
   */
  firstSolution(cube, maxLength = 22) {
    if (cube.isSolved()) return []; // a total of 0 is also the search's "nothing found" sentinel
    const c0 = this.E.coordsOf(cube);
    this.budget = Infinity;
    this.aborted = false;
    const total = this.search(c0, maxLength, (d1) => this.tryPhase2(c0, d1, maxLength - d1));
    return total === 0 ? null : Array.from(this.path.subarray(0, total));
  }

  /**
   * Improves `best` (an array of moves) in a single pass under a node budget: phase-1 lengths
   * ascend from the phase-1 distance, every phase-1 leaf whose phase-2 lower bound could beat
   * the current best gets an immediate phase-2 attempt, and each hit tightens the bound for
   * the leaves that follow. (Re-asking "is T feasible?" per length would re-enumerate the
   * whole phase-1 tree every time; this pass enumerates it once.) Stops early once the best
   * is at most 14 moves: par is always at least 14, so such a solution already scores full
   * length points. Returns {moves, spent}.
   */
  improve(cube, best, budget, limit = Infinity) {
    const c0 = this.E.coordsOf(cube);
    this.budget = budget;
    this.aborted = false;
    let bestLen = best.length;
    let result = best;
    const onLeaf = (d1) => {
      const s = this.phase2Start(c0, d1);
      const target = Math.min(bestLen, limit);
      if (d1 + this.E.dist2(s.urtodf, s.urftodlf, s.frtobr, s.parity) >= target) return 0;
      const total = this.tryPhase2(c0, d1, target - 1 - d1);
      if (total !== 0) {
        bestLen = total;
        result = Array.from(this.path.subarray(0, total));
        if (bestLen <= 14) return total; // cannot score better; stop the pass
      }
      return 0;
    };
    // Phase-1 lengths beyond 13 are combinatorially explosive and, with phase 2 needing
    // at least a few moves, cannot beat a best that starts at 22 and only shrinks.
    const capD1 = Math.min(13, Math.min(bestLen, limit) - 1);
    for (let d1 = 0; d1 <= capD1 && !this.aborted && bestLen > 14; d1++) {
      this.phase1(0, d1, c0.flip, c0.twist, c0.frtobr, 6, onLeaf);
    }
    return { moves: result, spent: budget - Math.max(0, this.budget) };
  }
}
