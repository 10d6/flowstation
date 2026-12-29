import test from "node:test";
import assert from "node:assert/strict";
import { Tracker, slice, reachBack, snapStart, snapEnd, keyOf, guessKey, ideaFrom } from "../web/js/phrases.js";
import { midiFile, wavFile } from "../web/js/files.js";

const play = (tr, t, notes, len = 0.4, gap = 0.5) => { for (const n of notes) { tr.midi(t, [0x90, n, 80]); tr.midi(t + len, [0x80, n, 64]); t += gap; } return t; };
const sound = { name: "Test", patch: {} };
const tracker = (o) => { const t = new Tracker(o); t.sound = sound; return t; };

test("a pause splits playing into phrases, cut at the last note's end", () => {
  const tr = tracker();
  play(tr, 10, [60, 62, 64]);
  tr.tick(12); assert.equal(tr.phrases.length, 0);
  tr.tick(13.5); assert.equal(tr.phrases.length, 1);
  assert.equal(tr.phrases[0].start, 10);
  assert.ok(Math.abs(tr.phrases[0].end - 11.4) < 1e-9);
});

test("Keep saves only the last phrase out of minutes of playing", () => {
  const tr = tracker();
  let t = 0;
  for (let i = 0; i < 20; i++) t = play(tr, t, [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79]) + 3;
  const start = t;
  play(tr, t, [48, 52, 55]);
  const { idea } = tr.keep(t + 2);
  const s = slice(idea);
  assert.equal(s.notes, 3);
  assert.equal(s.events[0][0], 0);
  assert.ok(start > 240 && s.seconds < 1.5);
});

test("Keep again reaches back one phrase at a time, and stops at the first", () => {
  const tr = tracker();
  play(tr, 0, [60]); play(tr, 5, [62]); play(tr, 10, [64]);
  const a = tr.keep(11); assert.equal(slice(a.idea).notes, 1);
  assert.equal(tr.keep(12).reached, true); assert.equal(slice(a.idea).notes, 2);
  assert.equal(tr.keep(13).reached, true); assert.equal(slice(a.idea).notes, 3);
  assert.equal(tr.keep(14).reached, false);
});

test("without reach, Keep gives back the idea it already made", () => {
  const tr = tracker();
  play(tr, 0, [60]); play(tr, 5, [62]);
  const a = tr.keep(6);
  assert.deepEqual(tr.keep(7, { reach: false }), { idea: a.idea, reached: false });
  assert.equal(slice(a.idea).notes, 1);
});

test("Keep with keys still down waits for the phrase to end", () => {
  const tr = tracker();
  tr.midi(0, [0x90, 60, 80]);
  assert.deepEqual(tr.keep(1), { waiting: true });
  assert.equal(tr.current.keep, true);
});

test("the pedal holds a phrase open, but not for ever", () => {
  const tr = tracker();
  tr.midi(0, [0xb0, 64, 127]); play(tr, 0.1, [60]);
  tr.tick(4); assert.equal(tr.phrases.length, 0);
  tr.tick(9); assert.equal(tr.phrases.length, 1);
  assert.deepEqual(tr.phrases[0].before, [[0xb0, 64, 127]]);
});

test("a lost note-off can't hold a phrase open for ever, and is closed", () => {
  const tr = tracker();
  tr.midi(0, [0x90, 60, 80]);
  tr.tick(50);
  const s = slice(ideaFrom(tr.phrases, tr.phrases[0]));
  assert.deepEqual(s.events.at(-1)[1], [0x80, 60, 64]);
});

test("a cut in the middle keeps the pedal, closes notes and lifts the pedal", () => {
  const tr = tracker();
  tr.midi(0, [0x90, 40, 90]); tr.midi(0.5, [0xb0, 64, 127]);
  tr.midi(1, [0x90, 60, 90]); tr.midi(2, [0x90, 64, 90]); tr.midi(3, [0x80, 60, 0]); tr.midi(3.2, [0x80, 64, 0]); tr.midi(3.3, [0x80, 40, 0]); tr.midi(3.5, [0xb0, 64, 0]);
  tr.tick(9);
  const idea = ideaFrom(tr.phrases, tr.phrases[0]);
  idea.from = snapStart(idea, 1.1); assert.equal(idea.from, 1);
  idea.to = snapEnd(idea, 3.05); assert.equal(idea.to, 3);
  const s = slice(idea);
  assert.deepEqual(s.events[0], [0, [0xb0, 64, 127]]);
  assert.equal(s.notes, 2);
  assert.ok(!s.events.some(([, b]) => b[1] === 40));
  const down = new Set();
  for (const [, b] of s.events) { if ((b[0] & 0xf0) === 0x90) down.add(b[1]); if ((b[0] & 0xf0) === 0x80) down.delete(b[1]); }
  assert.equal(down.size, 0);
  assert.deepEqual(s.events.at(-1)[1], [0xb0, 64, 0]);
});

test("changing the sound ends the phrase, and ideas don't reach into another sound", () => {
  const tr = tracker();
  play(tr, 0, [60]);
  tr.setSound({ name: "Other", patch: {} }, 1);
  play(tr, 5, [62]);
  const { idea } = tr.keep(6);
  assert.equal(reachBack(idea), false);
  assert.equal(idea.sound.name, "Other");
});

test("keys", () => {
  const w = (pcs) => { const a = new Array(12).fill(0); for (const p of pcs) a[p]++; return a; };
  assert.equal(guessKey(w([0, 0, 2, 4, 4, 5, 7, 7, 9, 11])).name, "C major");
  assert.equal(guessKey(w([9, 9, 9, 11, 0, 0, 2, 4, 4, 5, 8])).name, "A minor");
  assert.equal(guessKey(w([])), null);
});

test("files are well formed", () => {
  const m = midiFile({ events: [[0, [0x90, 60, 80]], [1, [0x80, 60, 64]]], seconds: 1 }, "Idea");
  assert.equal(String.fromCharCode(...m.slice(0, 4)), "MThd");
  assert.equal(m[11], 2);
  // Both track lengths add up to the file.
  let at = 14;
  for (let i = 0; i < 2; i++) at += 8 + new DataView(m.buffer).getUint32(at + 4);
  assert.equal(at, m.length);
  const w = wavFile(new Float32Array([0, 1]), new Float32Array([0, -1]), 48000);
  assert.equal(w.length, 56);
  assert.deepEqual([...w.slice(50)], [255, 255, 127, 1, 0, 128]);
});
test("what's played over an idea becomes a track on its clock", async () => {
  const { trackFrom, addTrack, tracksOf } = await import("../web/js/phrases.js");
  const t = new Tracker({ pause: 1 }); t.setSound({ name: "Felt", patch: {} }, 0);
  t.midi(1, [0x90, 60, 80]); t.midi(2, [0x80, 60, 0]); t.tick(4);
  const idea = t.keep(4).idea, over = { idea, at: (s) => (s - 10) / 2 };   // playing back at half speed from 10
  t.over = () => over;
  t.midi(11, [0x90, 64, 80]); t.midi(12, [0x80, 64, 0]); t.tick(14); t.midi(15, [0x90, 67, 80]); t.midi(17, [0x80, 67, 0]); t.tick(20); t.over = null;
  const { track, used } = trackFrom(t.phrases, t.phrases.at(-1));
  assert.equal(used.length, 2, "both phrases of that time through");
  assert.deepEqual(track.events.map(([s, b]) => [s, b[1]]), [[0.5, 64], [1, 64], [2.5, 67], [3.5, 67]]);
  addTrack(idea, track); assert.equal(track.name, "Felt 2"); assert.equal(idea.to, 3.5); assert.equal(tracksOf(idea).length, 2);
  const cut = { ...idea, layers: [], to: 0.5, length: 1 }; addTrack(cut, { ...track, name: "Felt" }); assert.equal(cut.to, 0.5, "an end that was cut stays"); assert.equal(cut.length, 3.5);
});
test("the metronome's bar goes with a phrase, even if it's turned off before the phrase is over", () => {
  const go = (after) => { const t = tracker({ pause: 1 }); let beat = { bpm: 120, at: 10, meter: 3 }; t.click = () => beat; t.midi(11.5, [0x90, 60, 80]); t.midi(12, [0x80, 60, 0]); beat = after; t.tick(20); return t.ideaOf(t.phrases[0]); };
  const i = go(null); assert.equal(i.meter, 3); assert.equal(i.onBar, true); assert.deepEqual(i.given.slice(0, 2), [0, 0.5]);
  assert.ok(go({ bpm: 120, at: 13.01, meter: 3 }).given); assert.equal(go({ bpm: 120, at: 10.5, meter: 3 }).given, undefined, "started again somewhere else"); assert.equal(go({ bpm: 121, at: 10, meter: 3 }).given, undefined);
});

test("only a metronome that followed the player says an idea's own timing counts", () => {
  const phrase = (beats, click = null) => ({ start: 10, end: 13, before: [], sound: { name: "C5" }, click, beats, events: [[10, [0x90, 60, 80]], [10.5, [0x80, 60, 0]], [13, [0x90, 62, 80]]] }), of = (p) => ideaFrom([p], p).followed;
  assert.equal(of(phrase({ beats: [10, 10.6, 11.3, 12, 12.6], meter: 4, follow: true })), true); assert.equal(of(phrase({ beats: [10, 10.6, 11.3, 12, 12.6], meter: 4, follow: false })), undefined); assert.equal(of(phrase(null, { bpm: 90, at: 10, meter: 4 })), undefined); assert.equal(of(phrase(null)), undefined);
});
