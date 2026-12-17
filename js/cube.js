/* cube.js — 3x3 cube model.
   A state is an array of 54 face letters in URFDLB order, row by row as each
   face is seen from outside (U with B on top, D with F on top, sides with U on
   top). Move permutations are derived from 3D geometry: x right, y up, z front. */
(function (root) {
  const FACES = "URFDLB";
  // normal, then the face's "right" and "down" directions
  const GEO = {
    U: [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
    R: [[1, 0, 0], [0, 0, -1], [0, -1, 0]],
    F: [[0, 0, 1], [1, 0, 0], [0, -1, 0]],
    D: [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
    L: [[-1, 0, 0], [0, 0, 1], [0, -1, 0]],
    B: [[0, 0, -1], [-1, 0, 0], [0, -1, 0]],
  };

  const STICKERS = [];
  for (const face of FACES) {
    const [n, right, down] = GEO[face];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const pos = [0, 1, 2].map((i) => n[i] + (c - 1) * right[i] + (r - 1) * down[i]);
        STICKERS.push({ face, pos, n });
      }
    }
  }
  const key = (pos, n) => pos.join(",") + "/" + n.join(",");
  const INDEX = new Map(STICKERS.map((s, i) => [key(s.pos, s.n), i]));

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // clockwise quarter turn, seen from outside the face with normal n
  function rotate(v, n) {
    const d = dot(n, v);
    const cross = [n[1] * v[2] - n[2] * v[1], n[2] * v[0] - n[0] * v[2], n[0] * v[1] - n[1] * v[0]];
    return [0, 1, 2].map((i) => n[i] * d - cross[i]);
  }

  // PERM[move][from] = where the sticker at `from` ends up
  const PERM = {};
  const MOVES = [];
  for (const face of FACES) {
    const n = GEO[face][0];
    const quarter = STICKERS.map((s, i) =>
      dot(s.pos, n) === 1 ? INDEX.get(key(rotate(s.pos, n), rotate(s.n, n))) : i);
    const half = quarter.map((to) => quarter[to]);
    const back = half.map((to) => quarter[to]);
    PERM[face] = quarter;
    PERM[face + "2"] = half;
    PERM[face + "'"] = back;
    MOVES.push(face, face + "2", face + "'");
  }

  function parse(alg) {
    return Array.isArray(alg) ? alg : alg.trim().split(/\s+/).filter(Boolean);
  }
  function apply(state, alg) {
    let cur = Array.from(state);
    for (const m of parse(alg)) {
      const next = new Array(54);
      for (let i = 0; i < 54; i++) next[PERM[m][i]] = cur[i];
      cur = next;
    }
    return cur;
  }
  function inverse(alg) {
    return parse(alg).slice().reverse().map((m) =>
      m.endsWith("'") ? m[0] : m.endsWith("2") ? m : m + "'");
  }

  const solved = () => STICKERS.map((s) => s.face);
  const isSolved = (state) => state.every((c, i) => c === STICKERS[i].face);

  // Slots, each listing its sticker indices. Corners start at the U/D sticker and
  // go clockwise; edges start at the U/D sticker (F/B for the middle layer).
  const facelet = (name) => FACES.indexOf(name[0]) * 9 + Number(name[1]) - 1;
  const CORNERS = ["U9 R1 F3", "U7 F1 L3", "U1 L1 B3", "U3 B1 R3", "D3 F9 R7", "D1 L9 F7", "D7 B9 L7", "D9 R9 B7"]
    .map((s) => s.split(" ").map(facelet));
  const EDGES = ["U6 R2", "U8 F2", "U4 L2", "U2 B2", "D6 R8", "D2 F8", "D4 L8", "D8 B8", "F6 R4", "F4 L6", "B6 L4", "B4 R6"]
    .map((s) => s.split(" ").map(facelet));
  const faceOf = (i) => FACES[Math.floor(i / 9)];

  // state -> piece permutation/orientation, or null if a piece cannot exist
  function toPieces(state) {
    const read = (slots) => {
      const perm = [], ori = [];
      for (const slot of slots) {
        const colors = slot.map((i) => state[i]);
        let found = -1, twist = 0;
        slots.forEach((home, p) => {
          const want = home.map(faceOf);
          for (let o = 0; o < want.length; o++) {
            if (want.every((c, k) => colors[(k + o) % want.length] === c)) { found = p; twist = o; }
          }
        });
        if (found < 0) return null;
        perm.push(found);
        ori.push(twist);
      }
      return [perm, ori];
    };
    const c = read(CORNERS), e = read(EDGES);
    return c && e ? { cp: c[0], co: c[1], ep: e[0], eo: e[1] } : null;
  }

  function parity(perm) {
    let p = 0;
    for (let i = 0; i < perm.length; i++)
      for (let j = i + 1; j < perm.length; j++) if (perm[i] > perm[j]) p ^= 1;
    return p;
  }

  // returns { ok: true } or { ok: false, reason, counts }
  function validate(state) {
    const counts = Object.fromEntries([...FACES].map((f) => [f, 0]));
    for (const c of state) if (c in counts) counts[c]++;
    if ([...FACES].some((f) => counts[f] !== 9)) return { ok: false, reason: "count", counts };
    if ([...FACES].some((f, k) => state[k * 9 + 4] !== f)) return { ok: false, reason: "center" };
    const p = toPieces(state);
    if (!p) return { ok: false, reason: "piece" };
    if (new Set(p.cp).size !== 8 || new Set(p.ep).size !== 12) return { ok: false, reason: "duplicate" };
    if (p.co.reduce((a, b) => a + b) % 3) return { ok: false, reason: "twist" };
    if (p.eo.reduce((a, b) => a + b) % 2) return { ok: false, reason: "flip" };
    if (parity(p.cp) !== parity(p.ep)) return { ok: false, reason: "parity" };
    return { ok: true };
  }

  /* A face photographed at the wrong angle is the usual scanning slip. Find the
     legal cube that needs the fewest faces turned. Returns { state, turned }, or
     null when there is none, or more than one equally good answer. */
  const QUARTER = [6, 3, 0, 7, 4, 1, 8, 5, 2];
  function orient(state) {
    if (validate(state).ok) return { state: Array.from(state), turned: [] };
    const views = [...FACES].map((f, k) => {
      const all = [state.slice(k * 9, k * 9 + 9)];
      for (let t = 1; t < 4; t++) all.push(QUARTER.map((i) => all[t - 1][i]));
      return all;
    });
    let best = 7, answers = new Map();
    for (let n = 1; n < 4096; n++) {
      const turns = views.map((v, k) => (n >> (2 * k)) & 3);
      const count = turns.filter(Boolean).length;
      if (count > best) continue;
      const next = turns.flatMap((t, k) => views[k][t]);
      if (!validate(next).ok) continue;
      if (count < best) { best = count; answers = new Map(); }
      answers.set(next.join(""), { state: next, turned: [...FACES].filter((f, k) => turns[k]) });
    }
    return answers.size === 1 ? [...answers.values()][0] : null;
  }

  // the face on each side of `face` as the camera should see it
  function neighbours(face) {
    const [, right, down] = GEO[face];
    const toward = (v) => [...FACES].find((f) => dot(GEO[f][0], v) === 1);
    const back = (v) => v.map((x) => -x);
    return { top: toward(back(down)), bottom: toward(down), left: toward(back(right)), right: toward(right) };
  }

  function scramble(n = 25, rand = Math.random) {
    const moves = [];
    while (moves.length < n) {
      const m = MOVES[Math.floor(rand() * MOVES.length)];
      if (!moves.length || moves[moves.length - 1][0] !== m[0]) moves.push(m);
    }
    return moves;
  }

  const Cube = {
    FACES, GEO, STICKERS, PERM, MOVES, CORNERS, EDGES, parse, apply, inverse,
    solved, isSolved, toPieces, validate, orient, neighbours, scramble, faceOf, facelet,
  };
  if (typeof module !== "undefined") module.exports = Cube;
  else root.Cube = Cube;
})(typeof self !== "undefined" ? self : this);
