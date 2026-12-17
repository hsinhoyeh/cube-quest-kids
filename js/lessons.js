/* lessons.js — beginner layer-by-layer method, one piece at a time.
   White is on D, yellow on U. Each stage searches breadth-first for the shortest
   chain of its own "tricks" (macros) that puts the next piece where it belongs
   without disturbing earlier work. */
(function (root) {
  const Cube = typeof module !== "undefined" ? require("./cube.js") : root.Cube;
  const { facelet, PERM, parse } = Cube;

  // turning the whole cube about the vertical axis renames side faces
  const Y = { U: "U", D: "D", F: "L", L: "B", B: "R", R: "F" };
  const turned = (alg, times) => parse(alg).map((m) => {
    let f = m[0];
    for (let i = 0; i < times; i++) f = Y[f];
    return f + m.slice(1);
  });
  const around = (alg) => [0, 1, 2, 3].map((t) => turned(alg, t));
  const macro = (moves, trick) => {
    moves = parse(moves);
    let to = [...Array(54).keys()];
    for (const m of moves) to = to.map((i) => PERM[m][i]);
    return { moves, trick, to };
  };

  const TOP = ["U", "U2", "U'"].map((m) => macro(m, "top"));
  const BASIC = Cube.MOVES.map((m) => macro(m, "turn"));
  const CORNER = [...TOP, ...around("R U R' U'").map((a) => macro(a, "elevator")),
    ...around("U R U' R'").map((a) => macro(a, "elevator"))];
  const MIDDLE = [...TOP, ...around("U R U' R' U' F' U F").map((a) => macro(a, "moveRight")),
    ...around("U' F' U F U R U' R'").map((a) => macro(a, "moveLeft"))];
  const YCROSS = [...TOP, macro("F R U R' U' F'", "cross")];
  const FISH = [...TOP, macro("R U R' U R U2 R'", "fish"), macro("R U2 R' U' R U' R'", "fish")];
  // the same trick started from a different side of the top layer
  const shifted = (alg, trick) => [[], ["U"], ["U2"], ["U'"]].map((s) =>
    macro([...s, ...parse(alg), ...Cube.inverse(s)], trick));
  const CSWAP = [...TOP, ...shifted("R' F R' B2 R F' R' B2 R2", "cornerSwap")];
  const ESWAP = [...shifted("R U' R U R U R U' R' U' R2", "edgeSwap"),
    ...shifted("R2 U R U R' U' R' U' R' U R'", "edgeSwap")];

  // a piece is tracked by where one of its stickers currently is
  const piece = (names) => names.split(" ").map(facelet);
  const CROSS = ["D2 F8", "D6 R8", "D8 B8", "D4 L8"].map(piece);
  const FIRST = ["D3 F9 R7", "D9 R9 B7", "D7 B9 L7", "D1 L9 F7"].map(piece);
  const SECOND = ["F6 R4", "B4 R6", "B6 L4", "F4 L6"].map(piece);
  const TOP_EDGES = ["U6 R2", "U8 F2", "U4 L2", "U2 B2"].map(piece);
  const TOP_CORNERS = ["U9 R1 F3", "U7 F1 L3", "U1 L1 B3", "U3 B1 R3"].map(piece);

  // where does the sticker of this colour-face now sit?
  function locate(state, pieceHome) {
    const colors = pieceHome.map(Cube.faceOf);
    const slots = pieceHome.length === 3 ? Cube.CORNERS : Cube.EDGES;
    for (const slot of slots) {
      const here = slot.map((i) => state[i]);
      if (colors.every((c) => here.includes(c))) return slot[here.indexOf(colors[0])];
    }
    throw new Error("piece not found");
  }
  const atHome = (state, home) => home.every((i) => state[i] === Cube.faceOf(i));
  const yellowUp = (state, homes) => homes.every((h) => state[h[0]] === "U");

  const STAGES = [
    { id: "whiteCross", pieces: CROSS, done: (s) => CROSS.every((p) => atHome(s, p)) },
    { id: "firstLayer", pieces: FIRST, done: (s) => FIRST.every((p) => atHome(s, p)) },
    { id: "secondLayer", pieces: SECOND, done: (s) => SECOND.every((p) => atHome(s, p)) },
    { id: "yellowCross", done: (s) => yellowUp(s, TOP_EDGES) },
    { id: "yellowFace", done: (s) => yellowUp(s, TOP_CORNERS) },
    { id: "cornerHome", done: (s) => TOP_CORNERS.every((p) => atHome(s, p)) },
    { id: "edgeHome", done: (s) => Cube.isSolved(s) },
  ];

  // index of the first stage still to do; STAGES.length means solved
  function currentStage(state) {
    for (let i = 0; i < STAGES.length; i++) if (!STAGES[i].done(state)) return i;
    return STAGES.length;
  }

  // breadth-first search over the positions of the tracked stickers
  function search(start, macros, goal) {
    const id = (p) => String.fromCharCode(...p.map((x) => x + 48));
    const seen = new Set([id(start)]);
    let frontier = [{ pos: start, path: null }];
    if (goal(start)) return [];
    while (frontier.length) {
      const next = [];
      for (const node of frontier) {
        for (const m of macros) {
          const pos = node.pos.map((i) => m.to[i]);
          const k = id(pos);
          if (seen.has(k)) continue;
          seen.add(k);
          const path = { m, prev: node.path };
          if (goal(pos)) {
            const out = [];
            for (let p = path; p; p = p.prev) out.unshift(p.m);
            return out;
          }
          next.push({ pos, path });
        }
      }
      frontier = next;
    }
    throw new Error("lesson search failed");
  }

  // join "U U" into "U2", and drop "U U'"
  function tidy(steps) {
    const amount = (m) => (m.endsWith("2") ? 2 : m.endsWith("'") ? 3 : 1);
    const out = [];
    for (const step of steps) {
      const last = out[out.length - 1];
      if (last && last.move[0] === step.move[0]) {
        out.pop();
        const total = (amount(last.move) + amount(step.move)) % 4;
        if (total) out.push({ ...step, move: step.move[0] + ["", "", "2", "'"][total] });
      } else out.push(step);
    }
    return out;
  }

  /* Steps that finish one stage. Every step is { move, trick, target }, where
     target lists the sticker colours of the piece being worked on (or null). */
  function solveStage(start, index) {
    let state = Array.from(start);
    const stage = STAGES[index];
    const steps = [];
    const run = (macros, target) => {
      for (const m of macros) {
        for (const move of m.moves) steps.push({ move, trick: m.trick, target });
        state = Cube.apply(state, m.moves);
      }
    };

    if (stage.pieces) {
      const macros = [BASIC, CORNER, MIDDLE][index];
      const left = stage.pieces.slice();
      const placed = left.filter((p) => atHome(state, p));
      for (const p of placed) left.splice(left.indexOf(p), 1);
      while (left.length) {
        // try each remaining piece and take the quickest one first
        let best = null;
        for (const p of left) {
          const tracked = [...placed, p];
          const path = search(tracked.map((h) => locate(state, h)), macros,
            (pos) => pos.every((x, i) => x === tracked[i][0]));
          const cost = path.reduce((n, m) => n + m.moves.length, 0);
          if (!best || cost < best.cost) best = { p, path, cost };
          if (cost === 0) break;
        }
        run(best.path, best.p.map(Cube.faceOf));
        placed.push(best.p);
        left.splice(left.indexOf(best.p), 1);
      }
    } else {
      const [homes, macros, upOnly] = {
        yellowCross: [TOP_EDGES, YCROSS, true],
        yellowFace: [TOP_CORNERS, FISH, true],
        cornerHome: [TOP_CORNERS, CSWAP, false],
        edgeHome: [TOP_EDGES, ESWAP, false],
      }[stage.id];
      const goal = upOnly
        ? (pos) => pos.every((x) => x < 9)
        : (pos) => pos.every((x, i) => x === homes[i][0]);
      run(search(homes.map((h) => locate(state, h)), macros, goal), null);
    }
    return tidy(steps);
  }

  const Lessons = { STAGES, currentStage, solveStage };
  if (typeof module !== "undefined") module.exports = Lessons;
  else root.Lessons = Lessons;
})(typeof self !== "undefined" ? self : this);
