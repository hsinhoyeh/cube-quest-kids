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
  // "@pro" strings are for ages 10+, which shows no zhuyin
  const kid = Object.entries(STRINGS["zh-tw"]).filter(([k]) => !k.endsWith("@pro"));
  const used = kid.map(([, v]) => v).join("").match(/[\u4e00-\u9fff]/g);
  assert.deepStrictEqual(used.filter((c) => !ZH.CHARS[c]), []);
});

const REAL = { U: [240, 210, 30], R: [235, 115, 20], F: [20, 150, 70], D: [225, 225, 220], L: [180, 25, 35], B: [20, 70, 170] };
// each face photographed separately: its own exposure and colour cast
function photograph(state, rand) {
  const faces = [0, 1, 2, 3, 4, 5].map(() => ({
    light: 0.75 + rand() * 0.35,
    cast: [1 + rand() * 0.08, 0.93 + rand() * 0.1, 0.75 + rand() * 0.25],
  }));
  return state.map((c, i) => {
    const { light, cast } = faces[Math.floor(i / 9)];
    return REAL[c].map((v, ch) => Math.max(0, Math.min(255, v * light * cast[ch] + (rand() - 0.5) * 14)));
  });
}

test("reading: uneven light across faces still gives the right cube", () => {
  const rand = rng(41);
  let right = 0;
  for (let n = 0; n < 20; n++) {
    const state = scrambled(rand);
    if (Colors.read(photograph(state, rand)).state.join("") === state.join("")) right++;
  }
  assert.ok(right >= 19, `${right}/20`);
});

test("reading: a turned face is straightened, and a misread sticker is corrected", () => {
  const rand = rng(31);
  const quarter = [6, 3, 0, 7, 4, 1, 8, 5, 2];
  let turnedOk = 0;
  for (let n = 0; n < 10; n++) {
    const state = scrambled(rand);
    const seen = photograph(state, rand);
    const face = Math.floor(rand() * 6);
    const shot = seen.slice(face * 9, face * 9 + 9);
    quarter.forEach((from, i) => (seen[face * 9 + i] = shot[from]));
    if (Colors.read(seen).state.join("") === state.join("")) turnedOk++;
  }
  assert.ok(turnedOk >= 9, `${turnedOk}/10`);

  // a yellow sticker that looks orange, as under a warm lamp
  const state = scrambled(rand);
  const seen = photograph(state, rand);
  const bad = state.findIndex((c, i) => c === "U" && i % 9 !== 4);
  seen[bad] = REAL.R.slice();
  const result = Colors.read(seen);
  assert.strictEqual(result.state.join(""), state.join(""));
});

test("a really twisted corner is reported, not painted over", () => {
  const state = scrambled(rng(53));
  const slot = Cube.CORNERS[5];
  const twisted = state.slice();
  slot.forEach((i, k) => (twisted[i] = state[slot[(k + 1) % 3]]));
  const result = Colors.read(twisted.map((c) => REAL[c]));
  assert.strictEqual(result.state.join(""), twisted.join(""));
  assert.deepStrictEqual(result.unsure, []);

});

test("a twisted piece: solve around it, and only that piece is left to fix", () => {
  const rand = rng(61);
  for (const slots of [Cube.CORNERS, Cube.EDGES]) {
    for (let n = 0; n < 10; n++) {
      const real = scrambled(rand);
      const slot = slots[Math.floor(rand() * slots.length)];
      const good = real.slice();
      slot.forEach((i, k) => (real[i] = good[slot[(k + 1) % slot.length]]));
      const odd = Cube.repair(real);
      const virtual = Cube.untwist(real, odd);
      const moves = Solver.solve(virtual);
      // the real cube after those moves is solved except where we said
      const after = Cube.apply(real, moves);
      const at = Cube.follow(odd, moves);
      assert.deepStrictEqual(after, Cube.retwist(Cube.solved(), at));
      assert.ok(Cube.isSolved(Cube.untwist(after, at)));
    }
  }
});
