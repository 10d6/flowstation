// A piece as files, and back again. A piece is one folder: ordinary MIDI and
// WAV, and piece.json, which holds everything flowStation needs to open it as
// it was. No page code here (tests/piece.test.mjs).
import { midiFile, readMidi } from "./files.js";
import { slice } from "./phrases.js";
import { onBeats } from "./tempo.js";

export const clean = (s) => String(s).replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/\s+/g, " ").replace(/[. ]+$/, "").trim().slice(0, 80) || "Idea";
const enc = (s) => new TextEncoder().encode(s);

// What piece.json says. The notes are in it whole, with what was played before
// the start, so the ends can still be moved after it's opened again.
export function pieceOf(idea, tempo) {
  const { id, name, created, steady, times, meter, given, events, before, starts, from, to, length, sound } = idea;
  return { flowstation: 1, id, name, created, steady: !!steady, times: times || 1, meter: meter || 4, ...(given ? { given } : {}),
    tempo: tempo ? { bpm: tempo.bpm, sure: tempo.sure, beats: tempo.beats, parts: tempo.parts } : null,
    tracks: [{ name: "Piano", instrument: { synth: "piano", name: sound.name, patch: sound.patch }, from, to, length, starts, before, events }] };
}
// The files that need no rendering: [[name, bytes]…]. The first MIDI is as it
// was played; if there's a beat its tempo bends to follow, so the bar lines fit.
export function filesOf(idea, tempo) {
  const part = slice(idea), about = (steady) => ({ piece: idea.id, sound: idea.sound, steady }), n = clean(idea.name);
  const out = [["piece.json", enc(JSON.stringify(pieceOf(idea, tempo)) + "\n")], [`${n}.mid`, midiFile(tempo ? onBeats(part, tempo, false) : part, idea.name, about(false))]];
  // The sound by itself, as the Piano opens it.
  out.push([`${n} sound.json`, enc(JSON.stringify(idea.sound.patch, null, 2) + "\n")]);
  if (tempo) out.push([`${n} steady ${tempo.bpm} BPM.mid`, midiFile(onBeats(part, tempo, true), idea.name, about(true))]);
  return out;
}

const isPiece = (p) => p && p.flowstation >= 1 && Array.isArray(p.tracks) && Array.isArray(p.tracks[0]?.events) && Number.isFinite(p.tracks[0].from) && Number.isFinite(p.tracks[0].to);
function ideaOf(p) {
  const t = p.tracks[0];
  return { events: t.events, before: t.before || [], starts: t.starts || [t.from], from: t.from, to: t.to, length: t.length ?? t.to, sound: { name: t.instrument?.name || "Piano", patch: t.instrument?.patch },
    id: p.id, name: p.name || "Idea", created: p.created, steady: !!p.steady, times: p.times || 1, meter: p.meter || 4, ...(p.given ? { given: p.given } : {}) };
}
// A MIDI file as something to play: on its own, or to hear against a piece.
export function versionOf(name, bytes) {
  const m = readMidi(bytes), on = m.events.filter(([, b]) => (b[0] & 0xf0) === 0x90 && b[2] > 0);
  if (!on.length) throw new Error("There are no notes in that file");
  return { file: name, name: m.name, about: m.about, events: m.events, beats: m.beats, length: Math.max(m.seconds, m.events.at(-1)[0], 0.1), first: on[0][0] };
}
const ideaFromMidi = (v, sound) => ({ events: v.events, before: [], starts: [v.first], from: v.first, to: v.length, length: v.length, given: v.beats, sound: v.about?.sound?.patch ? v.about.sound : sound, name: v.name || v.file.replace(/\.midi?$/i, ""), steady: false, times: 1, meter: 4 });

// files: [[path, bytes]…], from a folder, a zip, or picked by hand.
// sound: the instrument for notes that don't say. Returns { ideas, versions }:
// versions are MIDI files that may be compared with a piece already here.
export function openFiles(files, sound) {
  const ideas = [], versions = [], dir = (p) => p.slice(0, p.lastIndexOf("/") + 1), used = new Set();
  for (const [path, bytes] of files) if (/(^|\/)piece\.json$/i.test(path) || /\.json$/i.test(path)) {
    let p = null;
    try { p = JSON.parse(new TextDecoder().decode(bytes)); } catch { /* not ours */ }
    if (!isPiece(p)) continue;
    const idea = ideaOf(p);
    idea.sound.patch ??= sound.patch;
    // The files beside it, so what was saved can be heard against what was played.
    for (const [q, b] of files) if (q !== path && dir(q) === dir(path) && /\.midi?$/i.test(q)) { used.add(q); try { const v = versionOf(q.slice(dir(q).length), b); if (!idea.file || (v.about?.steady && !idea.file.about?.steady)) idea.file = v; } catch (err) { console.error(q, err); } }
    ideas.push(idea);
  }
  for (const [path, bytes] of files) if (/\.midi?$/i.test(path) && !used.has(path)) versions.push(versionOf(path.slice(dir(path).length), bytes));
  return { ideas, versions, asIdea: (v) => ideaFromMidi(v, sound) };
}
