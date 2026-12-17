/* Runs the two-phase solver off the main thread so the screen stays lively. */
importScripts("cube.js", "solver.js");
self.onmessage = (e) => {
  try {
    self.postMessage({ moves: self.Solver.solve(e.data) });
  } catch (err) {
    self.postMessage({ error: String(err.message || err) });
  }
};
