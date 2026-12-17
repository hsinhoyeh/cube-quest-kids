/* view.js — a small CSS 3D cube. 27 cubies with 6 squares each; a layer turns
   by prefixing a rotation to the squares that belong to it. */
(function (root) {
  const { STICKERS, GEO, FACES } = root.Cube;
  const css = ([x, y, z]) => [x, -y, z]; // CSS has y pointing down
  const ORIENT = { U: "rotateX(90deg)", D: "rotateX(-90deg)", F: "", B: "rotateY(180deg)", R: "rotateY(90deg)", L: "rotateY(-90deg)" };
  const stickerAt = new Map(STICKERS.map((s, i) => [s.pos.join(",") + s.face, i]));

  class CubeView {
    constructor(el, { size = 60, draggable = false } = {}) {
      this.size = size;
      el.innerHTML = "";
      el.classList.add("scene");
      el.style.width = el.style.height = size * 5.4 + "px";
      this.cube = document.createElement("div");
      this.cube.className = "cube";
      el.appendChild(this.cube);
      this.squares = [];
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 1; y++)
          for (let z = -1; z <= 1; z++)
            for (const face of FACES) this.addSquare([x, y, z], face);
      this.arrow = document.createElement("div");
      this.arrow.className = "arrow";
      this.arrow.hidden = true;
      this.cube.appendChild(this.arrow);
      this.look(-28, -35);
      if (draggable) this.enableDrag(el);
    }

    addSquare(pos, face) {
      const s = this.size;
      const n = GEO[face][0];
      const [cx, cy, cz] = css(pos), [nx, ny, nz] = css(n);
      const el = document.createElement("div");
      el.className = "sq";
      el.style.width = el.style.height = s + "px";
      el.style.margin = `${-s / 2}px 0 0 ${-s / 2}px`;
      const base = `translate3d(${cx * s + (nx * s) / 2}px, ${cy * s + (ny * s) / 2}px, ${cz * s + (nz * s) / 2}px) ${ORIENT[face]}`;
      el.style.transform = base;
      const index = stickerAt.get(pos.join(",") + face);
      if (index !== undefined) el.appendChild(document.createElement("i"));
      this.cube.appendChild(el);
      this.squares.push({ el, base, pos, index });
    }

    // state: 54 face letters (anything else is drawn grey)
    paint(state, highlight = []) {
      const marked = new Set(highlight);
      for (const q of this.squares) {
        if (q.index === undefined) continue;
        q.el.firstChild.className = "c-" + (state[q.index] || "x") + (marked.has(q.index) ? " mark" : "");
      }
    }

    look(x, y) {
      this.angle = [x, y];
      this.cube.style.transform = `rotateX(${x}deg) rotateY(${y}deg)`;
    }

    // pick a viewpoint from which the turning face is visible
    lookAtMove(move) {
      const view = { U: [-30, -35], R: [-25, -40], F: [-25, -25], D: [32, -35], L: [-25, 40], B: [-28, -140] }[move[0]];
      this.look(...view);
    }

    showTurn(move) {
      this.stop();
      const face = move[0], s = this.size;
      const n = GEO[face][0];
      const axis = css(n);
      const degrees = move.endsWith("2") ? 180 : move.endsWith("'") ? -90 : 90;
      const layer = this.squares.filter((q) => q.pos[0] * n[0] + q.pos[1] * n[1] + q.pos[2] * n[2] === 1);
      layer.forEach((q) => q.el.classList.add("turning"));

      this.arrow.hidden = false;
      this.arrow.style.width = this.arrow.style.height = s * 2.4 + "px";
      this.arrow.style.margin = `${-s * 1.2}px 0 0 ${-s * 1.2}px`;
      const lift = `translate3d(${axis[0] * s * 1.75}px, ${axis[1] * s * 1.75}px, ${axis[2] * s * 1.75}px)`;
      this.arrow.style.transform = `${lift} ${ORIENT[face]}${move.endsWith("'") ? " scaleX(-1)" : ""}`;
      this.arrow.innerHTML = `<svg viewBox="0 0 100 100">
        <path d="M50 12 A38 38 0 1 1 12 50" />
        <polygon points="0,56 24,56 12,34" />
        ${move.endsWith("2") ? '<text x="50" y="64">×2</text>' : ""}</svg>`;

      let start = null;
      const DURATION = 1100, PAUSE = 700;
      const frame = (now) => {
        if (start === null) start = now;
        const t = (now - start) % (DURATION + PAUSE * 2);
        const k = Math.min(1, Math.max(0, (t - PAUSE) / DURATION));
        const eased = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        const spin = `rotate3d(${axis.join(",")}, ${degrees * eased}deg) `;
        layer.forEach((q) => (q.el.style.transform = spin + q.base));
        this.timer = requestAnimationFrame(frame);
      };
      this.timer = requestAnimationFrame(frame);
    }

    stop() {
      cancelAnimationFrame(this.timer);
      this.arrow.hidden = true;
      for (const q of this.squares) {
        q.el.classList.remove("turning");
        q.el.style.transform = q.base;
      }
    }

    enableDrag(el) {
      let from = null;
      el.addEventListener("pointerdown", (e) => {
        from = [e.clientX, e.clientY, ...this.angle];
        el.setPointerCapture(e.pointerId);
      });
      el.addEventListener("pointermove", (e) => {
        if (from) this.look(Math.max(-60, Math.min(60, from[2] - (e.clientY - from[1]) / 2)), from[3] + (e.clientX - from[0]) / 2);
      });
      el.addEventListener("pointerup", () => (from = null));
      el.addEventListener("pointercancel", () => (from = null));
    }
  }

  root.CubeView = CubeView;
})(window);
