import test from "node:test";
import assert from "node:assert/strict";
import { readTempo, steadyBeats, between, onBeats, changes } from "../web/js/tempo.js";
import { midiFile } from "../web/js/files.js";

// Playing with a known beat: a pattern a bar, uneven hands, and a pulse that wanders.
function perform({ bpm = 92, bars = 12, shape = () => 1, seed = 3, drift = 0.012, jitter = 0.012, notes = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => i / 2), pickup = 0 } = {}) {
  let s = seed * 7919; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296), g = () => r() + r() + r() + r() - 2;
  const T = [0], total = bars * 4; let w = 0;
  for (let i = 0; i < (total + 8) * 12; i++) { if (i % 12 === 0) w = w * 0.92 + g() * drift * 1.7; T.push(T[i] + (60 / bpm / 12 / shape(i / 12, total)) * Math.exp(w)); }
  const time = (b) => { const x = b * 12, i = Math.floor(x); return T[i] + (T[i + 1] - T[i]) * (x - i); }, z = time(1 - (pickup || 1)), ev = [];
  const hit = (b, ps, v) => { const o = g() * jitter; for (const n of ps) ev.push([Math.max(0, time(b) - z + o), [0x90, n, Math.round(v + g() * 6)]], [time(b + 0.45) - z + jitter * 3, [0x80, n, 0]]); };
  if (pickup) hit(1 - pickup, [64], 55);
  for (let b = 0; b < bars; b++) for (const n of notes) hit(b * 4 + n + (pickup ? 1 : 0), n % 1 ? [60 + ((n * 7) % 12)] : n % 4 ? [48, 64] : [36, 60, 67], n % 1 ? 50 : n % 4 ? 64 : 80);
  hit(total + (pickup ? 1 : 0), [36, 60], 80);
  ev.sort((a, b) => a[0] - b[0]);
  return { events: ev, seconds: ev.at(-1)[0] + 0.05, time: (b) => time(b) - z, total };
}
const found = (t, p) => { let n = 0; for (let b = 0; b <= p.total; b++) if (t.beats.some((x) => Math.abs(x - p.time(b)) < 0.05)) n++; return n / (p.total + 1); };
const kinds = (t) => t.parts.filter((p) => p.kind !== "steady").map((p) => p.kind);
const slowEnd = (b, n) => (b > n - 6 ? 1 - 0.4 * ((b - n + 6) / 6) : 1);

test("it finds the beat of wandering playing, and calls the wandering drift", () => {
  for (const [bpm, seed] of [[72, 1], [92, 2], [108, 5], [124, 7]]) { const p = perform({ bpm, seed }), t = readTempo(p.events); assert.ok(Math.abs(t.bpm - bpm) <= 3, `${bpm} read as ${t.bpm}`); assert.ok(found(t, p) > 0.95); assert.deepEqual(kinds(t), []); assert.ok(t.sure); }
});
test("slowing down at the end, and speeding up half way, are meant", () => {
  const a = readTempo(perform({ shape: slowEnd }).events); assert.deepEqual(kinds(a), ["slower"]); assert.match(changes(a, () => "").join(), /^slows at the end$/);
  const b = readTempo(perform({ shape: (b, n) => (b < n * 0.4 ? 1 : b < n * 0.6 ? 1 + 0.28 * ((b - n * 0.4) / (n * 0.2)) : 1.28) }).events);
  assert.deepEqual(kinds(b), ["faster"]); assert.ok(Math.abs(b.parts.at(-1).bpm[1] - 118) < 4);
});
test("held steady: even beats, the ending still slows, and nothing is lost or out of order", () => {
  const p = perform({ shape: slowEnd, drift: 0.02 }), t = readTempo(p.events), out = onBeats({ events: p.events, seconds: p.seconds, notes: 0 }, t, true), end = t.parts.find((x) => x.kind === "slower").from;
  const gaps = out.beats.slice(1).map((x, i) => x - out.beats[i]);
  for (const g of gaps.slice(0, end)) assert.ok(Math.abs(g - 60 / t.bpm) < 1e-6);
  assert.ok(gaps.at(-1) > gaps[0] * 1.3, "it still slows");
  assert.equal(out.events.length, p.events.length);
  assert.deepEqual(out.events.map(([, b]) => b), p.events.map(([, b]) => b));
  for (let i = 1; i < out.events.length; i++) assert.ok(out.events[i][0] >= out.events[i - 1][0] - 1e-9);
});
test("what's between the beats keeps its feel", () => {
  const p = perform({ notes: [0, 1, 1.667, 2, 3, 3.667], drift: 0.02 }), t = readTempo(p.events), out = onBeats({ events: p.events, seconds: p.seconds }, t, true), beat = 60 / t.bpm;
  const swung = out.events.filter(([, b]) => b[0] === 0x90).map(([s]) => ((s - out.beats[0]) / beat) % 1).filter((f) => f > 0.4 && f < 0.9);
  assert.ok(swung.length > 15 && swung.every((f) => Math.abs(f - 0.667) < 0.12), "swing stays swung");
});
test("a first note before the beat stays before it", () => {
  const p = perform({ pickup: 0.5 }), t = readTempo(p.events), out = onBeats({ events: p.events, seconds: p.seconds }, t, true);
  assert.ok(Math.abs(out.events[0][0] / (60 / t.bpm) - 0.5) < 0.1, String(out.events[0][0]));
});
test("half and twice as fast", () => {
  const p = perform({}), t = readTempo(p.events);
  assert.ok(Math.abs(readTempo(p.events, 2).bpm - t.bpm * 2) <= 2); assert.ok(Math.abs(readTempo(p.events, 0.5).bpm - t.bpm / 2) <= 1);
});
test("no beat is better than a made-up one", () => {
  assert.equal(readTempo([[0, [0x90, 60, 80]], [1, [0x80, 60, 0]]]), null);
  let s = 5, none = 0; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let k = 0; k < 10; k++) { let t = 0; const ev = []; for (let i = 0; i < 80; i++) { t += 0.08 - Math.log(1 - r()) * 0.35; ev.push([t, [0x90, 40 + Math.floor(r() * 40), 40 + Math.floor(r() * 50)]]); } const g = readTempo(ev); if (!g?.sure) none++; }
  assert.equal(none, 10);
});
test("there and back again", () => { const a = [0, 1, 2.2, 3], b = [0, 0.9, 1.8, 2.7], f = between(a, b), g = between(b, a); for (const t of [-0.5, 0, 0.4, 1.7, 2.9, 4]) assert.ok(Math.abs(g(f(t)) - t) < 1e-9); });
test("the MIDI file's tempo puts notes on the beat without moving them in time", () => {
  const p = perform({ shape: slowEnd }), t = readTempo(p.events);
  for (const steady of [false, true]) {
    const out = onBeats({ events: p.events, seconds: p.seconds }, t, steady), f = midiFile(out, "x"), v = new DataView(f.buffer);
    // read it back: tempo track, then notes
    const read = (o) => { const list = [], end = o + 8 + v.getUint32(o + 4); o += 8; let at = 0; while (o < end) { let n = 0, c; do { c = f[o++]; n = (n << 7) | (c & 127); } while (c & 128); at += n; if (f[o] === 255) { const l = f[o + 2]; list.push([at, [255, f[o + 1], ...f.slice(o + 3, o + 3 + l)]]); o += 3 + l; } else { const l = (f[o] & 0xe0) === 0xc0 ? 2 : 3; list.push([at, [...f.slice(o, o + l)]]); o += l; } } return [list, end]; };
    const [first, next] = read(14), [notes] = read(next), tempi = first.filter(([, b]) => b[1] === 0x51).map(([at, b]) => [at, (b[2] << 16) | (b[3] << 8) | b[4]]);
    const secs = (tick) => { let s = 0; for (let i = 0; i < tempi.length && tempi[i][0] < tick; i++) s += (Math.min(tick, tempi[i + 1]?.[0] ?? Infinity) - tempi[i][0]) / 960 * tempi[i][1] / 1e6; return s; };
    const on = notes.filter(([, b]) => b[0] === 0x90), want = out.events.filter(([, b]) => b[0] === 0x90);
    assert.equal(on.length, want.length);
    for (const [i, [tick]] of on.entries()) assert.ok(Math.abs(secs(tick) - want[i][0]) < 0.004, `${steady} ${i} ${secs(tick)} ${want[i][0]}`);
    const off = on.map(([tick]) => Math.abs(tick / 480 - Math.round(tick / 480)) / 2); assert.ok(off.reduce((a, b) => a + b) / off.length < 0.06, "close to the grid");
    if (steady) assert.ok(tempi.length < 12, `${tempi.length} tempo marks`);
  }
});
