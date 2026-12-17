/* solver.js — Kociemba-style two-phase solver for the quick-solve mode.
   Phase 1 reaches the subgroup <U, D, R2, L2, F2, B2>; phase 2 finishes inside
   it. Tables are built on first use (about a second on a laptop). */
(function (root) {
  const Cube = typeof module !== "undefined" ? require("./cube.js") : root.Cube;

  const MOVES = Cube.MOVES; // grouped by face: q, 2, '
  const PHASE2 = MOVES.map((m, i) => i)
    .filter((i) => "UD".includes(MOVES[i][0]) || MOVES[i].endsWith("2"));

  // each move as a piece permutation: new[i] = old[perm[i]], plus twist/flip
  const PIECES = MOVES.map((m) => Cube.toPieces(Cube.apply(Cube.solved(), m)));

  const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
  function rankPerm(p) {
    let r = 0;
    for (let i = 0; i < p.length; i++) {
      let less = 0;
      for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) less++;
      r += less * FACT[p.length - 1 - i];
    }
    return r;
  }
  function unrankPerm(r, n) {
    const pool = [...Array(n).keys()], out = [];
    for (let i = n - 1; i >= 0; i--) {
      out.push(pool.splice(Math.floor(r / FACT[i]), 1)[0]);
      r %= FACT[i];
    }
    return out;
  }

  function rankOri(o, base) {
    let r = 0;
    for (let i = 0; i < o.length - 1; i++) r = r * base + o[i];
    return r;
  }
  function unrankOri(r, len, base) {
    const o = new Array(len);
    let sum = 0;
    for (let i = len - 2; i >= 0; i--) {
      o[i] = r % base;
      sum += o[i];
      r = Math.floor(r / base);
    }
    o[len - 1] = (base - (sum % base)) % base;
    return o;
  }

  // which 4 of the 12 slots hold middle-layer edges (pieces 8..11)
  const SLICE_SETS = [], SLICE_ID = new Map();
  for (let mask = 0; mask < 4096; mask++) {
    let bits = 0;
    for (let i = 0; i < 12; i++) bits += (mask >> i) & 1;
    if (bits === 4) {
      SLICE_ID.set(mask, SLICE_SETS.length);
      SLICE_SETS.push(mask);
    }
  }
  const sliceOf = (ep) => SLICE_ID.get(ep.reduce((m, p, i) => (p >= 8 ? m | (1 << i) : m), 0));

  function moveTable(size, moves, encode, decode, step) {
    const table = moves.map(() => new Uint16Array(size));
    for (let c = 0; c < size; c++) {
      const value = decode(c);
      moves.forEach((m, k) => (table[k][c] = encode(step(value, PIECES[m]))));
    }
    return table;
  }

  // breadth-first distance over a pair of coordinates
  function pruneTable(tableA, sizeA, tableB, sizeB, goalA, goalB) {
    const dist = new Int8Array(sizeA * sizeB).fill(-1);
    let frontier = [goalA * sizeB + goalB];
    dist[frontier[0]] = 0;
    for (let d = 1; frontier.length; d++) {
      const next = [];
      for (const s of frontier) {
        const a = Math.floor(s / sizeB), b = s % sizeB;
        for (let m = 0; m < tableA.length; m++) {
          const t = tableA[m][a] * sizeB + tableB[m][b];
          if (dist[t] < 0) {
            dist[t] = d;
            next.push(t);
          }
        }
      }
      frontier = next;
    }
    return dist;
  }

  let T = null;
  function init() {
    if (T) return;
    const all = MOVES.map((m, i) => i);
    const twist = moveTable(2187, all, (co) => rankOri(co, 3), (c) => unrankOri(c, 8, 3),
      (co, m) => m.cp.map((from, i) => (co[from] + m.co[i]) % 3));
    const flip = moveTable(2048, all, (eo) => rankOri(eo, 2), (c) => unrankOri(c, 12, 2),
      (eo, m) => m.ep.map((from, i) => (eo[from] + m.eo[i]) % 2));
    const slice = moveTable(495, all, sliceOf, (c) => {
      let next = 8, other = 0;
      return [...Array(12).keys()].map((i) => ((SLICE_SETS[c] >> i) & 1 ? next++ : other++));
    }, (ep, m) => m.ep.map((from) => ep[from]));

    const corner = moveTable(40320, PHASE2, rankPerm, (c) => unrankPerm(c, 8),
      (p, m) => m.cp.map((from) => p[from]));
    const udEdge = moveTable(40320, PHASE2, rankPerm, (c) => unrankPerm(c, 8),
      (p, m) => m.ep.slice(0, 8).map((from) => p[from]));
    const midEdge = moveTable(24, PHASE2, rankPerm, (c) => unrankPerm(c, 4),
      (p, m) => m.ep.slice(8).map((from) => p[from - 8]));

    const solvedSlice = SLICE_ID.get(0xf00);
    T = {
      twist, flip, slice, corner, udEdge, midEdge, solvedSlice,
      p1a: pruneTable(twist, 2187, slice, 495, 0, solvedSlice),
      p1b: pruneTable(flip, 2048, slice, 495, 0, solvedSlice),
      p2a: pruneTable(corner, 40320, midEdge, 24, 0, 0),
      p2b: pruneTable(udEdge, 40320, midEdge, 24, 0, 0),
    };
  }

  // skip a face twice in a row, and fix the order of opposite faces
  function redundant(move, last) {
    if (last < 0) return false;
    const f = Math.floor(move / 3), g = Math.floor(last / 3);
    return f === g || f === g - 3;
  }

  function phase2(c, u, s, depth, last, path) {
    if (depth === 0) return c === 0 && u === 0 && s === 0;
    for (let k = 0; k < PHASE2.length; k++) {
      const m = PHASE2[k];
      if (redundant(m, last)) continue;
      const c2 = T.corner[k][c], u2 = T.udEdge[k][u], s2 = T.midEdge[k][s];
      if (T.p2a[c2 * 24 + s2] >= depth || T.p2b[u2 * 24 + s2] >= depth) continue;
      path.push(m);
      if (phase2(c2, u2, s2, depth - 1, m, path)) return true;
      path.pop();
    }
    return false;
  }

  function solve(state, maxLength = 23) {
    const check = Cube.validate(state);
    if (!check.ok) throw new Error("invalid cube: " + check.reason);
    if (Cube.isSolved(state)) return [];
    init();
    const start = Cube.toPieces(state);
    const path = [];

    function finish() {
      let p = start;
      for (const i of path) {
        const m = PIECES[i];
        p = { cp: m.cp.map((f) => p.cp[f]), ep: m.ep.map((f) => p.ep[f]) };
      }
      const c = rankPerm(p.cp), u = rankPerm(p.ep.slice(0, 8));
      const s = rankPerm(p.ep.slice(8).map((x) => x - 8));
      const limit = Math.min(maxLength - path.length, 18);
      for (let d = Math.max(T.p2a[c * 24 + s], T.p2b[u * 24 + s]); d <= limit; d++) {
        const tail = [];
        if (phase2(c, u, s, d, path.length ? path[path.length - 1] : -1, tail)) {
          path.push(...tail);
          return true;
        }
      }
      return false;
    }

    function phase1(t, f, s, depth, last) {
      if (depth === 0) {
        // a phase-1 ending with a phase-2 move was already tried one depth earlier
        if (t || f || s !== T.solvedSlice || (last >= 0 && PHASE2.includes(last))) return false;
        return finish();
      }
      for (let m = 0; m < MOVES.length; m++) {
        if (redundant(m, last)) continue;
        const t2 = T.twist[m][t], f2 = T.flip[m][f], s2 = T.slice[m][s];
        if (T.p1a[t2 * 495 + s2] >= depth || T.p1b[f2 * 495 + s2] >= depth) continue;
        path.push(m);
        if (phase1(t2, f2, s2, depth - 1, m)) return true;
        path.pop();
      }
      return false;
    }

    const t = rankOri(start.co, 3), f = rankOri(start.eo, 2), s = sliceOf(start.ep);
    for (let depth = 0; depth <= maxLength; depth++) {
      if (phase1(t, f, s, depth, -1)) return path.map((i) => MOVES[i]);
    }
    throw new Error("no solution found");
  }

  const Solver = { init, solve };
  if (typeof module !== "undefined") module.exports = Solver;
  else root.Solver = Solver;
})(typeof self !== "undefined" ? self : this);
