import test from "node:test";
import assert from "node:assert/strict";
import { Listener } from "../web/js/listen.js";
import { Tracker } from "../web/js/phrases.js";
import { givenTempo } from "../web/js/tempo.js";

const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
// Bass on one and three, chords between, eighths on top; a little uneven. pace(beat) is seconds to the next.
function tune(pace, beats, { seed = 1, from = 10, shake = 0.012 } = {}) {
  const r = rng(seed * 977), at = [from]; for (let b = 0; b < beats; b++) at.push(at[b] + pace(b)); const notes = [];
  for (let b = 0; b < beats; b++) { const j = () => (r() - 0.5) * 2 * shake, low = b % 4 === 0 ? 36 : b % 4 === 2 ? 43 : 0; notes.push([at[b] + j(), low || 60, low ? 84 : 62], [at[b] + j(), 67, 60]); if (b % 2) notes.push([(at[b] + at[b + 1]) / 2 + j(), 72, 55]); }
  return { at, notes: notes.sort((a, b) => a[0] - b[0]) };
}
function hear(l, notes) { let n = 1, on = null; const clicks = []; for (const [t, p, v] of notes) { if (l.lock) for (; l.at(n) < t + 0.08; n++) { clicks.push([n, l.at(n)]); l.sounded(n, l.at(n)); } if (l.note(t, p, v)) { on = t; while (l.at(n) < t + 0.05) n++; } } return { on, clicks }; }
const near = (l, t) => Math.min(...l.map((x) => Math.abs(x - t)));

test("it joins in within a few bars, on the beat, and knows which is one", () => {
  for (const [i, bpm] of [70, 84, 96, 112, 128].entries()) {
    const { at, notes } = tune(() => 60 / bpm, 24, { seed: i + 1 }), l = new Listener(), { on, clicks } = hear(l, notes);
    assert.ok(on && on < at[14], `${bpm}: in by ${(on - 10) / (60 / bpm)}`); assert.ok(Math.abs(60 / l.found.p - bpm) < 1.5, `${bpm} heard as ${60 / l.found.p}`);
    for (const [n, t] of clicks) { assert.ok(near(at, t) < 0.09, `${bpm}: ${t}`); if (l.isFirst(n)) assert.equal(at.findIndex((x) => Math.abs(x - t) < 0.12) % 4, 0, `${bpm}: the one`); }
  }
});
test("it says nothing while there's no beat", () => {
  for (let s = 1; s <= 12; s++) { const r = rng(s * 311 + 5), l = new Listener({ follow: true }); let t = 0; for (let i = 0; i < 50; i++) { t += 0.09 - Math.log(1 - r()) * 0.35; assert.equal(l.note(t, 40 + Math.floor(r() * 40), 40 + Math.floor(r() * 50)), false, `run ${s}`); } }
});
test("following, it keeps up; otherwise it stays as it was", () => {
  const pace = (b) => (60 / 90) * (b < 20 ? 1 : Math.max(0.78, 1 - (b - 20) * 0.02)), { at, notes } = tune(pace, 56), f = new Listener({ follow: true }), got = hear(f, notes).clicks, late = got.filter(([, t]) => t > at[24] && t < at[55]);
  assert.ok(late.length > 25 && late.filter(([, t]) => near(at, t) < 0.09).length / late.length > 0.85); assert.ok(60 / f.lock.p > 108, `${60 / f.lock.p}`);
  const k = new Listener(); hear(k, notes); assert.ok(Math.abs(60 / k.lock.p - 90) < 1.5); assert.equal(f.lost, false);
});
test("what's kept knows its beats, from before the metronome came in", () => {
  for (const follow of [false, true]) {
    const { at, notes } = tune((b) => 0.6 * (follow && b > 16 ? 0.9 : 1), 32, { seed: 5, from: 50 }), l = new Listener({ follow }), t = new Tracker(); t.sound = { name: "x", patch: {} }; t.beats = (p, o) => l.beatsFor(p, o);
    let n = 1; for (const [x, p, v] of notes) { t.midi(x, [0x90, p, v]); t.midi(x + 0.1, [0x80, p, 0]); if (l.lock) for (; l.at(n) < x + 0.08; n++) l.sounded(n, l.at(n)); l.note(x, p, v); } t.tick(200);
    const i = t.ideaOf(t.phrases[0]), T = givenTempo(i.given, i.from, i.to, 1, i.meter); assert.equal(i.onBar, true); const zero = t.phrases[0].start, sure = follow ? T.beats.length : 16;
    for (const [k, b] of T.beats.slice(0, sure).entries()) if (k <= 31) assert.ok(Math.abs(b + zero - at[k]) < 0.1, `${follow}: beat ${k} is ${(b + zero - at[k]).toFixed(3)} off`);
  }
});
test("turned off long before a phrase ends, it doesn't speak for it", () => { const { notes } = tune(() => 0.6, 20), l = new Listener(); hear(l, notes); l.stopped(22); assert.equal(l.beatsFor({ start: 10, end: 40 }, notes.map(([t]) => t)), null); assert.ok(l.beatsFor({ start: 10, end: 23 }, notes.map(([t]) => t))); assert.equal(new Listener().beatsFor({ start: 0, end: 9 }, []), null); });
