// The night sky: the stars, and how they turn.
import { STARS } from "./stars.js";
// A number for a place, always the same one.
const M = 1664525, A = 1013904223;
function hash(x, y) {
  let a = (Math.imul(x | 0, M) + A) >>> 0, b = (Math.imul(y | 0, M) + A) >>> 0;
  a = (a + Math.imul(b, M)) >>> 0; b = (b + Math.imul(a, M)) >>> 0;
  a = (a ^ (a >>> 16)) >>> 0; b = (b ^ (b >>> 16)) >>> 0;
  a = (a + Math.imul(b, M)) >>> 0; b = (b + Math.imul(a, M)) >>> 0;
  return ((a ^ (b >>> 16)) >>> 8) / 16777216;
}
const rad = Math.PI / 180, clamp = (v) => Math.max(0, Math.min(1, v));

// Which way the night sky is turned: a matrix from directions here to galactic
// ones. It turns on an axis of its own, not the Earth's, 8 degrees from the
// galaxy's pole, so the Milky Way always stands in view, setting to the right.
const SKY = (() => {
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], el = 15 * rad, az = 6 * rad, tilt = 55 * rad, off = 8 * rad;
  const P = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)], right = [Math.cos(az), 0, -Math.sin(az)], up = cross(P, right);
  const G = up.map((v, i) => v * Math.cos(tilt) + right[i] * Math.sin(tilt)), A = G.map((v, i) => v * Math.cos(off) + P[i] * Math.sin(off));
  return { axes: [P, cross(P, G), G], A, cross };
})();
export function skyAt(turn) {
  const c = Math.cos(turn), s = Math.sin(turn), { A } = SKY;
  const [x, y, z] = SKY.axes.map((v) => { const k = SKY.cross(A, v), t = (A[0] * v[0] + A[1] * v[1] + A[2] * v[2]) * (1 - c); return v.map((e, i) => e * c + k[i] * s + A[i] * t); });
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];   // by columns
}

// The catalogue ends where eyes do. A camera sees on: these are made up, crowded
// along the Milky Way, and too faint to be missed or recognised.
function withFaint(real, n = 56000) {
  const out = new Uint8Array(real.length + n * 6), v = new DataView(out.buffer), r = (i, k) => hash(i % 997 + k * 13, Math.floor(i / 997) + k * 131);
  out.set(real);
  for (let i = 0, at = real.length; i < n; i++, at += 6) {
    const spread = r(i, 1) < 0.3 ? 0.16 : 0.055, side = r(i, 2) < 0.5 ? -1 : 1, l = r(i, 3) < 0.45 ? 0.5 + (r(i, 4) + r(i, 5) + r(i, 6) - 1.5) * 0.3 : r(i, 4);
    const b = r(i, 7) < 0.18 ? Math.asin(r(i, 8) * 2 - 1) / Math.PI : (side * spread * -Math.log(1 - r(i, 8) * 0.995)) / Math.PI;
    v.setUint16(at, Math.round(clamp(l) * 65535), true); v.setUint16(at + 2, Math.round(clamp(0.5 + b) * 65535), true); out[at + 4] = (9.3 + 1.9 * Math.sqrt(r(i, 9))) * 22.8; out[at + 5] = (0.5 + 0.2 + r(i, 10)) * 80;
  }
  return out;
}
// Six bytes a star, as in stars.js, brightest first.
export const starField = () => withFaint(Uint8Array.from(atob(STARS), (c) => c.charCodeAt(0)));
