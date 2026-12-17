/* app.js — screens and the flow: scan → check colours → pick a mode → follow. */
(function () {
  const { Cube, Lessons, Colors, I18N, CubeView, Scanner, Solver } = window;
  const $ = (id) => document.getElementById(id);
  const t = (key, vars) => I18N.t(key, vars);
  const say = (el, key, vars) => (key ? I18N.set(el, key, vars) : (el.textContent = ""));

  // capture order, and which colour is on top while showing each face
  const SCAN_ORDER = [["F", "U"], ["R", "U"], ["B", "U"], ["L", "U"], ["U", "B"], ["D", "F"]];
  const HINT_VIEW = { F: [0, 0], R: [0, -90], B: [0, -180], L: [0, -270], U: [-90, -360], D: [90, -360] };

  let screen = "home";
  let state = null; // 54 letters, null entries while colouring by hand
  let samples = []; // camera readings, per face letter
  let photos = {}; // what the camera saw, per face letter
  let straightened = false;
  let unsure = new Set(); // stickers corrected by the reader, worth a second look
  let scanAt = 0, retakeOnly = false, warned = false;
  let brush = "D";
  let odd = null; // a twisted corner or flipped edge still to be fixed by hand
  let play = null; // { steps, at, start, mode, stage }

  const scanner = new Scanner($("video"));
  const views = {
    home: new CubeView($("homeCube"), { size: 34, draggable: true }),
    hint: new CubeView($("hintCube"), { size: 22 }),
    goal: new CubeView($("goalCube"), { size: 40, draggable: true }),
    play: new CubeView($("playCube"), { size: 56, draggable: true }),
    done: new CubeView($("doneCube"), { size: 40, draggable: true }),
  };

  function loadProgress() {
    try { return new Set(JSON.parse(localStorage.getItem("cqk_progress")) || []); } catch (e) { return new Set(); }
  }
  function saveStage(id) {
    const passed = loadProgress().add(id);
    try { localStorage.setItem("cqk_progress", JSON.stringify([...passed])); } catch (e) { /* storage blocked */ }
  }

  function show(name) {
    if (screen === "scan" && name !== "scan") { scanner.stop(); clearInterval(liveTimer); }
    if (name !== "play") views.play.stop();
    screen = name;
    for (const s of document.querySelectorAll(".screen")) s.hidden = s.id !== name;
    render();
    window.scrollTo(0, 0);
  }

  function render() {
    document.querySelectorAll("[data-i18n]").forEach((el) => say(el, el.dataset.i18n));
    $("langBtn").textContent = I18N.lang === "en" ? "中文" : "EN";
    const pro = I18N.age === "pro";
    document.body.classList.toggle("pro", pro);
    $("ageBtn").textContent = pro ? "10+" : "6–9";
    $("ageKid").setAttribute("aria-pressed", !pro);
    $("agePro").setAttribute("aria-pressed", pro);
    ({ home: renderHome, scan: renderScan, review: renderReview, mode: renderMode, intro: renderIntro, play: renderPlay, done: renderDone }[screen] || (() => {}))();
  }

  function renderHome() {
    views.home.paint(Cube.solved());
  }

  /* ---------- scanning ---------- */

  let liveTimer = null;

  function startScan(face) {
    retakeOnly = face !== undefined;
    scanAt = retakeOnly ? SCAN_ORDER.findIndex(([f]) => f === face) : 0;
    if (!retakeOnly) { samples = {}; photos = {}; }
    warned = false;
    show("scan");
    say($("scanWarn"));
    say($("cameraMsg"), "cameraStarting");
    scanner.start().then(() => say($("cameraMsg")), () => say($("cameraMsg"), "cameraError"));
    clearInterval(liveTimer);
    liveTimer = setInterval(liveDots, 250);
  }

  function renderScan() {
    const [face, top] = SCAN_ORDER[scanAt];
    say($("scanStep"), "scanStep", { n: scanAt + 1 });
    say($("scanFace"), "scanFace", { center: t("color_" + face), top: t("color_" + top) });
    $("retakeBtn").hidden = retakeOnly || scanAt === 0;
    // the little cube turns to show how to hold yours
    const centers = new Array(54);
    [...Cube.FACES].forEach((f, k) => (centers[k * 9 + 4] = f));
    views.hint.paint(centers);
    views.hint.look(...HINT_VIEW[face]);
  }

  function liveDots() {
    const rgb = scanner.sample();
    [...$("guide").children].forEach((cell, i) => {
      // the preview is flipped for webcams, so flip the dots with it
      const from = scanner.mirrored ? i - (i % 3) + (2 - (i % 3)) : i;
      cell.firstChild.className = rgb ? "c-" + Colors.guess(rgb[from]) : "";
    });
  }

  function capture() {
    const rgb = scanner.sample();
    if (!rgb) return;
    const [face] = SCAN_ORDER[scanAt];
    if (Colors.guess(rgb[4]) !== face && !warned) {
      warned = true;
      return say($("scanWarn"), "centerWrong", { center: t("color_" + face) });
    }
    warned = false;
    say($("scanWarn"));
    samples[face] = rgb;
    photos[face] = scanner.snapshot();
    if (!retakeOnly && scanAt < SCAN_ORDER.length - 1) {
      scanAt++;
      return renderScan();
    }
    const all = Object.keys(samples).length === 6
      ? Colors.read([...Cube.FACES].flatMap((f) => samples[f]))
      : null;
    if (!retakeOnly) {
      state = all.state;
      unsure = new Set(all.unsure);
      straightened = all.turned.length > 0;
    } else {
      // only replace the retaken face, so fixes made elsewhere survive
      const k = Cube.FACES.indexOf(face);
      rgb.forEach((v, i) => {
        state[k * 9 + i] = all ? all.state[k * 9 + i] : i === 4 ? face : Colors.guess(v);
        unsure.delete(k * 9 + i);
        if (all && all.unsure.includes(k * 9 + i)) unsure.add(k * 9 + i);
      });
      straightened = false;
    }
    show("review");
  }

  function blankState() {
    return Array.from({ length: 54 }, (_, i) => (i % 9 === 4 ? Cube.faceOf(i) : null));
  }

  /* ---------- review ---------- */

  const NET = { U: [3, 0], L: [0, 3], F: [3, 3], R: [6, 3], B: [9, 3], D: [3, 6] };

  function renderReview() {
    const net = $("net");
    net.innerHTML = "";
    for (let i = 0; i < 54; i++) {
      const face = Cube.faceOf(i), [x, y] = NET[face], n = i % 9;
      const cell = document.createElement("button");
      cell.className = "cell c-" + (state[i] || "x") + (n === 4 ? " center" : "") + (unsure.has(i) ? " unsure" : "");
      cell.style.gridColumn = x + (n % 3) + 1;
      cell.style.gridRow = y + Math.floor(n / 3) + 1;
      cell.setAttribute("aria-label", t("color_" + face) + " " + (n + 1));
      if (n === 4) cell.textContent = "📷";
      else if (unsure.has(i)) cell.textContent = "?";
      cell.onclick = () => {
        if (n === 4) return startScan(face);
        state[i] = brush;
        unsure.delete(i);
        say($("reviewWarn"));
        renderReview();
      };
      net.appendChild(cell);
    }
    const palette = $("palette");
    palette.innerHTML = "";
    for (const c of Cube.FACES) {
      const count = state.filter((s) => s === c).length;
      const b = document.createElement("button");
      b.className = "swatch c-" + c + (c === brush ? " active" : "") + (count !== 9 ? " off" : "");
      b.setAttribute("aria-label", t("color_" + c));
      b.textContent = count;
      b.onclick = () => { brush = c; renderReview(); };
      palette.appendChild(b);
    }
    const strip = $("photos");
    strip.innerHTML = "";
    for (const f of Cube.FACES) {
      if (!photos[f]) continue;
      const b = document.createElement("button");
      b.className = "photo";
      b.setAttribute("aria-label", t("color_" + f));
      const img = document.createElement("img");
      img.src = photos[f];
      img.alt = "";
      const dot = document.createElement("i");
      dot.className = "c-" + f;
      b.append(img, dot);
      b.onclick = () => startScan(f);
      strip.appendChild(b);
    }
    say($("reviewNote"), unsure.size ? "unsureHint" : straightened ? "straightened" : strip.children.length ? "photoHint" : null);
    $("copyBtn").hidden = Object.keys(samples).length !== 6;
  }

  function confirmColors() {
    const check = Cube.validate(state);
    odd = check.ok ? null : Cube.repair(state);
    if (odd) state = Cube.untwist(state, odd);
    else if (!check.ok) return say($("reviewWarn"), check.reason === "count" ? "err_count" : "err_impossible");
    say($("reviewWarn"));
    say($("modeWarn"), odd ? "oddNote" : null);
    if (odd && Cube.isSolved(state)) return show("done"); // only the twist is left
    show("mode");
  }

  /* ---------- modes ---------- */

  function renderMode() {
    const passed = loadProgress();
    const current = Lessons.currentStage(state);
    const list = $("stages");
    list.innerHTML = "";
    Lessons.STAGES.forEach((stage, i) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.className = i === current ? "current" : "";
      const mark = passed.has(stage.id) ? "⭐" : i < current ? "✅" : i === current ? "👉" : "🔒";
      const label = document.createElement("span");
      say(label, "stage_" + stage.id);
      b.append(mark + " " + (i + 1) + ". ", label);
      b.onclick = () => {
        if (i > current) return say($("modeWarn"), "needStage", { n: current + 1 });
        if (i < current) return say($("modeWarn"), current === 7 ? "alreadySolved" : "alreadyDone");
        startStage(i);
      };
      li.appendChild(b);
      list.appendChild(li);
    });
  }

  function startStage(index) {
    play = { mode: "lesson", stage: index, odd, start: state.slice(), steps: Lessons.solveStage(state, index), at: 0 };
    show("intro");
  }

  // a cube that only colours what this stage is about
  function goalState(index) {
    const solved = Cube.solved();
    const keep = new Set([4, 13, 22, 31, 40, 49]);
    const F2L = [...Array(54).keys()].filter((i) => Cube.STICKERS[i].pos[1] < 1 && !(index < 2 && Cube.STICKERS[i].pos[1] === 0));
    if (index === 0) Cube.EDGES.slice(4, 8).forEach((e) => e.forEach((i) => keep.add(i)));
    else F2L.forEach((i) => keep.add(i));
    if (index === 3) [1, 3, 5, 7].forEach((i) => keep.add(i));
    if (index === 4) for (let i = 0; i < 9; i++) keep.add(i);
    if (index === 5) Cube.CORNERS.slice(0, 4).forEach((c) => c.forEach((i) => keep.add(i)));
    if (index === 6) return solved;
    return solved.map((c, i) => (keep.has(i) ? c : null));
  }

  function renderIntro() {
    const stage = Lessons.STAGES[play.stage];
    say($("introNum"), "stageN", { n: play.stage + 1 });
    say($("introName"), "stage_" + stage.id);
    say($("introText"), "about_" + stage.id);
    views.goal.paint(goalState(play.stage));
    // the first three goals live on the bottom, so look from below
    views.goal.look(play.stage < 3 ? 32 : -30, -35);
  }

  function quickSolve() {
    if (Cube.isSolved(state)) return say($("modeWarn"), "alreadySolved");
    show("busy");
    const from = state.slice();
    const begin = (moves) => {
      if (screen !== "busy") return;
      play = { mode: "quick", odd, start: from, steps: moves.map((move) => ({ move })), at: 0 };
      show("play");
    };
    // no workers on file:// pages, so fall back to solving here
    const inline = () => setTimeout(() => begin(Solver.solve(from)), 50);
    try {
      const worker = new Worker("js/solver-worker.js");
      worker.onmessage = (e) => {
        worker.terminate();
        if (e.data.moves) begin(e.data.moves);
        else show("mode");
      };
      worker.onerror = () => { worker.terminate(); inline(); };
      worker.postMessage(from);
    } catch (e) {
      inline();
    }
  }

  /* ---------- following along ---------- */

  // where the highlighted piece sits in this state
  function findPiece(s, colors) {
    const slot = [...Cube.CORNERS, ...Cube.EDGES].find((sl) =>
      sl.length === colors.length && colors.every((c) => sl.some((i) => s[i] === c)));
    return slot || [];
  }

  function renderPlay() {
    const step = play.steps[play.at];
    const made = play.steps.slice(0, play.at).map((s) => s.move);
    state = Cube.apply(play.start, made);
    // always draw the cube as it really is, twisted piece included
    const real = play.odd ? Cube.retwist(state, Cube.follow(play.odd, made)) : state;
    views.play.stop();
    views.play.paint(real, step.target ? findPiece(state, step.target) : []);
    views.play.lookAtMove(step.move);
    views.play.showTurn(step.move);
    say($("progress"), "progress", { n: play.at + 1, total: play.steps.length });
    $("barFill").style.width = (play.at / play.steps.length) * 100 + "%";
    const pro = I18N.age === "pro";
    const notation = (m) => m.replace("'", "′");
    if (pro) $("moveText").textContent = notation(step.move);
    else say($("moveText"), "move_" + step.move);
    const sub = $("moveSub");
    sub.textContent = "";
    if (pro) {
      const line = document.createElement("div");
      say(line, "move_" + step.move);
      sub.appendChild(line);
    }
    $("seqBox").hidden = $("legend").hidden = !pro;
    const seq = $("seq");
    seq.textContent = "";
    if (pro) play.steps.forEach((s, i) => {
      const chip = document.createElement("button");
      chip.textContent = notation(s.move);
      chip.className = i < play.at ? "done" : i === play.at ? "now" : "";
      chip.onclick = () => { play.at = i; say($("playWarn")); renderPlay(); };
      seq.appendChild(chip);
    });
    if (step.target) {
      const line = document.createElement("div");
      const names = step.target.map((c) => t("color_" + c));
      const piece = I18N.lang === "en" ? names.join("-") : names.join("");
      say(line, "moving", { piece });
      sub.appendChild(line);
    }
    if (step.trick) {
      const line = document.createElement("div");
      say(line, "trick_" + step.trick);
      sub.appendChild(line);
    }
    $("prevBtn").disabled = play.at === 0;
  }

  function nextStep() {
    say($("playWarn"));
    if (play.at < play.steps.length - 1) {
      play.at++;
      return renderPlay();
    }
    const made = play.steps.map((s) => s.move);
    state = Cube.apply(play.start, made);
    if (play.odd) odd = Cube.follow(play.odd, made);
    if (play.mode === "lesson") {
      // a later level can turn out to be done already; it counts too
      Lessons.STAGES.slice(play.stage, Lessons.currentStage(state)).forEach((s) => saveStage(s.id));
    }
    show("done");
  }

  function prevStep() {
    if (play.at === 0) return;
    play.at--;
    renderPlay();
    say($("playWarn"), "undoFirst");
  }

  function renderDone() {
    const solved = Cube.isSolved(state);
    const fix = solved && odd; // everything is home except the twisted piece
    const real = odd ? Cube.retwist(state, odd) : state;
    say($("doneText"), fix ? "final_" + (odd.at.length === 2 ? "flip" : odd.shift === 2 ? "cw" : "ccw")
      : solved ? "solved" : "stageClear");
    views.done.paint(real, fix ? odd.at : []);
    if (fix) {
      // turn the model until that piece faces the player
      const [x, y, z] = Cube.STICKERS[odd.at[0]].pos;
      views.done.look(y < 0 ? 32 : -30, (-Math.atan2(x, z) * 180) / Math.PI);
    } else views.done.look(-28, -35);
    $("fixedBtn").hidden = !fix;
    $("nextStageBtn").hidden = solved;
  }

  /* ---------- wiring ---------- */

  $("guide").innerHTML = "<span><i></i></span>".repeat(9);
  $("homeBtn").onclick = () => show("home");
  const setAge = (age) => { I18N.setAge(age); redraw(); };
  $("ageBtn").onclick = () => setAge(I18N.age === "pro" ? "kid" : "pro");
  $("ageKid").onclick = () => setAge("kid");
  $("agePro").onclick = () => setAge("pro");
  $("langBtn").onclick = () => {
    I18N.setLang(I18N.lang === "en" ? "zh-tw" : "en");
    redraw();
  };
  // show the current screen again in the chosen language and age mode
  function redraw() {
    for (const id of ["scanWarn", "reviewWarn", "modeWarn", "playWarn", "cameraMsg"]) say($(id));
    render();
  }
  $("startBtn").onclick = () => startScan();
  $("manualBtn").onclick = () => { samples = {}; photos = {}; straightened = false; unsure.clear(); state = blankState(); show("review"); };
  $("demoBtn").onclick = () => { samples = {}; photos = {}; straightened = false; unsure.clear(); state = Cube.apply(Cube.solved(), Cube.scramble()); show("review"); };
  $("captureBtn").onclick = capture;
  $("retakeBtn").onclick = () => { scanAt--; warned = false; say($("scanWarn")); renderScan(); };
  $("skipBtn").onclick = () => {
    if (!retakeOnly) state = blankState();
    show("review");
  };
  $("confirmBtn").onclick = confirmColors;
  // the sampled colour numbers only (no pictures), for reporting a bad reading
  $("copyBtn").onclick = () => {
    const report = JSON.stringify({
      samples: [...Cube.FACES].flatMap((f) => samples[f]),
      shown: state.map((c) => c || "-").join(""),
    });
    const done = (key) => say($("reviewWarn"), key);
    if (!navigator.clipboard) return done("copyFailed");
    navigator.clipboard.writeText(report).then(() => done("copied"), () => done("copyFailed"));
  };
  $("rescanBtn").onclick = () => startScan();
  $("quickBtn").onclick = quickSolve;
  $("goBtn").onclick = () => {
    if (play.steps.length) return show("play");
    saveStage(Lessons.STAGES[play.stage].id);
    show("done");
  };
  $("nextBtn").onclick = nextStep;
  $("prevBtn").onclick = prevStep;
  $("wrongBtn").onclick = () => startScan();
  $("nextStageBtn").onclick = () => startStage(Lessons.currentStage(state));
  $("fixedBtn").onclick = () => { odd = null; renderDone(); };
  $("menuBtn").onclick = () => show("mode");

  // don't leave the camera on in a background tab
  document.addEventListener("visibilitychange", () => {
    if (screen !== "scan") return;
    if (document.hidden) scanner.stop();
    else scanner.start().then(() => say($("cameraMsg")), () => say($("cameraMsg"), "cameraError"));
  });

  I18N.init();
  show("home");
})();
