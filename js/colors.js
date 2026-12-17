/* colors.js — turn camera pixels into cube colours.
   While aiming we guess from fixed hue ranges. Once all six faces are captured
   we learn the colours from this cube in this light, give each colour exactly
   nine stickers, and use the fact that every real piece appears only once. */
(function (root) {
  const Cube = typeof module !== "undefined" ? require("./cube.js") : root.Cube;
  const FACES = "URFDLB";

  function hsv([r, g, b]) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d) {
      if (max === r) h = ((g - b) / d + 6) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
    }
    return [h * 60, max ? d / max : 0, max / 255];
  }

  // standard colour scheme with yellow up and green in front
  function guess(rgb) {
    const [h, s] = hsv(rgb);
    if (s < 0.28) return "D"; // white
    if (h < 14 || h >= 330) return "L"; // red
    if (h < 40) return "R"; // orange
    if (h < 80) return "U"; // yellow
    if (h < 180) return "F"; // green
    return "B"; // blue
  }

  /* Colour as channel ratios: a shadow scales all three channels alike, so it
     barely moves these, and orange and yellow sit far apart on red/green.
     Brightness gets only a little weight. */
  function feature([r, g, b]) {
    const lin = (v) => {
      v /= 255;
      return (v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92) + 0.02;
    };
    const R = lin(r), G = lin(g), B = lin(b);
    return [Math.log(R / G), Math.log(G / B), 0.25 * Math.log(R + G + B)];
  }
  const distance = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

  // cheapest one-to-one pairing of rows with columns (Hungarian method)
  function assign(cost) {
    const n = cost.length;
    const u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0), owner = new Array(n + 1).fill(0), way = [];
    for (let i = 1; i <= n; i++) {
      owner[0] = i;
      let j0 = 0;
      const min = new Array(n + 1).fill(Infinity), used = new Array(n + 1).fill(false);
      do {
        used[j0] = true;
        const i0 = owner[j0];
        let delta = Infinity, j1 = 0;
        for (let j = 1; j <= n; j++) {
          if (used[j]) continue;
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < min[j]) { min[j] = cur; way[j] = j0; }
          if (min[j] < delta) { delta = min[j]; j1 = j; }
        }
        for (let j = 0; j <= n; j++) {
          if (used[j]) { u[owner[j]] += delta; v[j] -= delta; }
          else min[j] -= delta;
        }
        j0 = j1;
      } while (owner[j0]);
      do {
        owner[j0] = owner[way[j0]];
        j0 = way[j0];
      } while (j0);
    }
    const out = new Array(n);
    for (let j = 1; j <= n; j++) out[owner[j] - 1] = j - 1;
    return out;
  }

  /* Nine of each colour, judged against colours learned from this very cube.
     Start from the centre stickers, then refine with all nine of each. */
  function cluster(samples) {
    const feats = samples.map(feature);
    let refs = [...FACES].map((f, k) => feats[k * 9 + 4]);
    const free = [...Array(54).keys()].filter((i) => i % 9 !== 4);
    let out;
    for (let round = 0; round < 6; round++) {
      // eight places per colour besides the centre
      const picked = assign(free.map((i) => Array.from({ length: 48 }, (_, c) => distance(feats[i], refs[c >> 3]))));
      out = new Array(54);
      for (let k = 0; k < 6; k++) out[k * 9 + 4] = FACES[k];
      free.forEach((i, n) => (out[i] = FACES[picked[n] >> 3]));
      refs = [...FACES].map((f) => {
        const mine = feats.filter((x, i) => out[i] === f);
        return [0, 1, 2].map((d) => mine.reduce((sum, x) => sum + x[d], 0) / mine.length);
      });
    }
    return { out, cost: feats.map((x) => refs.map((ref) => distance(x, ref))) };
  }

  const classify = (samples) => cluster(samples).out;

  /* Which real pieces fit the colours best? at[p] is the sample sitting at
     position p, so a face photographed at an angle is just another `at`. */
  function match(slots, cost, at) {
    const size = slots[0].length;
    const want = slots.map((s) => s.map((i) => FACES.indexOf(Cube.faceOf(i))));
    const price = (s, p, o) => {
      let sum = 0;
      for (let k = 0; k < size; k++) sum += cost[at[slots[s][(k + o) % size]]][want[p][k]];
      return sum;
    };
    const ori = [];
    const table = slots.map((_, s) => slots.map((__, p) => {
      let best = 0, low = Infinity;
      for (let o = 0; o < size; o++) {
        const c = price(s, p, o);
        if (c < low) { low = c; best = o; }
      }
      (ori[s] ||= [])[p] = best;
      return low;
    }));
    const perm = assign(table);
    return {
      slots, size, price, perm,
      ori: perm.map((p, s) => ori[s][p]),
      total: perm.reduce((sum, p, s) => sum + table[s][p], 0),
    };
  }

  // make twist, flip and parity possible, changing as little as possible
  function makeLegal(corners, edges) {
    let extra = 0;
    const parity = (p) => p.reduce((n, a, i) => n + p.slice(i + 1).filter((b) => b < a).length, 0) % 2;
    if (parity(corners.perm) !== parity(edges.perm)) {
      let best = null;
      for (const m of [corners, edges]) {
        for (let a = 0; a < m.perm.length; a++) {
          for (let b = a + 1; b < m.perm.length; b++) {
            const c = m.price(a, m.perm[b], m.ori[a]) + m.price(b, m.perm[a], m.ori[b])
              - m.price(a, m.perm[a], m.ori[a]) - m.price(b, m.perm[b], m.ori[b]);
            if (!best || c < best.c) best = { m, a, b, c };
          }
        }
      }
      const { m, a, b } = best;
      [m.perm[a], m.perm[b]] = [m.perm[b], m.perm[a]];
      extra += best.c;
    }
    for (const m of [corners, edges]) {
      const off = m.ori.reduce((x, y) => x + y) % m.size;
      if (!off) continue;
      let best = null;
      m.perm.forEach((p, s) => {
        const o = (m.ori[s] + m.size - off) % m.size;
        const c = m.price(s, p, o) - m.price(s, p, m.ori[s]);
        if (!best || c < best.c) best = { s, o, c };
      });
      m.ori[best.s] = best.o;
      extra += best.c;
    }
    return extra;
  }

  const QUARTER = [6, 3, 0, 7, 4, 1, 8, 5, 2];
  const TURNS = [[0, 1, 2, 3, 4, 5, 6, 7, 8]];
  for (let t = 1; t < 4; t++) TURNS.push(QUARTER.map((i) => TURNS[t - 1][i]));
  const MAX_CHANGES = 6;

  /* samples: 54 [r,g,b] in URFDLB order.
     Returns { state, turned: faces straightened, unsure: stickers corrected }.
     If only a very different cube would be legal, something else went wrong
     (say a face shot twice), so the plain reading is returned unchanged. */
  function read(samples) {
    const { out: raw, cost } = cluster(samples);
    const found = [];
    for (let n = 0; n < 4096; n++) {
      const turns = [0, 1, 2, 3, 4, 5].map((k) => (n >> (2 * k)) & 3);
      const at = turns.flatMap((t, k) => TURNS[t].map((i) => k * 9 + i));
      const corners = match(Cube.CORNERS, cost, at), edges = match(Cube.EDGES, cost, at);
      // a slight preference for leaving faces as photographed
      const penalty = 0.05 * turns.filter(Boolean).length;
      found.push({ turns, at, corners, edges, score: corners.total + edges.total + penalty });
    }
    found.sort((a, b) => a.score - b.score);
    // Real pieces, but one twisted or flipped: that is how the cube in the hand
    // is, so report it instead of repainting true colours.
    const seen = found[0].at.map((p) => raw[p]);
    if (["twist", "flip"].includes(Cube.validate(seen).reason)) {
      return { state: seen, turned: [...FACES].filter((f, k) => found[0].turns[k]), unsure: [] };
    }
    let best = null;
    for (const f of found.slice(0, 24)) {
      f.score += makeLegal(f.corners, f.edges);
      if (!best || f.score < best.score) best = f;
    }
    const state = Cube.solved();
    for (const m of [best.corners, best.edges]) {
      m.slots.forEach((slot, s) => {
        const home = m.slots[m.perm[s]];
        for (let k = 0; k < m.size; k++) state[slot[(k + m.ori[s]) % m.size]] = Cube.faceOf(home[k]);
      });
    }
    const unsure = [...Array(54).keys()].filter((p) => state[p] !== raw[best.at[p]]);
    if (unsure.length > MAX_CHANGES) return { state: raw, turned: [], unsure: [] };
    return { state, turned: [...FACES].filter((f, k) => best.turns[k]), unsure };
  }

  const Colors = { hsv, guess, feature, classify, read };
  if (typeof module !== "undefined") module.exports = Colors;
  else root.Colors = Colors;
})(typeof self !== "undefined" ? self : this);
