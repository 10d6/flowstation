import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../web/js/chords.js";
import * as T from "../web/js/timeline.js";
import { History } from "../web/js/history.js";

const K = (home, scale = "major") => ({ home, scale }), names = (key, range) => C.chordMap(key, range).map((c) => c.rows.map((x) => x && C.chordName(x, key))), n = (q, e, k) => ({ q, e, n: k });

test("the map in C major: every row, named", () => {
  assert.deepEqual(names(K(0)), [["Cmaj9", "Cmaj7", "C", "Csus4", "C5"], ["Dm9", "Dm7", "Dm", "Dsus4", "D5"], ["Em7♭9", "Em7", "Em", "Esus4", "E5"], ["Fmaj9", "Fmaj7", "F", "Fsus2", "F5"], ["G9", "G7", "G", "Gsus4", "G5"], ["Am9", "Am7", "Am", "Asus4", "A5"], ["Bm7♭5♭9", "Bm7♭5", "Bdim", null, null]]);
  assert.deepEqual(C.chordMap(K(0)).map((c) => C.numeral(c.rows[2], K(0))), ["I", "ii", "iii", "IV", "V", "vi", "vii°"]); assert.equal(C.numeral({ root: 2, notes: [0, 3, 7, 10] }, K(0)), "ii7"); assert.equal(C.numeral({ root: 11, notes: [0, 3, 6, 10] }, K(0)), "viiø7"); assert.equal(C.numeral({ root: 0, notes: [0, 4, 7, 11] }, K(0)), "Imaj7");
});
test("notes are spelled as the key has them", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((i) => C.spell(C.scaleOf(K(8))[i] + 8, K(8))), ["A♭", "B♭", "C", "D♭", "E♭", "F", "G"]); assert.deepEqual(C.chordMap(K(4)).map((c) => C.chordName(c.rows[2], K(4))), ["E", "F♯m", "G♯m", "A", "B", "C♯m", "D♯dim"]);
  assert.deepEqual(C.chordMap(K(7, "minor")).map((c) => C.numeral(c.rows[2], K(7, "minor"))), ["i", "ii°", "III", "iv", "v", "VI", "VII"]); assert.equal(C.keyName(K(1, "minor")), "C♯ minor"); assert.equal(C.keyName({ none: true }), "Not decided"); assert.equal(C.numeral({ root: 0, notes: [0, 4, 7] }, null), "");
  for (const scale of Object.keys(C.SCALES)) for (let h = 0; h < 12; h++) for (const c of C.chordMap(K(h, scale), "borrowed")) for (const x of c.rows) if (x) { assert.match(C.chordName(x, K(h, scale)), /^[A-G][♭♯]?/); assert.match(C.numeral(x, K(h, scale)), /^[♭♯]?[ivIV]+/); }
});
test("borrowed chords, and any root", () => {
  assert.deepEqual(C.chordMap(K(0), "borrowed").slice(7).map((c) => [C.chordName(c.rows[2], K(0)), C.numeral(c.rows[2], K(0))]), [["E♭", "♭III"], ["Fm", "iv"], ["A♭", "♭VI"], ["B♭", "♭VII"]]);
  assert.deepEqual(C.chordMap(K(9, "minor"), "borrowed").slice(7).map((c) => C.numeral(c.rows[2], K(9, "minor"))), ["♭II", "IV", "V", "I"]);
  assert.equal(C.chordMap(K(7, "mixolydian"), "borrowed").length, 10, "what's in the key already isn't borrowed"); assert.equal(C.chordMap(null, "key").length, 12); assert.equal(C.chordName(C.chordMap(null, "minor")[1].rows[1], null), "C♯m7");
});
test("the best fits come first, one for each root, and say why", () => {
  const notes = [n(0, 1, 45), n(0, 1, 64), n(1, 2, 60), n(2, 4, 69)], l = C.shortlist(C.chordMap(K(0)), notes, K(0)); assert.equal(C.chordName(l[0].chord, K(0)), "Am"); assert.equal(l[0].why, "Holds 4 of 4 notes, bass is the root"); assert.equal(new Set(l.map((x) => x.chord.root)).size, l.length); assert.ok(l.length <= 4);
  assert.equal(C.fit({ root: 9, notes: [0, 3, 7] }, notes), 1); const run = [n(0, 2, 60), n(2.25, 2.5, 62), n(2.5, 4, 64)]; assert.ok(C.fit({ root: 0, notes: [0, 4, 7] }, run) > 0.95, "a quick passing note hardly counts");
  assert.deepEqual(C.shortlist(C.chordMap(K(0)), [], K(0)).map((x) => C.chordName(x.chord, K(0))), ["C", "F", "G", "Am"]); assert.deepEqual(C.shortlist(C.chordMap(null), [], null), []);
});
test("a key is guessed, with what else it could be", () => {
  const tune = [60, 62, 64, 65, 67, 69, 71, 72, 67, 64, 60].map((k, i) => n(i, i + (k % 12 === 0 || k === 67 ? 2 : 1), k)), g = C.guesses(tune); assert.deepEqual(g[0], K(0)); assert.ok(g.length > 1); assert.deepEqual(C.guesses([n(0, 1, 60)]), []);
});
test("voicings: the root lowest, close together, every note there", () => {
  for (const c of C.chordMap(K(0), "borrowed").flatMap((x) => x.rows).filter(Boolean)) { const v = C.voicing(c); assert.equal(v[0] % 12, c.root); assert.ok(v[0] >= 40 && v[0] < 52 && v[1] >= 55 && v.at(-1) < 67, `${v}`); assert.deepEqual([...new Set(v.map((x) => x % 12))].sort(), [...new Set(c.notes.map((k) => (c.root + k) % 12))].sort()); }
});
const P = () => T.newPiece("P"), maj = (root) => ({ root, notes: [0, 4, 7] }), where = (p) => p.chords.map((c) => [c.root, c.at, c.length]);
test("only one sounds at once: what's put over another trims it, or covers it", () => {
  const p = P(); C.putChord(p, maj(0), 0, 4); C.putChord(p, maj(5), 4, 4); C.putChord(p, maj(7), 3, 2); assert.deepEqual(where(p), [[0, 0, 3], [7, 3, 2], [5, 5, 3]]);
  const g = p.chords[1]; C.moveChord(p, g.id, 5.1); assert.deepEqual(where(p), [[0, 0, 3], [7, 5, 2], [5, 7, 1]]); C.sizeChord(p, g.id, "to", 9); assert.deepEqual(where(p), [[0, 0, 3], [7, 5, 4]]); C.sizeChord(p, g.id, "from", 8.9); assert.deepEqual(where(p)[1], [7, 8.5, 0.5], "never shorter than half a beat");
  C.moveChord(p, g.id, -3); assert.equal(p.chords[0].at, 0); C.swapChord(p, g.id, maj(2)); assert.equal(p.chords.find((c) => c.id === g.id).root, 2); C.dropChord(p, g.id); assert.ok(!p.chords.some((c) => c.id === g.id));
});
test("a chord's notes start together and hold, even on a sound that arpeggiates", () => {
  const p = P(), sound = { name: "Arp", patch: { params: { "arp.on": 1, "space.room": 25 } } }; p.tempo = 120; p.chordTrack.sound = sound; C.putChord(p, { root: 0, notes: [0, 4, 7, 11, 14] }, 0, 4); const [c] = T.chordClips(p), at = (s) => new Set(c.events.filter(([, b]) => b[0] === s).map(([t]) => t));
  assert.deepEqual([...at(0x90)], [0]); assert.equal(at(0x80).size, 1); assert.ok([...at(0x80)][0] > 1.95); assert.deepEqual(c.sound.patch.params, { "arp.on": 0, "space.room": 25 }); assert.equal(sound.patch.params["arp.on"], 1, "the sound itself isn't changed");
});
test("a chord sounds once, or every bar, half bar or quarter note, by the piece's bars", () => {
  const on = (c, every, meter = 4) => [...new Set(C.strikesOf(c, C.stepOf(every, meter)).filter(([, b]) => b[0] === 0x90).map(([q]) => q))], c = { at: 2, length: 7, root: 0, notes: [0, 4, 7] };
  assert.deepEqual(on(c), [2]); assert.deepEqual(on(c, "bar"), [2, 4, 8]); assert.deepEqual(on(c, "half"), [2, 4, 6, 8]); assert.deepEqual(on(c, "beat"), [2, 3, 4, 5, 6, 7, 8]); assert.deepEqual(on({ ...c, at: 0, length: 6 }, "half", 3), [0, 1.5, 3, 4.5]); assert.deepEqual(on({ ...c, at: 0.5, length: 1.5 }, "beat"), [0.5, 1]);
  const down = new Set(); for (const [, b] of C.strikesOf(c, 1)) { if (b[0] === 0x90) { assert.ok(!down.has(b[1]), "let go before it's struck again"); down.add(b[1]); } else down.delete(b[1]); } assert.equal(down.size, 0); assert.ok(C.strikesOf(c, 1).at(-1)[0] > 8.9, "the last is held to its end");
  const p = P(), h = new History(); p.tempo = 120; p.chordTrack.sound = { name: "C5", patch: {} }; C.putChord(p, c, 0, 4); h.settle(p); p.chordTrack.every = "half"; h.note(p, "how often"); assert.deepEqual([...new Set(T.chordClips(p)[0].events.filter(([, b]) => b[0] === 0x90).map(([t]) => t))], [0, 1]); assert.equal(T.opened(JSON.parse(JSON.stringify(T.fileOf(p)))).chordTrack.every, "half"); h.undo(); assert.equal(p.chordTrack.every, undefined);
});
test("chords are heard on their own track, move along with bar 1, are undone, and are in the file", () => {
  const p = P(), h = new History(); p.tempo = 120; h.settle(p); p.chordTrack.sound = { name: "C5", patch: { a: 1 } }; C.putChord(p, maj(0), 0, 4); C.putChord(p, maj(5), 4, 4); h.note(p, "chords");
  const l = T.chordClips(p); assert.deepEqual(l.map((c) => [c.start, c.part]), [[0, "chords"], [2, "chords"]]); assert.equal(l[0].events.filter(([, b]) => b[0] === 0x90).length, 4); assert.ok(l[0].seconds < 2 && l[0].seconds > 1.9);
  p.parts[0].solo = true; assert.equal(T.audible(p, p.chordTrack), false); p.chordTrack.solo = true; assert.equal(T.audible(p, p.chordTrack), true); delete p.parts[0].solo;
  const w = T.wholeOf(p); assert.equal(w.parts.length, 1); assert.equal(T.nameOf(p, w.parts[0].part), "Chords"); assert.ok(w.beats.length >= 8);
  const back = T.opened(JSON.parse(JSON.stringify(T.fileOf(p)))); assert.deepEqual(back.chords, p.chords); assert.equal(T.opened({ timeline: 1, name: "old", parts: [], placed: [] }).chords.length, 0);
  h.undo(); assert.equal(p.chords.length, 0);
});
test("struck together in a multi: no voice's arpeggiator, and each plays all of them unless it's for one key only", () => {
  const V = (params) => ({ synth: "french-horn", params }), multi = (parts, zones) => ({ name: "M", patch: { format: "sk.multi", synth: "french-horn", parts: parts.map((patch, k) => ({ patch, level: -k })), zones } });
  const m = multi([V({ voiceMode: 0 }), V({ voiceMode: 0, "arp.on": 1 }), V({ voiceMode: 2 })], [{ part: 0, notes: "highest" }, { part: 1 }, { part: 2, notes: "rest" }]), was = JSON.stringify(m), s = C.struckTogether(m); assert.ok(C.arps(m)); assert.ok(!C.arps(s));
  assert.deepEqual(s.patch.parts.map((p) => p.patch.params), [{ voiceMode: 0 }, { voiceMode: 2, "arp.on": 0 }, { voiceMode: 2 }]); assert.deepEqual(s.patch.parts.map((p) => p.level), [-0, -1, -2]); assert.equal(JSON.stringify(m), was, "what it's from is as it was");
  const all = multi([V({ voiceMode: 2 })], [{ part: 0 }]); assert.equal(C.struckTogether(all), all); const organ = { name: "O", patch: { format: "sk.multi", synth: "reed-organ", parts: [{ patch: { params: {} } }], zones: [{ part: 0 }] } }; assert.equal(C.struckTogether(organ), organ);
});
