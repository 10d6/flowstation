import test from "node:test";
import assert from "node:assert/strict";
import { Catcher, addTake, choose, loopOf, mergeInto, mergeTakes, piecesOf, settle, suggest, unroll, wholePart, worth } from "../web/js/loop.js";
import { givenTempo } from "../web/js/tempo.js";
import { midiFile, readMidi } from "../web/js/files.js";

const on = (n, v = 80) => [0x90, n, v], off = (n) => [0x80, n, 64], cc = (v, n = 64) => [0xb0, n, v], sound = { name: "Felt", patch: {} };
// An idea at 120, notes at these beats, half a beat long.
function riff(beats, { more = {}, to } = {}) {
  const events = beats.flatMap((b, i) => [[b / 2 + 1, on(60 + i)], [b / 2 + 1.25, off(60 + i)]]).sort((a, b) => a[0] - b[0]);
  const idea = { events, before: [], from: 1, to: to ?? events.at(-1)[0], length: to ?? events.at(-1)[0], sound, meter: 4, steady: false, ...more };
  return { idea, tempo: givenTempo(Array.from({ length: 80 }, (_, i) => i / 2 + 1), idea.from, idea.to) };
}
const strikes = (l) => l.filter(([, , b]) => (b[0] & 0xf0) === 0x90).map(([k, s, b]) => [k, Math.round(s * 1000) / 1000, b[1]]);

test("a short idea goes round without a gap for about three minutes; a long one gets a bar's rest", () => {
  const { idea, tempo } = riff([0, 1, 2, 3, 4, 5, 6, 7]); assert.deepEqual(suggest(idea, tempo), { bars: 2, times: 45 });
  const a = riff([0, 1, 2, 3, 4, 5, 6, 7, 8]); assert.equal(suggest(a.idea, a.tempo).bars, 2, "a last note on the next bar is the next round's first");
  const b = riff([0, 1, 2, 3, 4]); assert.equal(suggest(b.idea, b.tempo).bars, 1); const c = riff([0, 2, 5]); assert.equal(suggest(c.idea, c.tempo).bars, 2);
  const d = riff(Array.from({ length: 73 }, (_, i) => i)); assert.deepEqual(suggest(d.idea, d.tempo), { bars: 20, times: 1 });
  assert.deepEqual(suggest({ ...idea, to: 5.3 }, null), { seconds: 4.5, times: 40 });
});
test("it goes round in time, and the note over the end is left out", () => {
  const { idea, tempo } = riff([0, 1, 2, 3, 4, 5, 6, 7, 8]); idea.loop = { bars: 2, times: 3 };
  const loop = loopOf(idea, tempo); assert.equal(loop.cycle, 4); const s = strikes(unroll(piecesOf(idea)[0], idea, loop));
  assert.equal(s.length, 24); assert.deepEqual(s.slice(7, 10), [[0, 3.5, 67], [1, 0, 60], [1, 0.5, 61]]);
  idea.loop.bars = 3; assert.equal(strikes(unroll(piecesOf(idea)[0], idea, loopOf(idea, tempo))).length, 27, "a bar longer has it, and a rest");
});
test("a pedal down on both sides of the seam stays down; one that isn't comes up", () => {
  const { idea, tempo } = riff([0, 1, 2, 3]); idea.before = [cc(127)]; idea.loop = { bars: 1, times: 3 };
  const p = unroll(piecesOf(idea)[0], idea, loopOf(idea, tempo)).filter(([, , b]) => b[0] === 0xb0).map(([k, , b]) => [k, b[2]]);
  assert.deepEqual(p.filter(([, v]) => v === 0), [[2, 0]]);
  idea.before = []; idea.events.push([2.2, cc(100)]); idea.events.sort((a, b) => a[0] - b[0]);
  assert.equal(unroll(piecesOf(idea)[0], idea, loopOf(idea, tempo)).filter(([, , b]) => b[0] === 0xb0 && !b[2]).length, 3);
});
test("each time round is a take, with the pedal as it stood when it began", () => {
  const c = new Catcher(8, [cc(0)]);
  c.take(1, on(50)); c.take(2, off(50)); c.take(3, cc(127)); c.take(5, on(52)); c.take(6, off(52));
  const a = c.cut(); assert.equal(a.notes, 2); assert.deepEqual(a.before, [cc(0)]);
  c.take(1, on(53)); c.take(2, off(53)); const b = c.cut(); assert.deepEqual(b.before, [cc(127)], "it was never lifted, so it's down from the start");
  assert.equal(c.cut(), null, "nothing played, no take");
  // and it's the first thing in the file
  const { idea, tempo } = riff([0, 1, 2, 3, 4, 5, 6, 7]); idea.loop = { bars: 2, times: 2 }; const loop = loopOf(idea, tempo); addTake(idea, b, loop, sound);
  const m = readMidi(midiFile(wholePart(piecesOf(idea)[1], idea, loop), "x")); assert.deepEqual(m.events[0], [0, cc(127)]);
});
test("a note held over the end is closed there; one struck just early begins the next take", () => {
  const c = new Catcher(4); c.take(0.5, on(40)); c.take(3, on(41)); c.take(3.95, on(43));
  const a = c.cut(); assert.deepEqual(a.events.filter(([, b]) => b[0] === 0x80).map(([t, b]) => [t, b[1]]).sort((x, y) => x[1] - y[1]), [[4, 40], [4, 41]]);
  c.take(0.4, off(40)); c.take(0.5, off(43)); c.take(1, on(45)); c.take(1.5, off(45)); const b = c.cut();
  assert.deepEqual(b.events, [[0, on(43)], [0.5, off(43)], [1, on(45)], [1.5, off(45)]]);
});
test("the last take is the one, unless it's a few stray notes; settled, the others stay with it", () => {
  const { idea, tempo } = riff([0, 1, 2, 3, 4, 5, 6, 7]); idea.loop = { bars: 2, times: 2 }; const loop = loopOf(idea, tempo), t = (a, b, n) => ({ events: [[a, on(n)], [a + 0.1, off(n)], [b, on(n)], [b + 0.1, off(n)]], before: [], notes: 2, covers: b - a });
  addTake(idea, t(0, 5, 40), loop, sound); addTake(idea, t(0, 6, 41), loop, sound); addTake(idea, t(0, 0.5, 42), loop, sound);
  assert.equal(idea.draft.pick, "k2"); assert.ok(!worth(idea.draft.takes[2], loop.cycle));
  assert.equal(settle(idea).name, "Felt 2"); assert.equal(idea.draft, undefined); assert.equal(idea.layers[0].takes.length, 3);
  choose(idea, 0, "k1"); assert.equal(idea.layers[0].events[0][1][1], 40); assert.equal(idea.layers[0].name, "Felt 2");
});
test("a shorter track repeats to fill the piece, and one from another loop length keeps its rounds", () => {
  const { idea, tempo } = riff([0, 1, 2, 3, 4, 5, 6, 7]); idea.loop = { bars: 2, times: 1 }; addTake(idea, { events: [[1, on(40)], [2, off(40)]], before: [], notes: 1, covers: 0 }, loopOf(idea, tempo), sound); settle(idea);
  idea.loop = { bars: 3, times: 3 }; assert.deepEqual(strikes(unroll(piecesOf(idea)[1], idea, loopOf(idea, tempo))), [[0, 1, 40], [1, 1, 40], [2, 1, 40]]);
  idea.loop = { bars: 2, times: 2 }; addTake(idea, { events: [[1, on(41)], [2, off(41)], [5, on(42)], [6, off(42)]], before: [], notes: 2, covers: 4 }, loopOf(idea, tempo), sound); settle(idea);
  idea.loop = { bars: 3, times: 2 }; assert.deepEqual(strikes(unroll(piecesOf(idea)[2], idea, loopOf(idea, tempo))), [[0, 1, 41], [1, 1, 42]]);
});
test("merging keeps what doesn't collide and the better of what does", () => {
  const { idea, tempo } = riff([0, 1, 2, 3, 4, 5, 6, 7]); idea.loop = { bars: 2, times: 1 }; const loop = loopOf(idea, tempo), z = loop.zero;
  const take = (id, l, before = [], more = []) => ({ id, before, events: [...l.flatMap(([t, n]) => [[z + t, on(n)], [z + t + 0.2, off(n)]]), ...more].sort((a, b) => a[0] - b[0]), zero: z, cycle: loop.cycle, loops: 1, length: z + 4, sound });
  const a = take("k1", [[0.06, 40], [1, 43], [2.0, 45]]), b = take("k2", [[0.01, 40], [1.02, 55], [2.05, 46], [3, 47]]);
  const m = mergeTakes([a, b], loop), got = m.events.filter(([, x]) => x[0] === 0x90).map(([t, x]) => [Math.round((t - z) * 100) / 100, x[1]]);
  assert.deepEqual(got, [[0.01, 40], [1, 43], [1.02, 55], [2, 45], [3, 47]]);
  const d = { takes: [a, b], pick: "k2" }; mergeInto(d, loop); mergeInto(d, loop); assert.deepEqual(d.takes.map((t) => t.merged ? "m" : t.id), ["k1", "k2", "m"]); assert.equal(d.pick, d.takes[2].id);
  // a note its own pedal was holding still rings when another take's pedalling is used
  const p = take("k3", [[1.5, 70]], [cc(127)], [[z + 3, cc(0)]]), q = mergeTakes([a, b, p], loop); assert.equal(q.events.find(([, x]) => x[0] === 0x80 && x[1] === 70)[0], z + 3); assert.equal(q.events.some(([, x]) => x[0] === 0xb0), false);
});
test("merged notes always open and close", () => {
  let s = 7; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296), { idea, tempo } = riff([0, 1, 2, 3, 4, 5, 6, 7]); idea.loop = { bars: 2, times: 4 }; const loop = loopOf(idea, tempo);
  const takes = Array.from({ length: 5 }, (_, k) => { const c = new Catcher(16); for (let t = 0; t < 15.5; t += 0.1 + r() * 0.4) { const n = 40 + Math.floor(r() * 12); if (!c.down.has(n)) c.take(t, on(n)); for (const m of [...c.down.keys()]) if (r() < 0.6) c.take(t + 0.05, off(m)); } return { ...c.cut(), id: k, zero: loop.zero, cycle: loop.cycle, loops: 4, sound }; });
  const down = new Set(); let last = -1; for (const [t, b] of mergeTakes(takes, loop).events) { assert.ok(t >= last); last = t; if (b[0] === 0x90) { assert.ok(!down.has(b[1]), `${b[1]} at ${t}`); down.add(b[1]); } else down.delete(b[1]); } assert.equal(down.size, 0);
});
test("short takes: which one a moment belongs to, and how a piece is saved and opened again", async () => {
  const { heardAt, placeOf } = await import("../web/js/loop.js"), { filesOf, openFiles } = await import("../web/js/piece.js");
  const { idea, tempo } = riff([0, 1, 2, 3, 4, 5, 6, 7]); Object.assign(idea, { id: "x", name: "Round", loop: { bars: 2, times: 5, take: 2 } }); const loop = loopOf(idea, tempo);
  assert.deepEqual([0, 9, 17, 21].map((t) => { const p = placeOf(loop, t); return [p.take, p.t, p.length]; }), [[0, 0, 8], [1, 1, 8], [2, 1, 4], [3, 1, 8]]);
  assert.ok(Math.abs(heardAt(loop, 9) - 9) < 1e-9);
  const c = new Catcher(8); c.take(0, on(40)); c.take(7, off(40)); const drone = c.cut(); assert.ok(worth(drone, loop.cycle), "one long note is a take");
  addTake(idea, drone, loop, sound); c.take(1, on(41)); c.take(6, off(41)); addTake(idea, c.cut(), loop, sound); settle(idea);
  c.take(1, on(44)); c.take(6, off(44)); addTake(idea, c.cut(), loop, sound);
  const files = filesOf(idea, tempo), m = readMidi(files.find(([n]) => n === "Round 2 Felt 2.mid")[1]);
  assert.deepEqual(m.events.filter(([, b]) => b[0] === 0x90).map(([t]) => t), [1, 9, 17], "two rounds long, it repeats to the end"); assert.ok(files.some(([n]) => n === "Round 3 Felt 3.mid"));
  const back = openFiles(files, sound).ideas[0]; assert.deepEqual(back.loop, idea.loop); assert.deepEqual(back.draft, idea.draft); assert.deepEqual(back.layers[0].takes, idea.layers[0].takes); assert.equal(back.layers[0].cycle, 4);
  // Only suggested, an idea is saved as it is.
  const plain = riff([0, 1, 2, 3]); Object.assign(plain.idea, { id: "y", name: "One", loop: { bars: 1, times: 90, auto: true } }); assert.equal(readMidi(filesOf(plain.idea, plain.tempo).find(([n]) => n === "One.mid")[1]).events.length, 8);
});
test("a first note struck a little early stays a little early, and isn't beat one of a bar too soon", () => {
  const events = [[0.94, on(60)], [1.2, off(60)], [1.5, on(61)], [1.7, off(61)], [2, on(62)], [2.2, off(62)], [2.5, on(60)], [2.99, off(60)]], idea = { events, before: [], from: 0.94, to: 2.99, length: 2.99, sound, meter: 4, onBar: true, loop: { bars: 1, times: 3 } }, t = givenTempo(Array.from({ length: 9 }, (_, i) => 1 + i / 2), 0.94, 2.99, 1, 4), loop = loopOf(idea, t);
  assert.ok(Math.abs(loop.zero - 1) < 1e-9); assert.deepEqual(suggest(idea, t), { bars: 1, times: 90 });
  const w = wholePart(piecesOf(idea)[0], idea, loop).events, at = w.filter(([, b]) => b[0] === 0x90 && b[1] === 60).map(([x]) => Math.round(x * 100) / 100); assert.deepEqual(at, [0, 1.5, 1.94, 3.5, 3.94, 5.5]);
  const down = new Set(); for (const [, b] of w) { if (b[0] === 0x90) { assert.ok(!down.has(b[1])); down.add(b[1]); } else { assert.ok(down.delete(b[1])); } } assert.equal(down.size, 0);
});
test("an early note goes round cleanly once it's quantized, whichever way it was chosen", async () => {
  const { areasOf, setQuant, DEFAULT } = await import("../web/js/quantize.js");
  for (const bpm of [60, 90, 97, 120, 133]) {
    const p = 60 / bpm, early = 0.05, hits = Array.from({ length: 9 }, (_, i) => 1 + i * p - (i % 4 ? 0 : early)), given = Array.from({ length: 24 }, (_, i) => 1 + i * p);
    for (const many of [8, 9]) {   // the ninth lands on the next one, early
      const events = hits.slice(0, many).flatMap((t, i) => [[t, on(60 + i)], [t + 0.2, off(60 + i)]]), end = events.at(-1)[0], idea = { events, before: [], from: 1 - early, to: end, length: end, sound, meter: 4, onBar: true }, tempo = givenTempo(given, idea.from, end, 1, 4);
      assert.equal(suggest(idea, tempo).bars, 2); idea.loop = { bars: 2, times: 3 }; const loop = loopOf(idea, tempo), at = (quant) => wholePart(piecesOf({ ...idea, quant })[0], idea, loop).events.filter(([, b]) => b[0] === 0x90).map(([t, b]) => [Math.round((t / p) * 100) / 100, b[1]]), want = Array.from({ length: 24 }, (_, i) => [i, 60 + (i % 8)]), area = (a, b) => setQuant(undefined, areasOf({ own: true }, loop, a, b), DEFAULT);
      for (const q of [[{ ...DEFAULT }], area(0, 3 * loop.cycle), area(loop.cycle, 2 * loop.cycle)]) assert.deepEqual(at(q), want, `${bpm} BPM, ${many} notes`);
      assert.equal(at(undefined).length, 24, "as played, the last landing isn't heard twice either");
      const half = at(area(0, loop.cycle / 2)); assert.deepEqual(half.filter(([, n]) => n === 60).map(([t]) => t), [0, 8, 16]);
    }
    // Something quick just before the end is no landing.
    if (bpm === 120) { const events = [[1, on(60)], [1.4, off(60)], [4.91, on(66)], [4.93, off(66)], [4.96, on(60)], [5.2, off(60)]], idea = { events, before: [], from: 1, to: 5.2, length: 5.2, sound, meter: 4, loop: { bars: 2, times: 2 }, quant: [{ ...DEFAULT, grid: "32" }] }, loop = loopOf(idea, givenTempo(given, 1, 5.2)); assert.deepEqual(strikes(unroll(piecesOf(idea)[0], idea, loop)), [[0, 0, 60], [0, 3.938, 66], [1, 0, 60], [1, 3.938, 66]]); }
    // A take of three rounds, early into each.
    const idea = { events: [[1, on(40)], [1 + 8 * p, off(40)]], before: [], from: 1, to: 1 + 8 * p, length: 1 + 8 * p, sound, loop: { bars: 2, times: 3 } }, loop = loopOf(idea, givenTempo(given, 1, idea.to)), events = Array.from({ length: 24 }, (_, i) => 1 + Math.max(0, i * p - (i % 8 ? 0 : early))).flatMap((t) => [[t, on(70)], [t + 0.1, off(70)]]);
    for (const quant of [[{ ...DEFAULT }], setQuant(undefined, [[loop.zero + loop.cycle, loop.zero + 2 * loop.cycle]], DEFAULT)]) { const t = wholePart({ events, before: [], zero: loop.zero, cycle: loop.cycle, loops: 3, sound, quant }, idea, loop).events.filter(([, b]) => b[0] === 0x90).map(([x]) => x / p); assert.equal(t.length, 24); assert.ok(Math.abs(t[8] - 8) < 1e-3); }
  }
});
