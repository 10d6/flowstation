import test from "node:test";
import assert from "node:assert/strict";
import * as K from "../web/js/copying.js";
import * as T from "../web/js/timeline.js";
import { putChord } from "../web/js/chords.js";
import { History } from "../web/js/history.js";

// notes: [[beat, length, key]…] at 120 BPM, with clear beats, or without.
const idea = (notes, { beats = true, sound = { name: "C5", patch: {} } } = {}) => {
  const events = notes.flatMap(([q, l, n]) => [[q / 2 + 1, [0x90, n, 80]], [(q + l) / 2 + 1, [0x80, n, 0]]]).sort((a, b) => a[0] - b[0]), end = events.at(-1)[0] + 0.001, mine = Array.from({ length: Math.ceil(end * 2) + 2 }, (_, k) => k / 2);
  return T.itemOf([{ id: T.newId("v"), name: "Tune", events, before: [], sound, from: 1 + notes[0][0] / 2, to: end, length: end, meter: 4, times: 1, beats: beats ? { zero: 1, mine, even: mine, bpm: 120 } : null, ...(beats ? {} : { beats0: 1 }) }]);
};
const piece = (...l) => { const p = T.newPiece("P"); p.tempo = 120; for (const [lane, at, i] of l) T.place(p, i, at, { part: p.parts[lane].id, drop: true }); return p; };
const notes = (p, lane) => p.placed.filter((i) => i.part === p.parts[lane].id).flatMap((i) => T.notesIn(i, p).map((n) => [Math.round((i.at + n.q) * 100) / 100, n.n])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const four = [[0, 1, 60], [1, 1, 62], [2, 1, 64], [3, 1, 65]];

test("a second one goes right after, in line with the bars, and again after that", () => {
  const p = piece([0, 0, idea(four)]); let id = p.placed[0].id; for (let k = 0; k < 2; k++) id = K.twice(p, K.copyIdea(p, id)).items[0].id;
  assert.equal(p.placed.length, 3); assert.deepEqual(notes(p, 0).map((x) => x[0]), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]); assert.equal(p.placed[1].from, p.placed[0].id);
  const at = (l, m) => { const q = piece([0, 0, idea(l)]); if (m) q.meter = m; const c = K.copyIdea(q, q.placed[0].id); return [c.from, c.begins, c.length]; };
  assert.deepEqual(at([[2, 1, 60], [5, 1, 62]]), [0, 2, 8], "from beat 3, two bars on"); assert.deepEqual(at([[4, 1, 60], [5, 1, 60]]), [4, 0, 2], "half a bar follows at once"); assert.deepEqual(at([[3.95, 1, 60], [6, 1, 60]]), [4, 0, 4], "a little early is still that bar"); assert.deepEqual(at([[0, 1, 60], [2, 1, 62]], 3), [0, 0, 3]);
});
test("a last note that rings on isn't merged with the copy after it", () => {
  const p = piece([0, 0, idea([[0, 1, 60], [3, 3, 64]])]), r = K.twice(p, K.copyIdea(p, p.placed[0].id)); assert.equal(r.merged, false); assert.equal(p.placed.length, 2); assert.deepEqual(notes(p, 0).map((x) => x[0]), [0, 3, 4, 7]);
});
test("a copy and what it's from go their own ways", () => {
  const p = piece([0, 0, idea(four)]), c = K.copyIdea(p, p.placed[0].id), [b] = K.paste(p, c, 8).items, a = p.placed[0]; assert.notEqual(T.heard(a).id, T.heard(b).id);
  T.trim(p, b.id, "to", 9); T.heard(b).times = 2; T.heard(b).times = 1; T.heard(b).quant = []; assert.equal(T.notesIn(a, p).length, 4); assert.equal(T.heard(a).quant, undefined); assert.ok(T.notesIn(b, p).length < 4); T.takeAway(p, a.id); assert.equal(p.placed.length, 1); assert.equal(K.paste(p, c, 16).items.length, 1, "what was copied is still there to paste"); assert.deepEqual(notes(p, 0).filter((x) => x[0] >= 16).length, 4);
});
test("on another track, by dragging, and on top of something they're one", () => {
  const p = piece([0, 0, idea(four)], [1, 0, idea([[0, 1, 40], [2, 1, 43]], { sound: { name: "Felt", patch: { a: 1 } } })]), c = K.copyIdea(p, p.placed[0].id), r = K.twice(p, c, { at: 0, part: p.parts[1].id }); assert.equal(r.merged, true); assert.equal(r.sound.name, "Felt"); assert.equal(p.placed.length, 2); assert.equal(notes(p, 1).length, 6);
  const e = K.twice(p, c, { at: 4, part: p.parts[2].id }); assert.equal(p.parts[2].sound.name, "C5", "an empty track takes its instrument"); assert.equal(e.items[0].at, 4);
});
test("pasted at a bar it keeps its place in it; elsewhere it starts there", () => {
  const p = piece([0, 0, idea([[1, 1, 60], [2, 1, 62], [3, 1, 64]])]), c = K.copyIdea(p, p.placed[0].id); K.paste(p, c, 8); assert.deepEqual(notes(p, 0).slice(3).map((x) => x[0]), [9, 10, 11]); K.paste(p, c, 18); assert.deepEqual(notes(p, 0).slice(6).map((x) => x[0]), [18, 19, 20]);
});
for (const beats of [true, false]) test(`a stretch of bars: every track, cut where the bars are, ${beats ? "with" : "without"} beats of their own`, () => {
  const p = piece([0, 0, idea([0, 1, 2, 3, 3.95, 5, 6, 7, 8, 9].map((q) => [q, 1, 60 + Math.round(q)]), { beats })], [1, 4, idea([[0, 2, 40]], { beats })], [2, 12, idea(four, { beats })]); putChord(p, { root: 0, notes: [0, 4, 7] }, 2, 4); putChord(p, { root: 5, notes: [0, 4, 7] }, 6, 4);
  const was = JSON.stringify(p), c = K.copyBars(p, 4, 8); assert.equal(JSON.stringify(p), was, "nothing's changed by copying"); assert.deepEqual([c.items.map((x) => x.lane), c.length], [[0, 1], 4]);
  const r = K.paste(p, c, 20), late = (l) => notes(p, l).filter((x) => x[0] >= 19); assert.deepEqual(late(0), [[19.95, 64], [21, 65], [22, 66], [23, 67]]); assert.deepEqual(late(1), [[20, 40]]); assert.equal(late(2).length, 0); assert.deepEqual(p.chords.slice(2).map((x) => [x.root, x.at, x.length]), [[0, 20, 2], [5, 22, 2]]); assert.equal(r.items.length, 2); assert.equal(r.merged, false);
  assert.equal(K.copyBars(p, 40, 44), null); const copy = r.items[0]; T.trim(p, copy.id, "to", 26); assert.ok(T.notesIn(copy, p).length > 4, "what was cut off is still there");
});
test("chords: after it, and in place of what's there", () => {
  const p = piece(); putChord(p, { root: 0, notes: [0, 4, 7] }, 0, 4); putChord(p, { root: 5, notes: [0, 4, 7] }, 4, 8); K.twice(p, K.copyChord(p, p.chords[0].id)); assert.deepEqual(p.chords.map((x) => [x.root, x.at, x.length]), [[0, 0, 4], [0, 4, 4], [5, 8, 4]]); assert.equal(new Set(p.chords.map((x) => x.id)).size, 3);
});
test("into another piece, at its tempo; the conducting track goes on conducting; it's undone and it's in the file", () => {
  const p = piece([0, 0, idea(four)]), q = T.newPiece("Q"), c = K.copyIdea(p, p.placed[0].id); K.paste(q, c, 0); assert.equal(q.tempo, 120); assert.deepEqual(notes(q, 0), notes(p, 0)); q.tempo = 60; K.paste(q, c, 4); assert.equal(T.bpmOf(q), 60); assert.equal(q.placed.length, 2);
  assert.ok(T.lead(p, p.parts[0].id)); const long = p.conductor.mine.length, h = new History(); h.settle(p); const [b] = K.twice(p, c).items; h.note(p, "duplicating"); assert.ok(p.conductor.mine.length > long); assert.equal(T.opened(JSON.parse(JSON.stringify(T.fileOf(p)))).placed[1].from, p.placed[0].id); assert.ok(b); h.undo(); assert.equal(p.placed.length, 1); assert.equal(p.conductor.mine.length, long);
});
