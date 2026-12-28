import test from "node:test";
import assert from "node:assert/strict";
import { filesOf, openFiles, clean, together } from "../web/js/piece.js";
import { readMidi, midiFile, zipFile, readZip } from "../web/js/files.js";
import { readTempo, givenTempo, onBeats } from "../web/js/tempo.js";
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

test("a piece comes back from its folder just as it was", () => {
  const idea = played(), tempo = readTempo(slice(idea).events), files = filesOf(idea, tempo);
  assert.deepEqual(files.map(([n]) => n), ["piece.json", "Rain at 5.mid", "Rain at 5 sound.json", `Rain at 5 steady ${tempo.bpm} BPM.mid`]);
  const { ideas, versions } = openFiles(files.map(([n, b]) => [`Rain/${n}`, b]), { patch: {} });
  assert.equal(ideas.length, 1); assert.equal(versions.length, 0);
  const { file, ...back } = ideas[0], { ...want } = idea;
  assert.deepEqual(back, { ...want, meter: 4 });
  assert.equal(file.about.steady, true);
});
test("the files hold what was played, and what Steady makes of it", () => {
  const idea = played(), part = slice(idea), tempo = readTempo(part.events), files = filesOf(idea, tempo);
  for (const [k, steady] of [[1, false], [3, true]]) {
    const got = notes(readMidi(files[k][1]).events), want = notes(onBeats(part, tempo, steady).events);
    assert.equal(got.length, want.length);
    for (let i = 0; i < want.length; i++) { assert.ok(Math.abs(got[i][0] - want[i][0]) < 0.003, `${i} ${got[i][0]} ${want[i][0]}`); assert.deepEqual(got[i].slice(1), want[i].slice(1)); }
  }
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
test("names that a disk will take", () => { assert.equal(clean('a/b:c*"?  d.'), "a b c d"); assert.equal(clean("..."), "Idea"); assert.equal(clean("Yamaha C5 12/28 3:45pm 2"), "Yamaha C5 12-28 3.45pm 2"); });
test("tracks come back too, each with its own files", () => {
  const idea = { ...played(), layers: [{ name: "Knight", events: [[6, [0x90, 80, 70]], [7, [0x80, 80, 0]]], before: [], length: 7, sound: { name: "Knight", patch: { a: 1 } }, muted: true }] }, tempo = readTempo(slice(idea).events), files = filesOf(idea, tempo);
  assert.deepEqual(files.map(([n]) => n).filter((n) => n.endsWith(".mid")), ["Rain at 5 1 Felt.mid", `Rain at 5 1 Felt steady ${tempo.bpm} BPM.mid`, "Rain at 5 2 Knight.mid", `Rain at 5 2 Knight steady ${tempo.bpm} BPM.mid`]);
  const { ideas: [back] } = openFiles(files, { patch: {} }); assert.deepEqual(back.layers, idea.layers); assert.deepEqual(back.events, idea.events); assert.equal(back.file.about.track, 0);
  const one = notes(readMidi(files.find(([n]) => n === "Rain at 5 2 Knight.mid")[1]).events); assert.ok(Math.abs(one[0][0] - 1) < 0.02, "lined up with the first track");
});
test("mixing never clips, and leaves a lone track alone", () => { const s = (v) => ({ left: new Float32Array(4).fill(v), right: new Float32Array(4).fill(v), sampleRate: 48000 }); const a = s(0.7); assert.equal(together([a]), a); const m = together([a, s(0.6)]); assert.ok(Math.abs(m.left[0] - 0.98) < 1e-6); assert.ok(Math.abs(together([s(0.2), s(0.3)]).left[0] - 0.5) < 1e-6); });
test("the metronome's accent is beat one, however the playing began", () => {
  // Accents every 2 seconds from 100. at: when the first note was struck.
  const go = (at, meter = 4, more = 8) => { const beats = beatsAcross({ bpm: 120, at: 100, meter }, at - 1, at + more).map((t) => t); return givenTempo(beats, at, at + more, 1, meter).beats.map((t) => t + at); }, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
  near(go(104)[0], 104); near(go(103.93)[0], 104); near(go(104.05)[0], 104); near(go(105)[0], 104); near(go(105.5)[0], 104); near(go(103.8)[0], 102);
  near(go(103, 3)[0], 103); near(go(104, 3)[0], 103); near(go(104, 4, 0.6)[0], 104);
  assert.equal(givenTempo(beatsAcross({ bpm: 120, at: 100, meter: 4 }, 100, 104), 110, 112, 1, 4).beats[0], 0, "past what was given");
});
