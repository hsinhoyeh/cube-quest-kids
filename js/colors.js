/* colors.js — turn camera pixels into cube colours.
   While aiming we guess from fixed hue ranges. Once all six faces are captured
   we re-classify against the six centre stickers (same cube, same light), with
   exactly nine stickers per colour. */
(function (root) {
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

  // CIE Lab, so that distance roughly matches what the eye sees
  function lab([r, g, b]) {
    const lin = (v) => {
      v /= 255;
      return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92;
    };
    const R = lin(r), G = lin(g), B = lin(b);
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
    const y = f(R * 0.2126 + G * 0.7152 + B * 0.0722);
    const z = f((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  // lightness counts for less: it changes most with shadows
  const distance = (p, q) => Math.hypot((p[0] - q[0]) * 0.5, p[1] - q[1], p[2] - q[2]);

  /* samples: 54 [r,g,b] in URFDLB order. Returns 54 face letters. */
  function classify(samples) {
    const labs = samples.map(lab);
    const centers = [...FACES].map((f, k) => labs[k * 9 + 4]);
    const pairs = [];
    for (let i = 0; i < 54; i++) {
      if (i % 9 === 4) continue;
      for (let c = 0; c < 6; c++) pairs.push([distance(labs[i], centers[c]), i, c]);
    }
    pairs.sort((a, b) => a[0] - b[0]);
    const out = new Array(54), room = [8, 8, 8, 8, 8, 8];
    for (let k = 0; k < 6; k++) out[k * 9 + 4] = FACES[k];
    for (const [, i, c] of pairs) {
      if (out[i] || !room[c]) continue;
      out[i] = FACES[c];
      room[c]--;
    }
    return out;
  }

  const Colors = { hsv, guess, lab, classify };
  if (typeof module !== "undefined") module.exports = Colors;
  else root.Colors = Colors;
})(typeof self !== "undefined" ? self : this);
