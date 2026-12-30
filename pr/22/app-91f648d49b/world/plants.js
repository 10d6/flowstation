// Reeds and willow strands: springs, pushed by the wind that crosses the water.
import { hash } from "./noise.js";
const mix = (a, b, t) => a + (b - a) * t;

export function growReeds() {
  const reeds = [];
  for (let i = 0; i < 118; i++) {
    const r = (k) => hash(i + 3, k + 50), left = i % 5 < 3, u = Math.pow(r(1), 1.5), depth = r(2);
    reeds.push({ x: left ? u * 0.27 - 0.02 : 1.02 - u * 0.2, h: mix(0.15, 0.46, r(3)) * (1 - u * 0.6), w: mix(0.0015, 0.0038, r(4)), seed: r(5), lean: (r(6) - 0.5) * 0.4 + (left ? 0.08 : -0.08), depth, head: r(7) > 0.8 ? 1 : 0,
      bend: 0, v: 0, k: mix(14, 34, r(8)), c: mix(1.6, 3, r(9)), rate: mix(0.7, 1.7, r(10)) });
  }
  return reeds.sort((a, b) => a.depth - b.depth);
}
// Thickest near the trunk, which is out of the picture to the left.
export const growStrands = (n) => Array.from({ length: n }, (_, i) => { const r = (k) => hash(i + 9, k + 400), u = Math.pow(r(1), 0.8); return { x: -0.02 + u * 0.42, y: 1.04 + 0.05 * r(7), len: mix(0.26, 0.6, r(2)) * (1 - u * 0.66), seed: r(3), bend: 0, v: 0, k: mix(5, 10, r(4)), c: mix(1.1, 1.9, r(5)), rate: mix(0.5, 1.1, r(6)) }; });

// gust(x, z): the wind at a place, 0 to 1.
export function sway(reeds, strands, dt, { gust, wind, time }) {
  const steps = Math.max(1, Math.ceil(dt / 0.012)), h = dt / steps;
  const spring = (e, push) => { for (let i = 0; i < steps; i++) { e.v += ((push - e.bend) * e.k - e.v * e.c) * h; e.bend += e.v * h; } };
  for (const e of reeds) spring(e, (gust(e.x * 2.4, 1 + e.depth) * 1.25 - 0.22) * (0.1 + 0.95 * wind) + Math.sin(time * e.rate + e.seed * 9) * 0.02 * (1 + 3 * wind));
  for (const e of strands) spring(e, (gust(e.x * 2.4 + 0.3, 2.2 + e.seed) - 0.3) * (0.12 + 1.05 * wind) + Math.sin(time * e.rate + e.seed * 20) * (0.02 + 0.05 * wind));
}
