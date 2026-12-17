/* scan.js — camera preview and sticker sampling. Frames never leave the page. */
(function (root) {
  const GRID = 0.7; // share of the square preview covered by the 3x3 guide

  class Scanner {
    constructor(video) {
      this.video = video;
      this.canvas = document.createElement("canvas");
      this.canvas.width = this.canvas.height = 150;
      this.stream = null;
      this.mirrored = false;
      this.wanted = false;
    }

    async start() {
      this.wanted = true;
      if (this.stream) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      // the user may have left the scan screen while the browser was asking
      if (!this.wanted || this.stream) return stream.getTracks().forEach((t) => t.stop());
      this.stream = stream;
      this.video.srcObject = stream;
      // webcams and front cameras preview like a mirror; sampling stays unflipped
      this.mirrored = stream.getVideoTracks()[0].getSettings().facingMode !== "environment";
      this.video.classList.toggle("mirrored", this.mirrored);
      await this.video.play();
    }

    stop() {
      this.wanted = false;
      if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
      this.video.srcObject = null;
    }

    // small picture of what was just sampled, for comparing on the review screen
    snapshot() {
      const edge = 150 * GRID, from = (150 - edge) / 2;
      const small = document.createElement("canvas");
      small.width = small.height = edge;
      small.getContext("2d").drawImage(this.canvas, from, from, edge, edge, 0, 0, edge, edge);
      return small.toDataURL("image/jpeg", 0.8);
    }

    // nine [r,g,b] values, row by row as the camera sees them; null if not ready
    sample() {
      const { videoWidth: w, videoHeight: h } = this.video;
      if (!this.stream || !w) return null;
      const side = Math.min(w, h);
      const ctx = this.canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(this.video, (w - side) / 2, (h - side) / 2, side, side, 0, 0, 150, 150);
      const cell = (150 * GRID) / 3, origin = (150 * (1 - GRID)) / 2, patch = Math.round(cell * 0.36);
      const out = [];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const x = Math.round(origin + cell * (c + 0.5) - patch / 2);
          const y = Math.round(origin + cell * (r + 0.5) - patch / 2);
          const data = ctx.getImageData(x, y, patch, patch).data;
          // median per channel ignores glare spots and logos
          out.push([0, 1, 2].map((ch) => {
            const values = [];
            for (let i = ch; i < data.length; i += 4) values.push(data[i]);
            return values.sort((a, b) => a - b)[values.length >> 1];
          }));
        }
      }
      return out;
    }
  }

  root.Scanner = Scanner;
})(window);
