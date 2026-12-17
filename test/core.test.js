const test = require("node:test");
const assert = require("node:assert");
const Cube = require("../js/cube.js");
const Solver = require("../js/solver.js");
const Lessons = require("../js/lessons.js");
const Colors = require("../js/colors.js");

// repeatable random numbers
function rng(seed) {
  return () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
}
const scrambled = (rand) => Cube.apply(Cube.solved(), Cube.scramble(25, rand));

test("moves have the expected order and direction", () => {
  for (const m of "URFDLB") assert.ok(Cube.isSolved(Cube.apply(Cube.solved(), [m, m, m, m])));
  let s = Cube.solved();
  for (let i = 0; i < 6; i++) s = Cube.apply(s, "R U R' U'");
  assert.ok(Cube.isSolved(s));
  // U turns the front row to the left; R lifts the front column to the top
  assert.strictEqual(Cube.apply(Cube.solved(), "U")[Cube.facelet("L1")], "F");
  assert.strictEqual(Cube.apply(Cube.solved(), "R")[Cube.facelet("U3")], "F");
  assert.strictEqual(Cube.apply(Cube.solved(), "F")[Cube.facelet("R1")], "U");
});

test("validate rejects impossible cubes", () => {
  const base = scrambled(rng(7));
  assert.ok(Cube.validate(base).ok);

  const miscounted = base.slice();
  miscounted[0] = miscounted[0] === "U" ? "R" : "U";
  assert.strictEqual(Cube.validate(miscounted).reason, "count");

  const rotate = (s, slot) => {
    const out = s.slice();
    slot.forEach((i, k) => (out[i] = s[slot[(k + 1) % slot.length]]));
    return out;
  };
  assert.strictEqual(Cube.validate(rotate(Cube.solved(), Cube.CORNERS[0])).reason, "twist");
  assert.strictEqual(Cube.validate(rotate(Cube.solved(), Cube.EDGES[0])).reason, "flip");

  const swapped = Cube.solved();
  const [a, b] = Cube.EDGES;
  a.forEach((i, k) => ([swapped[i], swapped[b[k]]] = [swapped[b[k]], swapped[i]]));
  assert.strictEqual(Cube.validate(swapped).reason, "parity");
});

test("quick solve: every scramble solved in at most 23 moves", () => {
  const rand = rng(11);
  Solver.init();
  for (let n = 0; n < 60; n++) {
    const state = scrambled(rand);
    const moves = Solver.solve(state);
    assert.ok(moves.length <= 23, `too long: ${moves.length}`);
    assert.ok(Cube.isSolved(Cube.apply(state, moves)));
  }
  assert.deepStrictEqual(Solver.solve(Cube.solved()), []);
});

test("lessons: seven stages solve every scramble and keep earlier work", () => {
  const rand = rng(23);
  for (let n = 0; n < 200; n++) {
    let state = scrambled(rand);
    let guard = 0;
    while (Lessons.currentStage(state) < Lessons.STAGES.length) {
      const stage = Lessons.currentStage(state);
      state = Cube.apply(state, Lessons.solveStage(state, stage).map((s) => s.move));
      for (let i = 0; i <= stage; i++) {
        assert.ok(Lessons.STAGES[i].done(state), `scramble ${n}: stage ${i} broken after ${stage}`);
      }
      assert.ok(++guard <= 7);
    }
    assert.ok(Cube.isSolved(state));
  }
});

test("colors: centre-referenced classification survives warm light and noise", () => {
  const real = { U: [240, 210, 30], R: [235, 115, 20], F: [20, 150, 70], D: [225, 225, 220], L: [180, 25, 35], B: [20, 70, 170] };
  const rand = rng(5);
  for (let n = 0; n < 40; n++) {
    const state = scrambled(rand);
    const samples = state.map((c) => {
      const shade = 0.75 + rand() * 0.35;
      return real[c].map((v, ch) => Math.max(0, Math.min(255, v * shade * [1.05, 0.95, 0.8][ch] + (rand() - 0.5) * 16)));
    });
    assert.deepStrictEqual(Colors.classify(samples), state);
  }
  for (const [face, rgb] of Object.entries(real)) assert.strictEqual(Colors.guess(rgb), face);
});

test("every Chinese character in the UI has zhuyin, and both languages have the same keys", () => {
  const STRINGS = require("../js/i18n.js");
  const ZH = require("../js/zhuyin.js");
  assert.deepStrictEqual(Object.keys(STRINGS.en).sort(), Object.keys(STRINGS["zh-tw"]).sort());
  const used = Object.values(STRINGS["zh-tw"]).join("").match(/[\u4e00-\u9fff]/g);
  assert.deepStrictEqual(used.filter((c) => !ZH.CHARS[c]), []);
});

test("orient: faces photographed at the wrong angle are turned back", () => {
  const rand = rng(31);
  const quarter = [6, 3, 0, 7, 4, 1, 8, 5, 2];
  let recovered = 0;
  for (let n = 0; n < 30; n++) {
    const real = scrambled(rand);
    const seen = real.slice();
    const face = Math.floor(rand() * 6);
    quarter.forEach((from, i) => (seen[face * 9 + i] = real[face * 9 + from]));
    const fixed = Cube.orient(seen);
    if (fixed && fixed.state.join("") === real.join("")) recovered++;
  }
  assert.ok(recovered >= 28, `recovered ${recovered}/30`);
  assert.deepStrictEqual(Cube.neighbours("F"), { top: "U", bottom: "D", left: "L", right: "R" });
  assert.deepStrictEqual(Cube.neighbours("U"), { top: "B", bottom: "F", left: "L", right: "R" });
});
