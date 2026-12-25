import test from "node:test";
import assert from "node:assert/strict";
import { areasOf, gridOf, played, quantAt, setQuant, snap, DEFAULT } from "../web/js/quantize.js";
import { givenTempo } from "../web/js/tempo.js";
import { loopOf, piecesOf, unroll, wholePart } from "../web/js/loop.js";

const on = (n, v = 80) => [0x90, n, v], off = (n) => [0x80, n, 64], Q = { ...DEFAULT }, near = (a, b, e = 2e-4) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const list = (...l) => l.flatMap(([t, n, d = 0.1]) => [[t, on(n)], [t + d, off(n)]]).sort((a, b) => a[0] - b[0]), strikes = (e) => e.filter(([, b]) => b[0] === 0x90).map(([t, b]) => [t, b[1]]);
const even = { from: 1, to: 9, events: [], before: [], sound: { name: "P", patch: {} }, meter: 4 }, tempo = givenTempo(Array.from({ length: 30 }, (_, i) => 1 + i / 2), 1, 9), grid = gridOf(even, tempo);

test("amount, swing and what's left alone", () => {
  const go = (t, q) => strikes(played({ own: true, events: list([t, 60]), quant: [{ ...Q, ...q }] }, grid).events)[0][0];
  near(go(2.03), 2); near(go(2.03, { amount: 50 }), 2.015); near(go(2.03, { near: 40 }), 2.03); near(go(2.05, { near: 40 }), 2);
  near(go(2.25, { grid: "8", swing: 100 }), 2 + 1 / 3); near(go(2.15, { grid: "8t" }), 2 + 1 / 6); near(go(2.12, { grid: "8t", swing: 100 }), 2 + 1 / 6);
  assert.equal(snap(0.5, { grid: "8", swing: 0 }), 0.5); near(go(0.99), 0.99); near(go(1.02), 1);
});
test("the beat is the conductor's, wherever it bent", () => {
  const beats = [0]; for (let i = 0; i < 16; i++) beats.push(beats.at(-1) + 0.5 * (1 + 0.1 * Math.sin(i))); const t = { beats, bpm: 120, parts: [{ kind: "steady", from: 0, to: 16, bpm: [120, 120] }] }, i = { ...even, from: 0, to: beats.at(-1) }, g = gridOf(i, t);
  const half = (beats[5] + beats[6]) / 2; near(strikes(played({ events: list([beats[5] + 0.03, 50], [half - 0.02, 51]), quant: [{ ...Q, grid: "8" }] }, g).events)[0][0], beats[5]);
  near(strikes(played({ events: list([half - 0.02, 51]), quant: [{ ...Q, grid: "8" }] }, g).events)[0][0], half);
  // Steady, the same notes are on even beats.
  const idea = { ...i, events: list([0, 40]), loop: { bars: 4, times: 1 }, steady: true, layers: [{ events: list([beats[5] + 0.03, 50]), before: [], sound: even.sound, name: "x", zero: 0, cycle: beats[16], loops: 1, quant: [Q] }] }, w = wholePart(piecesOf(idea)[1], idea, loopOf(idea, t)); near(strikes(w.events)[0][0], 2.5);
});
test("only the area that was chosen, and it can be let go of again", () => {
  const ev = list([2.03, 60], [3.03, 61], [4.03, 62]), at = (quant) => strikes(played({ own: true, events: ev, quant }, grid).events).map(([t]) => t);
  const some = setQuant(undefined, [[3, 4]], Q); assert.deepEqual(at(some), [2.03, 3, 4.03]);
  const all = setQuant(some, null, Q); assert.deepEqual(at(all), [2, 3, 4]);
  const hole = setQuant(all, [[3, 4]], null); assert.deepEqual(at(hole), [2, 3.03, 4]); assert.equal(quantAt(hole, 3.5), null);
  const other = setQuant(hole, [[2.5, 3.5]], { ...Q, amount: 50 }); assert.deepEqual(at(other), [2, 3.015, 4]); assert.equal(setQuant(some, null, null), undefined);
  assert.equal(ev[0][0], 2.03, "what was played is as it was");
});
test("a stretch of the piece is the right part of a track that comes round again", () => {
  const loop = { zero: 1, cycle: 4, times: 6 }, t = { zero: 1, cycle: 4, loops: 2 };
  assert.deepEqual(areasOf(t, loop, 4, 8), [[5, 9]]); assert.deepEqual(areasOf(t, loop, 9, 10), [[2, 3]]); assert.deepEqual(areasOf(t, loop, 0, 24), [[1, 9]]); assert.deepEqual(areasOf({ own: true }, loop, 3, 5), [[1, 2], [4, 5]]);
});
test("a note drawn onto the next round's first beat begins the round, once", () => {
  const idea = { ...even, to: 5, events: list([1, 40], [3, 41]), loop: { bars: 2, times: 2 } }, loop = loopOf(idea, tempo), take = (l) => ({ id: "x", events: list(...l), before: [], zero: 1, cycle: 4, loops: 1, sound: even.sound, quant: [Q] });
  assert.deepEqual(strikes(unroll(take([[4.97, 60, 0.02], [2, 61]]), idea, loop).map(([k, s, b]) => [k * 4 + s, b])).map(([t, n]) => [Math.round(t * 100) / 100, n]), [[0, 60], [1, 61], [4, 60], [5, 61]]);
  assert.equal(strikes(played(take([[4.97, 60, 0.02], [1, 60]]), grid, loop).events).length, 1);
});
test("keys always come up, the pedal goes with its note, and note ends can follow", () => {
  let s = 3; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let k = 0; k < 60; k++) {
    const ev = [], until = {}; for (let t = 1; t < 8.8; t += r() * 0.2) { const n = 50 + Math.floor(r() * 4); if ((until[n] || 0) > t) continue; const e = t + 0.02 + r() * 0.4; until[n] = e + 0.001; ev.push([t, on(n)], [e, off(n)]); } ev.sort((a, b) => a[0] - b[0]);
    const p = played({ own: k % 2 === 0, zero: 1, cycle: 2, loops: 4, events: ev, quant: [{ ...Q, grid: ["4", "8t", "16", "32"][k % 4], ends: k % 3 === 0, swing: k }] }, grid, { zero: 1, cycle: 8, times: 2 }).events, down = new Set(); let last = -1;
    for (const [t, b] of p) { assert.ok(t >= last); last = t; if (b[0] === 0x90) { assert.ok(!down.has(b[1]), `${k}: ${b[1]} twice at ${t}`); down.add(b[1]); } else down.delete(b[1]); } assert.equal(down.size, 0, `run ${k}`);
  }
  const p = played({ own: true, events: [[2.04, on(60)], [2.06, [0xb0, 64, 0]], [2.1, [0xb0, 64, 127]], [2.3, off(60)]], quant: [{ ...Q, ends: true }] }, grid).events; assert.deepEqual(p.map(([t]) => t), [2, 2.02, 2.06, 2.25]);
});
