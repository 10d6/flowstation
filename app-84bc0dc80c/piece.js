// A piece as files, and back again. A piece is one folder: ordinary MIDI and
// WAV, and piece.json, which holds everything flowStation needs to open it as
// it was. No page code here (tests/piece.test.mjs).
import { midiFile, readMidi } from "./files.js";
import { gridOf, played } from "./quantize.js";
import { ownName, slice, tracksOf } from "./phrases.js";
import { onBeats } from "./tempo.js";
import { isTimeline, opened } from "./timeline.js";
import { isPiece, loopOf, piecesOf, wholePart } from "./loop.js";

// (A date and a time keep their shape: 12/28 3:45pm is 12-28 3.45pm.)
export const clean = (s) => String(s).replace(/(\d)\/(?=\d)/g, "$1-").replace(/(\d):(?=\d)/g, "$1.").replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/\s+/g, " ").replace(/[. ]+$/, "").trim().slice(0, 80) || "Idea";
const enc = (s) => new TextEncoder().encode(s);

// What a track has if it was played over a loop: how long it was then, and its other takes.
const loopy = ({ zero, cycle, loops, takes, pick, quant }) => ({ ...(quant?.length ? { quant } : {}), ...(cycle > 0 ? { zero, cycle, loops, ...(Array.isArray(takes) ? { takes, pick } : {}) } : {}) });

// What piece.json says: the first track is the idea itself, whose ends are the
// piece's; the others were played over it. The notes are in it whole, with what was played before
// the start, so the ends can still be moved after it's opened again.
export function pieceOf(idea, tempo) {
  const { id, name, created, steady, times, meter, given, loop, draft, events, before, starts, from, to, length, sound } = idea;
  return { flowstation: 1, id, name, created, steady: !!steady, times: times || 1, meter: meter || 4, ...(given ? { given } : {}), ...(given && idea.onBar ? { onBar: true } : {}), ...(idea.piece ? { piece: true } : {}), ...(isPiece(idea) ? { loop } : {}), ...(draft?.takes.length ? { draft } : {}),
    tempo: tempo ? { bpm: tempo.bpm, sure: tempo.sure, beats: tempo.beats, parts: tempo.parts } : null,
    tracks: [{ name: ownName(idea), instrument: { synth: "piano", name: sound.name, patch: sound.patch }, muted: !!idea.muted, ...(idea.gone ? { gone: true } : {}), ...(idea.quant?.length ? { quant: idea.quant } : {}), from, to, length, starts, before, events },
      ...(idea.layers || []).map((l) => ({ name: l.name, instrument: { synth: "piano", name: l.sound.name, patch: l.sound.patch }, muted: !!l.muted, length: l.length, before: l.before, events: l.events, ...loopy(l) }))] };
}
// The files that need no rendering: [[name, bytes]…]. The first MIDI is as it
// was played; if there's a beat its tempo bends to follow, so the bar lines fit.
export const trackName = (piece, i, name) => (clean(name) === piece ? `${piece} ${i + 1}` : `${piece} ${i + 1} ${clean(name)}`);
// A piece is saved as itself alone, to be opened here again. Audio and MIDI are for exporting.
export const savedPiece = (idea, tempo) => [["piece.json", enc(JSON.stringify(pieceOf(idea, tempo)) + "\n")]];
// Everything there is to save, as { name, sound, muted, part(steady) }: a piece
// for as long as it goes round, or an idea from its start to its end.
export function partsOf(idea, tempo) {
  if (!isPiece(idea)) return tracksOf(idea).map((t) => ({ ...t, part: (steady) => { const p = slice({ ...played(t, gridOf(idea, tempo)), from: idea.from, to: idea.to }); return tempo ? onBeats(p, tempo, steady) : p; } }));
  return piecesOf(idea).map((t) => ({ ...t, part: (steady) => { const i = { ...idea, steady }; return wholePart(t, i, loopOf(i, tempo)); } }));
}
export function filesOf(idea, tempo) {
  const all = partsOf(idea, tempo), n = clean(idea.name), out = [["piece.json", enc(JSON.stringify(pieceOf(idea, tempo)) + "\n")]];
  all.forEach((t, i) => {
    const about = (steady) => ({ piece: idea.id, track: i, sound: t.sound, steady }), name = all.length > 1 ? trackName(n, i, t.name) : n;
    out.push([`${name}.mid`, midiFile(t.part(false), name, about(false))]);
    // The sound by itself, as the Piano opens it.
    out.push([`${name} sound.json`, enc(JSON.stringify(t.sound.patch, null, 2) + "\n")]);
    if (tempo) out.push([`${name} steady ${tempo.bpm} BPM.mid`, midiFile(t.part(true), name, about(true))]);
  });
  return out;
}
// Several rendered tracks as one, turned down only if they'd clip.
export function together(list) {
  if (list.length === 1) return list[0];
  const n = Math.max(1, ...list.map((s) => s.left.length)), left = new Float32Array(n), right = new Float32Array(n);
  let top = 0;
  for (const s of list) for (let i = 0; i < s.left.length; i++) { left[i] += s.left[i]; right[i] += s.right[i]; }
  for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(left[i]), Math.abs(right[i]));
  if (top > 0.98) { const g = 0.98 / top; for (let i = 0; i < n; i++) { left[i] *= g; right[i] *= g; } }
  return { left, right, sampleRate: list[0]?.sampleRate || 48000 };
}

const ours = (p) => p && p.flowstation >= 1 && Array.isArray(p.tracks) && Array.isArray(p.tracks[0]?.events) && Number.isFinite(p.tracks[0].from) && Number.isFinite(p.tracks[0].to);
function ideaOf(p) {
  const t = p.tracks[0];
  return { events: t.events, before: t.before || [], starts: t.starts || [t.from], from: t.from, to: t.to, length: t.length ?? t.to, sound: { name: t.instrument?.name || "Piano", patch: t.instrument?.patch }, ...(t.muted ? { muted: true } : {}), ...(t.gone ? { gone: true } : {}), ...(Array.isArray(t.quant) ? { quant: t.quant } : {}), ...(t.name && t.name !== p.name && t.name !== t.instrument?.name ? { track: t.name } : {}), ...(p.piece || p.loop ? { piece: true } : {}),
    ...(p.tracks.length > 1 ? { layers: p.tracks.slice(1).filter((l) => Array.isArray(l.events)).map((l) => ({ name: l.name || "Piano", events: l.events, before: l.before || [], length: l.length ?? l.events.at(-1)?.[0] ?? 0, sound: { name: l.instrument?.name || "Piano", patch: l.instrument?.patch }, ...loopy(l), ...(l.muted ? { muted: true } : {}) })) } : {}),
    id: p.id, name: p.name || "Idea", created: p.created, steady: !!p.steady, times: p.times || 1, meter: p.meter || 4, ...(p.given ? { given: p.given } : {}), ...(p.given && p.onBar ? { onBar: true } : {}), ...(p.loop?.times >= 1 ? { loop: p.loop } : {}), ...(Array.isArray(p.draft?.takes) ? { draft: p.draft } : {}) };
}
// A MIDI file as something to play: on its own, or to hear against a piece.
export function versionOf(name, bytes) {
  const m = readMidi(bytes), on = m.events.filter(([, b]) => (b[0] & 0xf0) === 0x90 && b[2] > 0);
  if (!on.length) throw new Error("There are no notes in that file");
  return { file: name, name: m.name, about: m.about, events: m.events, beats: m.beats, length: Math.max(m.seconds, m.events.at(-1)[0], 0.1), first: on[0][0] };
}
const ideaFromMidi = (v, sound) => ({ events: v.events, before: [], starts: [v.first], from: v.first, to: v.length, length: v.length, given: v.beats, sound: v.about?.sound?.patch ? v.about.sound : sound, name: v.name || v.file.replace(/\.midi?$/i, ""), steady: false, times: 1, meter: 4 });

// files: [[path, bytes]…], from a folder, a zip, or picked by hand.
// sound: the instrument for notes that don't say. Returns { ideas, versions, pieces }: pieces are on a timeline (timeline.js);
// versions are MIDI files that may be compared with a piece already here.
export function openFiles(files, sound) {
  const ideas = [], versions = [], pieces = [], dir = (p) => p.slice(0, p.lastIndexOf("/") + 1), used = new Set();
  for (const [path, bytes] of files) if (/(^|\/)piece\.json$/i.test(path) || /\.json$/i.test(path)) {
    let p = null;
    try { p = JSON.parse(new TextDecoder().decode(bytes)); } catch { /* not ours */ }
    if (isTimeline(p)) { for (const [q] of files) if (dir(q) === dir(path)) used.add(q); const t = opened(p); for (const i of [...t.placed, ...t.aside]) for (const v of i.versions) v.sound = { name: v.sound?.name || "Piano", patch: v.sound?.patch ?? sound.patch }; pieces.push(t); continue; }
    if (!ours(p)) continue;
    const idea = ideaOf(p);
    idea.sound.patch ??= sound.patch; for (const l of idea.layers || []) l.sound.patch ??= sound.patch;
    // The files beside it, so what was saved can be heard against what was played.
    for (const [q, b] of files) if (q !== path && dir(q) === dir(path) && /\.midi?$/i.test(q)) { used.add(q); try { const v = versionOf(q.slice(dir(q).length), b); if ((v.about?.track || 0) === 0 && (!idea.file || (v.about?.steady && !idea.file.about?.steady))) idea.file = v; } catch (err) { console.error(q, err); } }
    ideas.push(idea);
  }
  for (const [path, bytes] of files) if (/\.midi?$/i.test(path) && !used.has(path)) versions.push(versionOf(path.slice(dir(path).length), bytes));
  return { ideas, versions, pieces, asIdea: (v) => ideaFromMidi(v, sound) };
}
