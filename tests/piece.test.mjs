import test from "node:test";
import assert from "node:assert/strict";
import { openFiles, clean, together, trackName, ideaFile, onBeat } from "../web/js/piece.js";
import { Catcher, addTake, filesOf, settle } from "./looped.mjs";
import { loopOf } from "../web/js/loop.js";
import * as Pieces from "../web/js/timeline.js";
import { readMidi, midiFile, zipFile, readZip } from "../web/js/files.js";
import { readTempo, givenTempo } from "../web/js/tempo.js";
import { slice } from "../web/js/phrases.js";
import { beatsAcross } from "../web/js/click.js";

const sound = { name: "Felt", patch: { synth: "piano", name: "Felt", params: { a: 0.5 } } };
function played() {
  const events = [[0, [0x90, 40, 60]], [0.4, [0x80, 40, 0]], [3, [0xb0, 64, 100]]]; let t = 5;
  for (let i = 0; i <= 48; i++) { const b = i / 2, n = b % 4 === 0 ? 36 : 60 + (i % 7); events.push([t, [0x90, n, b % 4 === 0 ? 90 : b % 1 ? 50 : 66]], [t + 0.2, [0x80, n, 0]]); t += (60 / 100 / 2) * (1 + 0.03 * Math.sin(i / 6)) * (b > 20 ? 1 + 0.1 * (b - 20) : 1); }
  events.push([t, [0xb0, 64, 0]]);
  return { id: "i1", name: "Rain: at 5?", created: 5, steady: true, times: 1, events, before: [[0xb0, 7, 90]], starts: [0, 5], from: 5, to: t, length: t, sound };
}
const notes = (ev) => ev.filter(([, b]) => (b[0] & 0xf0) === 0x90 && b[2]).map(([t, b]) => [t, b[1], b[2]]);

test("an idea saved before there were tracks comes back from its folder just as it was", () => {
  const idea = played(), tempo = readTempo(slice(idea).events), files = filesOf(idea, tempo);
  assert.deepEqual(files.map(([n]) => n), ["piece.json", "Rain at 5.mid", "Rain at 5 sound.json", `Rain at 5 steady ${tempo.bpm} BPM.mid`]);
  const { ideas, versions } = openFiles(files.map(([n, b]) => [`Rain/${n}`, b]), { patch: {} });
  assert.equal(ideas.length, 1); assert.equal(versions.length, 0);
  assert.deepEqual(ideas[0], { ...idea, meter: 4 });
});
test("one MIDI file alone brings its instrument and tempo", () => {
  const idea = played(), tempo = readTempo(slice(idea).events), { ideas, versions, asIdea } = openFiles([filesOf(idea, tempo)[3]], { patch: {} });
  assert.equal(ideas.length, 0); const one = asIdea(versions[0]);
  assert.deepEqual(one.sound, sound);
  const t = givenTempo(one.given, one.from, one.to); assert.equal(t.bpm, tempo.bpm); assert.ok(t.sure);
});
test("a MIDI file from elsewhere: running status, several tracks, changing tempo", () => {
  const trk = (...d) => [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, d.length, ...d];
  const f = new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 3, 0, 96, ...trk(0, 0xff, 0x51, 3, 0x09, 0x27, 0xc0, 96, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, 0, 0xff, 0x2f, 0), ...trk(0, 0x90, 60, 100, 96, 60, 0, 0, 62, 90, 96, 62, 0, 0, 0xff, 0x2f, 0), ...trk(0, 0xc0, 5, 96, 0x91, 40, 70, 96, 0x81, 40, 0, 0, 0xff, 0x2f, 0)]);
  const m = readMidi(f); assert.deepEqual(notes(m.events), [[0, 60, 100], [0.6, 62, 90], [0.6, 40, 70]]);
  assert.deepEqual(m.beats.slice(0, 3), [0, 0.6, 1.1]);
  assert.throws(() => readMidi(new Uint8Array(20)), /MIDI/); assert.throws(() => openFiles([["a.mid", midiFile({ events: [], seconds: 1 }, "x")]], sound), /no notes/);
});
test("a metronome that was running is the tempo, wherever the ends are", () => {
  const beats = beatsAcross({ bpm: 80, at: 100.2 }, 103, 120), t = givenTempo(beats, 103.4, 118.6);
  assert.equal(t.bpm, 80); assert.ok(t.beats[0] <= 0.021 && t.beats[0] > -0.75 && t.beats.at(-1) >= 15.2 - 1e-6); assert.equal(t.parts.length, 1);
  assert.equal(givenTempo(beats, 90, 130).bpm, 80, "past what was given"); assert.equal(givenTempo(beats, 103.4, 118.6, 2).bpm, 160); assert.equal(givenTempo(beats, 103.4, 118.6, 0.5).bpm, 40);
});
test("zips open again, squeezed or not", async () => {
  const files = [["Ä b/piece.json", new TextEncoder().encode("{}".repeat(500))], ["Ä b/x.mid", new Uint8Array([1, 2, 3])]], back = await readZip(zipFile(files));
  assert.deepEqual(back.map(([n, b]) => [n, [...b]]), files.map(([n, b]) => [n, [...b]]));
});
test("a track's file says which it is, once", () => { assert.equal(trackName("Song", 1, "Track 2"), "Song Track 2"); assert.equal(trackName("Song", 1, "Hook"), "Song 2 Hook"); assert.equal(trackName("Song", 0, "Song"), "Song 1"); });
test("names that a disk will take", () => { assert.equal(clean('a/b:c*"?  d.'), "a b c d"); assert.equal(clean("..."), "Idea"); assert.equal(clean("Yamaha C5 12/28 3:45pm 2"), "Yamaha C5 12-28 3.45pm 2"); });
test("its other tracks come back too", () => {
  const idea = { ...played(), layers: [{ name: "Knight", events: [[6, [0x90, 80, 70]], [7, [0x80, 80, 0]]], before: [], length: 7, sound: { name: "Knight", patch: { a: 1 } }, muted: true }] }, tempo = readTempo(slice(idea).events), files = filesOf(idea, tempo);
  assert.deepEqual(files.map(([n]) => n).filter((n) => n.endsWith(".mid")), ["Rain at 5 1 Felt.mid", `Rain at 5 1 Felt steady ${tempo.bpm} BPM.mid`, "Rain at 5 2 Knight.mid", `Rain at 5 2 Knight steady ${tempo.bpm} BPM.mid`]);
  const { ideas: [back] } = openFiles(files, { patch: {} }); assert.deepEqual(back.layers, idea.layers); assert.deepEqual(back.events, idea.events);
});
test("mixing never clips, and leaves a lone track alone", () => { const s = (v) => ({ left: new Float32Array(4).fill(v), right: new Float32Array(4).fill(v), sampleRate: 48000 }); const a = s(0.7); assert.equal(together([a]), a); const m = together([a, s(0.6)]); assert.ok(Math.abs(m.left[0] - 0.98) < 1e-6); assert.ok(Math.abs(together([s(0.2), s(0.3)]).left[0] - 0.5) < 1e-6); });
test("the metronome's accent is beat one, however the playing began", () => {
  // Accents every 2 seconds from 100. at: when the first note was struck.
  const go = (at, meter = 4, more = 8) => { const beats = beatsAcross({ bpm: 120, at: 100, meter }, at - 1, at + more).map((t) => t); return givenTempo(beats, at, at + more, 1, meter).beats.map((t) => t + at); }, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
  near(go(104)[0], 104); near(go(103.93)[0], 104); near(go(104.05)[0], 104); near(go(105)[0], 104); near(go(105.5)[0], 104); near(go(103.8)[0], 102);
  near(go(103, 3)[0], 103); near(go(104, 3)[0], 103); near(go(104, 4, 0.6)[0], 104);
  assert.equal(givenTempo(beatsAcross({ bpm: 120, at: 100, meter: 4 }, 100, 104), 110, 112, 1, 4).beats[0], 0, "past what was given");
});
test("a looped piece from before comes back from its folder, and goes on tracks", () => {
  const on = (n) => [0x90, n, 80], off = (n) => [0x80, n, 0], beats = Array.from({ length: 12 }, (_, k) => k * 0.5), idea = { id: "p1", name: "Round", created: 5, piece: true, steady: false, times: 1, meter: 4, given: beats, onBar: true, events: [0, 1, 2, 3].flatMap((k) => [[k * 0.5, on(48 + k)], [k * 0.5 + 0.3, off(48 + k)]]), before: [], starts: [0], from: 0, to: 1.8, length: 1.8, sound, loop: { bars: 1, times: 4, take: 1 } };
  const tempo = givenTempo(beats, 0, 1.8, 1, 4), loop = loopOf(idea, tempo), go = (ns) => { const c = new Catcher(loop.cycle); ns.forEach((n, k) => { c.take(k * 0.5, on(n)); c.take(k * 0.5 + 0.3, off(n)); }); addTake(idea, c.cut(), loop, { name: "Knight", patch: { a: 1 } }); };
  go([60, 62, 64]); go([65, 67, 69]); settle(idea);
  const { ideas: [back] } = openFiles(filesOf(idea, tempo).map(([n, b]) => [`Round/${n}`, b]), { patch: {} }); assert.equal(back.piece, true); assert.deepEqual(back.layers[0].takes, idea.layers[0].takes); assert.deepEqual(back.layers[0].events, idea.layers[0].events); assert.deepEqual(back.loop, idea.loop);
  const p = Pieces.fromLooped(back, tempo); assert.deepEqual(p.parts.filter((x) => Pieces.onTrack(p, x.id).length).map((x) => x.sound.name), ["Felt", "Knight"]); const over = Pieces.onTrack(p, p.parts[1].id)[0]; assert.equal(over.versions.length, 2, "its takes are versions"); assert.deepEqual(Pieces.notesIn(over, p).map((n) => n.n), [65, 67, 69]); assert.equal(p.region.on, true);
});
test("an idea by itself is saved whole, and opens again as it was", () => {
  const whole = { ...played(), meter: 3, given: [0, 0.5, 1], onBar: true, followed: true, quant: [{ from: 0, to: 4, grid: 0.5, amount: 1 }], track: "Hook", layers: [{ name: "Over", events: [[1, [0x90, 50, 60]], [2, [0x80, 50, 0]]], before: [], length: 3, sound: { name: "Other", patch: { synth: "flute", a: 1 } }, muted: true }] };
  for (const idea of [whole, { ...played(), meter: 4 }]) { const { ideas } = openFiles([["a/piece.json", new TextEncoder().encode(JSON.stringify(ideaFile(idea)))]], { patch: {} }); assert.deepEqual(ideas, [idea]); }
  assert.deepEqual(ideaFile(whole).tracks.map((t) => t.instrument.synth), ["piano", "flute"]);
  // What only says where it's been isn't its own.
  assert.ok(!("session" in ideaFile({ ...whole, session: { id: 1 } })));
});
test("a MIDI file begins on a beat, and what leads in to the first keeps its timing", () => {
  const ev = [[0, [0x90, 60, 90]], [0.4, [0x80, 60, 0]], [1, [0x90, 62, 90]], [1.4, [0x80, 62, 0]]], at = (beats) => onBeat({ events: ev, seconds: 1.5, beats });
  const a = at([-0.2, 0.3, 0.8, 1.3, 1.8]); assert.ok(Math.abs(a.events[0][0] - 0.2) < 1e-9 && a.beats[0] === 0 && Math.abs(a.seconds - 1.7) < 1e-9);
  const b = at([0.8, 1.3, 1.8]); assert.ok(Math.abs(b.events[0][0] - 0.2) < 1e-9 && Math.abs(b.events[2][0] - b.events[0][0] - 1) < 1e-9); assert.equal(b.beats[0], 0); assert.equal(at([]).beats, undefined); assert.equal(at([]).events, ev);
});
