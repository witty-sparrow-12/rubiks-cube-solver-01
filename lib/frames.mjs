// Reference frames for the search: the same cube seen in a different orientation, or inverted.
//
// The two-phase subgroup singles out the U/D axis. A scramble that is awkward for that axis may
// be easy for another, and the inverse cube has a different two-phase landscape again — so the
// solver tries up to six frames (three axes x normal/inverse) and keeps the shortest solution.
// This module is the (verified) bookkeeping: rotating a facelet string, inverting a cubie cube,
// and mapping a solution found in a frame back to the original cube's moves.
//
// Rotations are defined on 3D coordinates. Each facelet has a position (x: L->R, y: D->U,
// z: B->F, each -1..1) and an outward normal; the layout follows cube.mjs's header (faces in
// the order U, R, F, D, L, B, nine facelets row by row as seen from outside, U's picture with
// F at the bottom, D's picture with F at the top).

import { Cube } from './cube.mjs';

const FACE_NORMALS = [
  [0, 1, 0], // U
  [1, 0, 0], // R
  [0, 0, 1], // F
  [0, -1, 0], // D
  [-1, 0, 0], // L
  [0, 0, -1], // B
];

/** Position of facelet (face, row, col), row/col 0..2 as printed in cube.mjs's net. */
function faceletPos(face, r, c) {
  switch (face) {
    case 0: return [c - 1, 1, r - 1]; // U: F at the bottom of the picture
    case 1: return [1, 1 - r, 1 - c]; // R: F to the left of the picture
    case 2: return [c - 1, 1 - r, 1]; // F
    case 3: return [c - 1, -1, 1 - r]; // D: F at the top of the picture
    case 4: return [-1, 1 - r, c - 1]; // L: F to the right of the picture
    case 5: return [1 - c, 1 - r, -1]; // B
    default: throw new Error('face');
  }
}

/** Inverse of faceletPos: the facelet index with this position and normal. */
function faceletIndex(pos, normal) {
  const face = FACE_NORMALS.findIndex((n) => n[0] === normal[0] && n[1] === normal[1] && n[2] === normal[2]);
  const [x, y, z] = pos;
  let r;
  let c;
  switch (face) {
    case 0: r = z + 1; c = x + 1; break;
    case 1: r = 1 - y; c = 1 - z; break;
    case 2: r = 1 - y; c = x + 1; break;
    case 3: r = 1 - z; c = x + 1; break;
    case 4: r = 1 - y; c = z + 1; break;
    case 5: r = 1 - y; c = 1 - x; break;
    default: throw new Error('normal');
  }
  return face * 9 + r * 3 + c;
}

/**
 * A rotation of the whole cube: `apply` maps a vector, `faceMap` says where each face's normal
 * goes (a solution move on face f in the rotated frame is face faceMap^-1... see mapMovesBack).
 */
function makeRotation(apply, faceMap) {
  // perm[j] = i means: rotated facelet string's position j shows original facelet i.
  const perm = new Int8Array(54);
  for (let face = 0; face < 6; face++) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const i = face * 9 + r * 3 + c;
        const j = faceletIndex(apply(faceletPos(face, r, c)), apply(FACE_NORMALS[face]));
        perm[j] = i;
      }
    }
  }
  const invFaceMap = new Int8Array(6);
  for (let f = 0; f < 6; f++) invFaceMap[faceMap[f]] = f;
  return { perm, faceMap, invFaceMap };
}

/** The three axis frames: identity, U/D axis -> R/L axis, U/D axis -> F/B axis. */
export const ROTATIONS = [
  makeRotation((v) => v, [0, 1, 2, 3, 4, 5]),
  makeRotation(([x, y, z]) => [y, -x, z], [1, 3, 2, 4, 0, 5]), // about the F/B axis
  makeRotation(([x, y, z]) => [x, -z, y], [2, 1, 3, 5, 4, 0]), // about the R/L axis
];

/**
 * Rotates a facelet string into the frame. Two steps: permute the facelets by the physical
 * rotation, then rename the colours by where each centre went — in the new grip the centre
 * that rotated into the U position *is* the U centre, so its colour is called U again. The
 * result is a standard facelet string (centres in place) naming the rotated cube.
 */
export function rotateFacelets(s, rot) {
  const FACES = 'URFDLB';
  const out = new Array(54);
  for (let j = 0; j < 54; j++) out[j] = FACES[rot.faceMap[FACES.indexOf(s[rot.perm[j]])]];
  return out.join('');
}

/** Maps moves found in the rotated frame back to the original cube (powers unchanged). */
export function unrotateMoves(moves, rot) {
  return moves.map((m) => rot.invFaceMap[(m / 3) | 0] * 3 + (m % 3));
}

/** The inverse of a cubie cube. */
export function invertCube(cube) {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) {
    inv.cp[cube.cp[i]] = i;
    inv.co[cube.cp[i]] = (3 - cube.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inv.ep[cube.ep[i]] = i;
    inv.eo[cube.ep[i]] = cube.eo[i];
  }
  return inv;
}

/** The move sequence with the inverse effect: reverse order, each power inverted (0<->2, 1->1). */
export function invertMoves(moves) {
  const out = [];
  for (let i = moves.length - 1; i >= 0; i--) {
    const m = moves[i];
    const p = m % 3;
    out.push(((m / 3) | 0) * 3 + (p === 1 ? 1 : 2 - p));
  }
  return out;
}
