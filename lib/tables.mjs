// Coordinate system and lookup tables for the two-phase search.
//
// The coordinate definitions, move tables and pruning tables follow Herbert Kociemba's two-phase
// algorithm as implemented by cubejs 1.3.2 (src/solve.coffee) and ported in make.fun's two-phase
// 1.0.0 baseline (kit baselines/two-phase/twophase.mjs, MIT; see NOTICE). This module keeps that
// table machinery (it is the reference encoding our search runs on) and exposes it in the shape
// our own search driver (search.mjs) needs. Table construction is deterministic: breadth-first
// fills over fixed move lists, no randomness, no clock.

import { BASIC, Cube } from './cube.mjs';

// ---------------------------------------------------------------- combinatorics helpers

function cnk(n, k) {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
}

function factorial(n) {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function rotateLeft(a, l, r) {
  const t = a[l];
  for (let i = l; i < r; i++) a[i] = a[i + 1];
  a[r] = t;
}

function rotateRight(a, l, r) {
  const t = a[r];
  for (let i = r; i > l; i--) a[i] = a[i - 1];
  a[l] = t;
}

/**
 * Lehmer-style index of the sub-permutation formed by cubies start..end of the corners or edges,
 * combined with the combination index of their positions (cubejs's permutationIndex).
 */
function permutationIndex(corners, start, end, fromEnd = false) {
  const maxOur = end - start;
  const maxB = factorial(maxOur + 1);
  const maxAll = corners ? 7 : 11;
  const name = corners ? 'cp' : 'ep';
  const our = new Array(maxOur + 1).fill(0);
  return {
    set(cube, index) {
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = cube[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= maxOur; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) {
          rotateRight(our, 0, j);
          k--;
        }
      }
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = cnk(maxAll - j, x + 1);
          if (a - c >= 0) {
            perm[j] = our[maxOur - x];
            a -= c;
            x--;
          }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = cnk(j, x + 1);
          if (a - c >= 0) {
            perm[j] = our[x];
            a -= c;
            x--;
          }
        }
      }
      return cube;
    },
    get(cube) {
      const perm = cube[name];
      for (let i = 0; i <= maxOur; i++) our[i] = -1;
      let a = 0;
      let b = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) {
            a += cnk(maxAll - j, x + 1);
            our[maxOur - x] = perm[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) {
            a += cnk(j, x + 1);
            our[x] = perm[j];
            x++;
          }
        }
      }
      for (let j = maxOur; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) {
          rotateLeft(our, 0, j);
          k++;
        }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

// ---------------------------------------------------------------- coordinates

export const COORD = {
  /** Corner orientation, 0..2186. */
  twist: {
    set(cube, twist) {
      let parity = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = twist % 3;
        twist = (twist / 3) | 0;
        cube.co[i] = ori;
        parity += ori;
      }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
      return v;
    },
  },
  /** Edge orientation, 0..2047. */
  flip: {
    set(cube, flip) {
      let parity = 0;
      for (let i = 10; i >= 0; i--) {
        const ori = flip % 2;
        flip = (flip / 2) | 0;
        cube.eo[i] = ori;
        parity += ori;
      }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
      return v;
    },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

export function cornerParity(cube) {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
}

// ---------------------------------------------------------------- sizes and move sets

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_FRtoBR = 11880;
export const N_SLICE1 = 495;
export const N_SLICE2 = 24;
export const N_URFtoDLF = 20160;
export const N_URtoDF = 20160;
export const N_URtoUL = 1320;
export const N_UBtoDF = 1320;

/** Parity change of each of the 18 moves, by starting parity. */
export const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2 (the subgroup <U,D,R2,F2,L2,B2>). */
export const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
export const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/**
 * Moves allowed after a move whose face is `last` (0..5, or 6 for "no previous move"): never the
 * same face twice running, and opposite faces only in the order U D, R L, F B.
 */
export const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== last - 3)) for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  }
  return Int8Array.from(out);
});
export const NEXT2 = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))),
);

// ---------------------------------------------------------------- table construction

function moveTable(corners, coord, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cube[apply](BASIC[j]);
        table[i * 18 + j * 3 + k] = COORD[coord].get(cube);
      }
      cube[apply](BASIC[j]);
    }
  }
  return table;
}

function pruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let done = 1;
  for (let depth = 0; done < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (table[i] !== depth) continue;
      for (const m of moves) {
        const j = next(i, m);
        if (table[j] === 255) {
          table[j] = depth + 1;
          done++;
        }
      }
    }
  }
  return table;
}

/**
 * Builds all tables once and returns the engine object the search uses:
 * move tables per coordinate, the URtoUL/UBtoDF merge table, and the four pruning tables.
 * Deterministic; takes about a second.
 */
export function buildEngine() {
  const E = {};
  E.twist = moveTable(true, 'twist', N_TWIST);
  E.flip = moveTable(false, 'flip', N_FLIP);
  E.FRtoBR = moveTable(false, 'FRtoBR', N_FRtoBR);
  E.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  E.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  E.URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  E.UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);

  // Merge URtoUL and UBtoDF into URtoDF (-1 where the two halves name the same edge).
  E.merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            v = -1;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      E.merge[x * 336 + y] = v === -1 ? -1 : COORD.URtoDF.get(b);
    }
  }

  const all = Array.from({ length: 18 }, (_, m) => m);
  E.sliceTwist = pruningTable(N_SLICE1 * N_TWIST, all, (i, m) => {
    const slice = i % N_SLICE1;
    const twist = (i / N_SLICE1) | 0;
    return E.twist[twist * 18 + m] * N_SLICE1 + ((E.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  E.sliceFlip = pruningTable(N_SLICE1 * N_FLIP, all, (i, m) => {
    const slice = i % N_SLICE1;
    const flip = (i / N_SLICE1) | 0;
    return E.flip[flip * 18 + m] * N_SLICE1 + ((E.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  E.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (E.URFtoDLF[c * 18 + m] * N_SLICE2 + E.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  E.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (E.URtoDF[c * 18 + m] * N_SLICE2 + E.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });

  // A third phase-1 projection: exact distance to (twist=0, flip=0) in the combined
  // (twist x flip) coordinate, filled by queue BFS over the two move tables. It ignores the
  // slice, so it is incomparable with the two tables above; maxing all three raises the
  // phase-1 lower bound on roughly a quarter of states, which cuts the enumeration hard.
  E.twistFlip = new Uint8Array(N_TWIST * N_FLIP).fill(255);
  E.twistFlip[0] = 0;
  {
    const queue = new Int32Array(N_TWIST * N_FLIP);
    let qh = 0;
    let qt = 0;
    queue[qt++] = 0;
    while (qh < qt) {
      const cur = queue[qh++];
      const d = E.twistFlip[cur] + 1;
      const twist = (cur / N_FLIP) | 0;
      const flip = cur % N_FLIP;
      for (let m = 0; m < 18; m++) {
        const n = E.twist[twist * 18 + m] * N_FLIP + E.flip[flip * 18 + m];
        if (E.twistFlip[n] === 255) {
          E.twistFlip[n] = d;
          queue[qt++] = n;
        }
      }
    }
  }

  /** Phase-1 distance estimate: exact distance to the subgroup in three projections, maxed. */
  E.dist1 = (flip, twist, slice) =>
    Math.max(
      E.sliceFlip[N_SLICE1 * flip + slice],
      E.sliceTwist[N_SLICE1 * twist + slice],
      E.twistFlip[twist * N_FLIP + flip],
    );
  /** Phase-2 distance estimate inside the subgroup, both projections maxed. */
  E.dist2 = (urtodf, urftodlf, slice2, parity) =>
    Math.max(
      E.sliceURtoDFParity[(N_SLICE2 * urtodf + slice2) * 2 + parity],
      E.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + slice2) * 2 + parity],
    );
  /** All coordinates of a cubie cube the search tracks. */
  E.coordsOf = (cube) => {
    const frtobr = COORD.FRtoBR.get(cube);
    return {
      flip: COORD.flip.get(cube),
      twist: COORD.twist.get(cube),
      frtobr,
      slice: (frtobr / 24) | 0,
      urftodlf: COORD.URFtoDLF.get(cube),
      urtoul: COORD.URtoUL.get(cube),
      ubtodf: COORD.UBtoDF.get(cube),
      parity: cornerParity(cube),
    };
  };
  return E;
}
