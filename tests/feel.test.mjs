import test from "node:test";
import assert from "node:assert/strict";
import { Feel } from "../web/js/feel.js";
const run = (f, s) => { for (let i = 0; i < s * 60; i++) f.step(1 / 60); };

test("busy playing raises the wind, and it dies down again without jumping", () => {
  const f = new Feel();
  let last = 0;
  for (let i = 0; i < 80; i++) { f.note(60 + (i % 12), 100); f.off(60 + (i % 12)); for (let k = 0; k < 6; k++) { f.step(1 / 60); assert.ok(Math.abs(f.energy - last) < 0.03); last = f.energy; } }
  assert.ok(f.energy > 0.6, String(f.energy));
  run(f, 20); assert.ok(f.energy < 0.02);
});
test("chords open the sky; single notes don't", () => {
  const a = new Feel(), b = new Feel();
  for (let i = 0; i < 8; i++) { for (const n of [60, 64, 67, 72]) a.note(n, 60); run(a, 1); for (const n of [60, 64, 67, 72]) a.off(n); b.note(60 + i, 60); b.off(60 + i); run(b, 1); }
  assert.ok(a.open > 0.5, String(a.open)); assert.ok(b.open < 0.01);
});
test("major is warmer than minor", () => {
  const f = (ch) => { const x = new Feel(); for (let i = 0; i < 30; i++) for (const n of ch) { x.note(n, 70); x.off(n); run(x, 0.3); } return x.warmth; };
  assert.ok(f([60, 64, 67, 65, 69, 72, 62, 71]) > 0.2); assert.ok(f([57, 60, 64, 62, 65, 69, 68, 71, 57]) < -0.1);
});
test("response sets how much the weather answers", () => {
  const f = (r) => { const x = new Feel(); x.response = r; for (let i = 0; i < 20; i++) { x.note(60, 80); x.off(60); run(x, 0.2); } return x.energy; };
  assert.ok(f(0) < 0.01); assert.ok(f(1) > 0.2); assert.ok(f(2) > f(1) * 1.3);
});
test("more notes a second, faster weather, without a jump", () => {
  const f = (nps) => { const x = new Feel(); let last = 0; for (let i = 0; i < nps * 8; i++) { x.note(60, 50); x.off(60); for (let k = 0; k < 60 / nps; k++) { x.step(1 / 60); assert.ok(Math.abs(x.pace - last) < 0.03); last = x.pace; } } return x; };
  const slow = f(2), mid = f(5), fast = f(12); assert.ok(slow.pace < 0.25 && mid.pace > 0.35 && mid.pace < 0.6 && fast.pace > 0.9, `${slow.pace} ${mid.pace} ${fast.pace}`);
  run(fast, 20); assert.ok(fast.pace < 0.02);
});
