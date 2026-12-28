import test from "node:test";
import assert from "node:assert/strict";
import * as T from "../web/js/timeline.js";
import { loopOf, piecesOf, wholePart, addTake, settle, Catcher } from "../web/js/loop.js";
import { givenTempo, steadyBeats } from "../web/js/tempo.js";
import { History } from "../web/js/history.js";

const on = (n, v = 80) => [0x90, n, v], off = (n) => [0x80, n, 64], sound = { name: "Felt", patch: { a: 1 } };
const near = (a, b, e = 0.002, m = "") => assert.ok(Math.abs(a - b) <= e, `${m} ${a} is ${b}`);
// An idea whose beats fell at `when` (seconds), with a note on each beat given.
function idea(when, beats, { note = 72, half = 0.5 } = {}) {
  const at = (q) => { const k = Math.min(when.length - 2, Math.floor(q)); return when[k] + (q - k) * (when[k + 1] - when[k]); };
  const events = beats.flatMap((b) => [[at(b), on(note)], [at(b + half), off(note)]]).sort((a, b) => a[0] - b[0]), i = { name: "Idea", events, before: [], from: events[0][0], to: events.at(-1)[0], length: events.at(-1)[0], sound, meter: 4, given: when, onBar: true };
  return { i, tempo: givenTempo(when, i.from, i.to, 1, 4) };
}
const even = (bpm, n = 40, zero = 1) => Array.from({ length: n }, (_, k) => zero + (k * 60) / bpm);
const item = (x) => T.itemOf([T.versionOf(x.i, x.i, x.tempo)]);
const strikes = (p, i) => { const c = T.clipOf(i, p); return c.events.filter(([, b]) => (b[0] & 0xf0) === 0x90).map(([t]) => c.start + t); };
const bent = [1, 1.6, 2.25, 2.95, 3.7, 4.5, 5.3, 6.05, 6.75, 7.4];   // slows down, and picks up again

test("the first idea conducts, and is heard just as it was played", () => {
  const p = T.newPiece("P"), a = idea(bent, [0, 1, 2, 3, 4, 5, 6, 7]), r = T.place(p, item(a), 0);
  assert.equal(r.conducts, true); assert.equal(p.parts[0].name, "Melody");
  strikes(p, p.placed[0]).forEach((t, k) => near(t, bent[k] - 1));
  p.steady = true; const want = steadyBeats(a.tempo); strikes(p, p.placed[0]).forEach((t, k) => near(t, want[k] - want[0], 0.002, "steady:"));
});
test("others leave their own tempo behind, and lean between beats as they did", () => {
  const p = T.newPiece("P"), a = idea(bent, [0, 1, 2, 3, 4, 5, 6, 7]), b = idea(even(100), [0, 1, 1.6, 2, 3], { note: 40 }); T.place(p, item(a), 0); const r = T.place(p, item(b), 0);
  assert.equal(r.conducts, false); assert.equal(r.part.name, "Bass");
  const s = strikes(p, r.item); near(s[1], bent[1] - 1); near(s[2], bent[1] + 0.6 * (bent[2] - bent[1]) - 1); near(s[4], bent[3] - 1);
});
test("before bar 1, after the end, and moving what conducts", () => {
  const p = T.newPiece("P"), a = idea(bent, [0, 1, 2, 3, 4, 5, 6, 7]), b = idea(even(90), [0, 1, 2, 3]); T.place(p, item(a), 0); const r = T.place(p, item(b), -4), bpm = p.conductor.bpm;
  assert.equal(p.parts.length, 1, "the same register, with room: the same part"); strikes(p, r.item).forEach((t, k) => near(t, (-4 + k) * 60 / bpm));
  near(T.extent(p)[0], -4); T.move(p, p.placed[0].id, 8); assert.equal(p.conductor.at, 8); near(strikes(p, p.placed[0])[1] - strikes(p, p.placed[0])[0], bent[1] - bent[0]);
  const w = T.wholeOf(p); assert.equal(w.parts.length, 1); near(w.parts[0].events[0][0], 0); near(w.beats[1], 60 / bpm);
  assert.deepEqual([-2, -1, 0, 1].map(T.barName), ["−2", "−1", "1", "2"]);
});
test("there's one conductor: another can take over, and taking it out changes nothing", () => {
  const p = T.newPiece("P"), a = idea(bent, [0, 1, 2, 3, 4, 5, 6, 7]), b = idea(even(80), [0, 1, 2, 3, 4], { note: 40 }), A = T.place(p, item(a), 0).item, B = T.place(p, item(b), 0).item, was = strikes(p, B);
  T.setAside(p, A.id); assert.equal(p.aside.length, 1); assert.equal(p.parts.length, 1); assert.deepEqual(strikes(p, B), was);
  assert.ok(T.conduct(p, B.id)); near(strikes(p, B)[1], 0.75); T.bringBack(p, A.id, 0); near(strikes(p, A)[4], 3, 0.01); assert.ok(T.conducts(p, B) && !T.conducts(p, A));
});
test("an idea with no clear beat goes by the piece's tempo, and can't conduct", () => {
  const p = T.newPiece("P", 60), a = idea(even(120), [0, 2, 4]), i = T.itemOf([T.versionOf(a.i, a.i, null)]), r = T.place(p, i, 4);
  assert.equal(r.conducts, false); assert.deepEqual(strikes(p, i).map((t) => Math.round(t * 100) / 100), [4, 5, 6], "alone it sounds as it was played");
  assert.equal(T.conduct(p, i.id), false); T.place(p, item(idea(even(90), [0, 1, 2, 3, 4, 5], { note: 40 })), 0); const s = strikes(p, i); near(s[1] - s[0], 1, 0.002, "and still, once something sets another tempo:");
});
test("read at half the speed, it's counted again; at another tempo it isn't", () => {
  const p = T.newPiece("P"); T.place(p, item(idea(even(90), [0, 1, 2, 3, 4, 5, 6, 7])), 0);
  const half = T.place(p, item(idea(even(45), [0, 1, 2, 3], { note: 40 })), 0); assert.equal(half.times, 2); near(strikes(p, half.item)[1], 60 / 45);
  assert.equal(T.matched(T.versionOf(idea(even(60), [0, 1]).i, idea(even(60), [0, 1]).i, idea(even(60), [0, 1]).tempo), p), 1); assert.ok(T.recount(p, half.item.id, 0.5)); near(strikes(p, half.item)[1], 60 / 90); T.recount(p, half.item.id, 0.5); assert.equal(T.recount(p, half.item.id, 0.5), false);
});
test("where one already starts, another is a version of it, and can be layered instead", () => {
  const p = T.newPiece("P"), a = item(idea(even(90), [0, 1, 2, 3])), b = item(idea(even(90), [0, 1, 2], { note: 74 })), c = item(idea(even(90), [0, 1, 2, 3, 4], { note: 73 })); T.place(p, a, 0); const r = T.place(p, b, 0);
  assert.equal(r.version, true); assert.equal(p.placed.length, 1); assert.equal(strikes(p, a).length, 3); T.pick(p, a.id, 1); assert.equal(strikes(p, a).length, 4); assert.equal(T.conducts(p, a), true, "choosing a version doesn't change who conducts");
  T.pick(p, a.id, 1); const own = T.layer(p, a.id); assert.equal(p.placed.length, 2); assert.equal(p.parts.length, 2); assert.equal(strikes(p, a).length, 4); assert.equal(strikes(p, own).length, 3);
  const q = T.place(p, c, 2); assert.equal(q.version, false, "one that starts elsewhere has a part of its own"); assert.equal(p.parts.length, 3);
  const d = item(idea(even(90), [0, 1], { note: 72 })), s = T.place(p, d, 1, { part: a.part }); assert.equal(s.version, true); near(strikes(p, a)[0], 60 / 90, 0.002, "a version keeps its own place");
});
test("never more than four parts by itself", () => { const p = T.newPiece("P"); for (const note of [36, 50, 64, 78, 92]) T.place(p, item(idea(even(90), [0, 1, 2, 3], { note })), 0); assert.equal(p.parts.length, 4); assert.equal(p.placed.length, 5); });
test("a part keeps its colour while others go", () => { const p = T.newPiece("P"), l = [36, 72, 50].map((note) => T.place(p, item(idea(even(90), [0, 1, 2, 3], { note })), 0)); const was = T.colorNumber(p, l[2].part.id); T.setAside(p, l[0].item.id); assert.equal(T.colorNumber(p, l[2].part.id), was); T.bringBack(p, l[0].item.id, 0); assert.equal(new Set(p.parts.map((x) => T.colorNumber(p, x.id))).size, 3); });
test("solo is louder than silence, but not than mute", () => { const p = { parts: [{ id: 1 }, { id: 2, solo: true }, { id: 3, solo: true, muted: true }] }; assert.deepEqual(p.parts.map((x) => T.audible(p, x)), [false, true, false]); near(T.gainOf({ volume: 0.8 }), 1); assert.equal(T.gainOf({ volume: 0 }), 0); });
test("what's played over it lands where it was played", () => {
  const p = T.newPiece("P"), a = idea(bent, [0, 1, 2, 3, 4, 5, 6, 7]); T.place(p, item(a), 0); const clock = T.clockOf(p), page = 100;
  // Struck on beats 5, 6 and 6.5, as they were heard; its clock begins somewhere else.
  const zero = 90, hits = [5, 6, 6.5].map((q) => page + clock.at(q) - zero), events = hits.flatMap((t) => [[t, on(48)], [t + 0.1, off(48)]]), i = { name: "x", events, before: [], from: hits[0], to: hits[2] + 0.1, length: hits[2] + 0.1, sound };
  const r = T.playedOver(i, { at: 4, beats: [4, 5, 6, 7, 8].map((q) => page + clock.at(q) - zero) }, 4, "Over"), it = T.itemOf([r.version]); T.place(p, it, r.at, { count: false });
  strikes(p, it).forEach((t, k) => near(t, clock.at([5, 6, 6.5][k])));
});
test("a looped piece is the same music on a timeline, takes and all", () => {
  for (const steady of [false, true]) {
    const a = idea(bent, [0, 1, 2, 3, 4, 5, 6, 7]); a.i.steady = steady; a.i.loop = { bars: 2, times: 6 }; a.i.meter = 4; const loop = loopOf(a.i, a.tempo);
    const play = (list) => { const c = new Catcher(loop.take * loop.cycle); for (const [t, n] of list) { c.take(t, on(n)); c.take(t + 0.2, off(n)); } return addTake(a.i, c.cut(), loop, sound); };
    play([[0.4, 50], [1.3, 51], [loop.cycle + 0.4, 52], [loop.cycle + 3, 53]]); settle(a.i); play([[1, 60], [2, 61], [3, 62]]); play([[1, 64], [2, 65], [3.5, 66], [4, 67]]);
    const p = T.fromLooped(a.i, a.tempo); assert.equal(p.parts.length, 3); assert.deepEqual(p.region, { from: 0, to: 16, on: true }); assert.equal(p.placed.find((i) => i.part === p.parts[2].id).versions.length, 2);
    const notes = (l) => l.filter(([, b]) => (b[0] & 0xf0) === 0x90).map(([t, b]) => [t, b[1]]).sort((x, y) => x[0] - y[0] || x[1] - y[1]), two = { ...loop, times: 2 };
    const was = piecesOf(a.i).slice(0, 2).flatMap((t) => notes(wholePart(t, a.i, two).events)), is = p.placed.filter((i) => i.part !== p.parts[2].id).flatMap((i) => { const c = T.clipOf(i, p); return notes(c.events).map(([t, n]) => [t + c.start, n]); }), sort = (l) => l.sort((x, y) => x[0] - y[0]);
    assert.equal(is.length, was.length); sort(was); sort(is).forEach(([t, n], k) => { assert.equal(n, was[k][1]); near(t, was[k][0], 0.012); });
  }
  const c = idea(even(90), [0, 1, 2]); const p = T.fromLooped({ ...c.i, given: undefined, loop: { seconds: 4, times: 3 } }, null); near(T.clockOf(p).at(p.region.to), 4);
});
test("it's saved and opened as it was, and every change can be undone", () => {
  const p = T.newPiece("P"), h = new History(); h.settle(p); const a = item(idea(bent, [0, 1, 2, 3, 4, 5, 6, 7])); T.place(p, a, 0); h.note(p, "adding"); T.move(p, a.id, 4); h.note(p, "moving");
  const q = T.opened(JSON.parse(JSON.stringify(T.fileOf(p)))); assert.deepEqual(strikes(q, q.placed[0]), strikes(p, p.placed[0])); assert.ok(T.isTimeline(T.fileOf(p))); assert.equal(q.flowstation, undefined);
  h.undo(); assert.equal(p.placed[0].at, 0); assert.equal(p.conductor.at, 0); h.undo(); assert.equal(p.placed.length, 0); assert.equal(p.conductor, null); h.redo(); assert.equal(p.placed[0].versions[0].events, a.versions[0].events);
  assert.equal(T.opened({ timeline: 1, name: "x", parts: [], placed: [{ at: "no" }], aside: null }).placed.length, 0);
});
