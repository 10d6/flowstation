import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../web/js/change.js";
import * as T from "../web/js/timeline.js";
import { copyIdea, twice } from "../web/js/copying.js";
import { putChord, swapChord } from "../web/js/chords.js";
import { History } from "../web/js/history.js";

const K = (home, scale = "major") => ({ home, scale }), maj = (root) => ({ root, notes: [0, 4, 7] });
const ev = (l) => l.flatMap(([q, len, n]) => [[q, [0x90, n, 80]], [q + len, [0x80, n, 0]]]).sort((a, b) => a[0] - b[0] || (a[1][0] & 0x10) - (b[1][0] & 0x10)), ons = (e) => e.filter(([, b]) => b[0] === 0x90).map(([, b]) => b[1]);
// Every key that goes down comes up, and none goes down twice.
const sound = (e) => { const down = new Set(); for (const [, b] of e) { if (b[0] === 0x90) { assert.ok(!down.has(b[1]), `${b[1]} is struck while it's down`); down.add(b[1]); } else if (b[0] === 0x80) assert.ok(down.delete(b[1]), `${b[1]} is let go of twice`); } assert.equal(down.size, 0); };
const tune = [60, 62, 64, 65, 67, 69, 71, 72];

test("in the key it's by steps, so intervals change; exactly, they don't", () => {
  const e = ev(tune.map((n, i) => [i, 1, n])); assert.deepEqual(ons(C.changed(e, { steps: 2, key: K(0) })), [64, 65, 67, 69, 71, 72, 74, 76]); assert.deepEqual(ons(C.changed(e, { steps: -1, key: K(0) })), [59, 60, 62, 64, 65, 67, 69, 71]); assert.deepEqual(ons(C.changed(e, { steps: 3, exact: true, key: K(0) })), tune.map((n) => n + 3)); assert.deepEqual(ons(C.changed(e, { steps: 3 })), tune.map((n) => n + 3), "with no key, by semitones");
  assert.equal(C.stepped(61, 1, K(0)), 63, "C♯ is as far above D as it was above C"); assert.equal(C.stepped(60, 7, K(0)), 72); assert.equal(C.stepped(60, 5, K(0, "pentatonic")), 72); assert.equal(C.stepped(69, 2, K(9, "minor")), 72); for (const k of [K(0), K(3, "dorian"), K(7, "blues")]) for (let n = 40; n < 80; n++) for (const s of [-9, -1, 0, 4]) if ((((n - k.home) % 12) + 12) % 12 !== 1) assert.ok(Math.abs(C.stepped(n, s, k) - n) < 24);
});
test("steps and semitones are changed to each other as near as they go", () => { assert.equal(C.semitones(2, K(0)), 4); assert.equal(C.semitones(-1, K(0)), -1); assert.equal(C.stepsFor(7, K(0)), 4); assert.equal(C.stepsFor(-12, K(0)), -7); for (let k = -14; k <= 14; k++) assert.equal(C.stepsFor(C.semitones(k, K(2, "minor")), K(2, "minor")), k); });
test("octaves, and never past the piano's ends", () => { assert.deepEqual(ons(C.changed(ev([[0, 1, 60]]), { octave: -2 })), [36]); assert.deepEqual(ons(C.changed(ev([[0, 1, 100], [1, 1, 24]]), { octave: 1 })), [100, 36]); });
test("to the chords: long notes only, or all of them; what's in one already, or under none, stays", () => {
  const chords = [{ at: 0, length: 4, ...maj(0) }, { at: 4, length: 4, ...maj(5) }], e = ev([[0, 1, 60], [1, 0.5, 62], [1.5, 1, 65], [3.95, 1, 67], [6, 2, 71], [9, 2, 61]]);
  assert.deepEqual(ons(C.changed(e, { snap: "all" }, chords)), [60, 60, 64, 65, 72, 61]); assert.deepEqual(ons(C.changed(e, { snap: "long" }, chords)), [60, 62, 64, 65, 72, 61]); assert.deepEqual(C.changed(e, { snap: "all" }, chords).filter((x) => x.length > 2).map((x) => x[2]), [62, 65, 67, 71]); assert.deepEqual(ons(C.changed(e, { snap: "all" }, [])), ons(e)); assert.deepEqual(ons(C.changed(e, { snap: "all" }, chords, { snap: false })), ons(e));
  assert.deepEqual(ons(C.changed(e, { steps: 1, key: K(0), snap: "all" }, chords)).slice(0, 2), [60, 64], "transposed first, then to the chord");
});
test("notes that become one are struck once, and held till both are let go", () => {
  const chord = [{ at: 0, length: 8, ...maj(0) }]; let e = C.changed(ev([[0, 2, 64], [0, 1, 65], [0, 1, 60]]), { snap: "all" }, chord); sound(e); assert.deepEqual(ons(e).sort(), [60, 64]); assert.equal(e.find(([, b]) => b[0] === 0x80 && b[1] === 64)[0], 2);
  e = C.changed(ev([[0, 3, 64], [1, 1, 65], [2, 2, 65]]), { snap: "all" }, chord); sound(e); assert.equal(ons(e).length, 3); for (let k = 0; k < 60; k++) { const l = Array.from({ length: 30 }, () => [Math.random() * 7, Math.random() * 2 + 0.1, 50 + Math.floor(Math.random() * 20)]), used = l.filter((x, i) => !l.slice(0, i).some((y) => y[2] === x[2] && y[0] < x[0] + x[1] && x[0] < y[0] + y[1])); sound(C.changed(ev(used), { steps: 3, key: K(4), octave: 1, snap: k % 2 ? "all" : "long" }, chord)); }
});
test("only what does something is kept", () => { assert.equal(C.tidy({ steps: 0, octave: 0, snap: undefined, key: K(0) }), null); assert.deepEqual(C.tidy({ steps: 2, key: K(0) }), { steps: 2, key: K(0) }); assert.deepEqual(C.tidy({ steps: 0, octave: 1, key: K(0) }), { octave: 1 }); });

const idea = () => T.itemOf([{ id: T.newId("v"), name: "Tune", events: ev(tune.slice(0, 4).map((n, i) => [i / 2, 0.45, n])), before: [], sound: { name: "C5", patch: {} }, from: 0, to: 2, length: 2, meter: 4, times: 1, beats: { zero: 0, mine: [0, 0.5, 1, 1.5, 2, 2.5], even: [0, 0.5, 1, 1.5, 2, 2.5], bpm: 120 } }]);
test("on a piece: the notes that were played stay, the melody follows its chord, a copy changes by itself, and it's undone and in the file", () => {
  const p = T.newPiece("P"), h = new History(), i = idea(); p.tempo = 120; T.place(p, i, 0); const v = T.heard(i), was = JSON.stringify(v.events), keys = (x = i) => T.notesIn(x, p).map((n) => n.n); h.settle(p); v.change = { steps: 1, key: K(0) }; h.note(p, "changing"); assert.deepEqual(keys(), [62, 64, 65, 67]); assert.equal(JSON.stringify(v.events), was);
  p.key = K(3); assert.deepEqual(keys(), [62, 64, 65, 67], "setting the key changes no note"); putChord(p, maj(0), 0, 4); v.change = { ...v.change, snap: "all" }; assert.deepEqual(keys(), [60, 64, 64, 67]); const a = T.clipOf(i, p).key; swapChord(p, p.chords[0].id, maj(5)); assert.deepEqual(keys(), [60, 65, 65, 65]); assert.notEqual(T.clipOf(i, p).key, a, "so it's played again");
  const [b] = twice(p, copyIdea(p, i.id)).items; T.heard(b).change = { octave: 1 }; assert.deepEqual(keys(b), [72, 74, 76, 77]); assert.equal(v.change.snap, "all"); assert.deepEqual(T.opened(JSON.parse(JSON.stringify(T.fileOf(p)))).placed[0].versions[0].change, v.change);
  T.move(p, b.id, 0); assert.equal(p.placed.length, 1); assert.equal(T.heard(p.placed[0]).change, undefined, "merged, it's written as it was heard"); assert.ok(keys(p.placed[0]).includes(77)); h.undo(); assert.deepEqual(keys(p.placed[0]), tune.slice(0, 4));
});
