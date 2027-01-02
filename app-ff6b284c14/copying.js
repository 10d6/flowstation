// Copying what's on the tracks: an idea, a chord, or everything in a stretch of bars. No page code here (tests/copying.test.mjs).
//
// What's copied is a clip, which is not on any piece: a copy never changes when what it's from does, nor the other way round.
//   { what: "idea", "chord" or "bars", name, piece, bpm, meter, length, begins, items, chords, chordSound }
//   items   [{ lane, sound, at, item }], and chords, at: beats from where the clip begins, which for an idea is its bar
//   from    where that was in the piece it's from
//   begins  how far into that bar an idea starts; length: how far on the next copy goes
import { bpmOf, follow, heard, joined, linesOf, matched, newId, notesIn, onTrack, placeOf, soundOf, switched } from "./timeline.js";
import { SHORT, putChord } from "./chords.js";

// A first note a little early belongs to the beat it was meant for.
const EARLY = 0.12, isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0, isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2]);
// From its first note to its last being struck. A last one that rings on isn't in the way of what comes after.
const struck = (item, piece) => { const q = notesIn(item, piece).map((n) => item.at + n.q); return q.length ? [Math.min(...q), Math.max(...q) + 0.3] : [item.at, item.at]; };
function clone(item) {
  const versions = item.versions.map((v) => ({ ...v, id: newId("v") })), k = item.versions.indexOf(heard(item));
  return { ...item, id: newId("n"), from: item.id, versions, pick: versions[k].id };
}
const about = (piece) => ({ piece: piece.id, bpm: bpmOf(piece), meter: piece.meter, chordSound: piece.chordTrack?.sound || null });
const lifted = (piece, item, from) => { const lane = piece.parts.findIndex((p) => p.id === item.part); return { lane, sound: soundOf(piece, piece.parts[lane]), at: item.at - from, item: clone(item) }; };

export function copyIdea(piece, id) {
  const i = piece.placed.find((x) => x.id === id); if (!i) return null;
  const m = piece.meter, [a, b] = struck(i, piece), last = b - 0.3 + EARLY, start = Math.floor(a + EARLY), bar = Math.floor((a + EARLY) / m) * m, beats = Math.floor(last) + 1 - start, long = beats > m / 2;
  return { what: "idea", name: heard(i).name, ...about(piece), from: bar, begins: start - bar, long, length: long ? (Math.floor(last / m) + 1) * m - bar : beats, items: [lifted(piece, i, bar)], chords: [] };
}
export function copyChord(piece, id) {
  const c = piece.chords.find((x) => x.id === id); return c ? { what: "chord", ...about(piece), from: c.at, begins: 0, length: c.length, items: [], chords: [{ ...c, at: 0 }] } : null;
}
// All that begins in a stretch, on every track, and its chords. An idea that's partly in it is copied as far as it is.
export function copyBars(piece, from, to) {
  const items = [], chords = [];
  for (const i of piece.placed) { const x = lifted(piece, i, from); if (cut(piece, i, x.item, from, to)) items.push(x); }
  for (const c of piece.chords) { const a = Math.max(from, c.at), b = Math.min(to, c.at + c.length); if (b - a >= SHORT) chords.push({ ...c, at: a - from, length: b - a }); }
  return items.length || chords.length ? { what: "bars", ...about(piece), from, begins: 0, length: to - from, items, chords } : null;
}
// Only its ends are moved, so what's past them is still there. False if none of its notes begin in the stretch.
function cut(piece, item, copy, from, to) {
  const [a, b] = struck(item, piece); if (a >= from - EARLY && b - 0.3 < to - EARLY) return true;
  const v = heard(copy), l = linesOf(v, piece), at = placeOf(copy, v), ons = v.events.filter(([t, x]) => isOn(x) && t >= v.from - 1e-6 && t < v.to), slack = v.quant?.length ? 0.25 : EARLY;
  const place = (t) => at + l.index(t - l.zero), inside = ons.filter(([t]) => place(t) >= from - slack && place(t) < to - slack); if (!inside.length) return false;
  if (!v.beats) v.beats0 ??= l.zero;
  const first = inside[0][0], last = inside.at(-1)[0], next = ons.find(([t]) => t > last && place(t) >= to - slack)?.[0] ?? Infinity;
  const ends = inside.map(([t, x]) => v.events.find(([e, y]) => e > t && isOff(y) && y[1] === x[1])?.[0] ?? v.to);
  v.from = first; v.to = Math.min(v.to, next - 0.001, Math.max(...ends) + 0.001);
  copy.versions = [v]; copy.pick = v.id; return true;
}

// Puts a copy of a clip in a piece, its beginning at a beat. part: the track for an idea, if it's not the one it was on. An
// idea on top of others becomes one with them, and a chord takes the place of what it covers. What's longer than half a
// bar keeps its place in the bar when it's put at one. Returns { items: the ideas they're in now, chords, merged, sound }.
export function paste(piece, clip, at, { part = null } = {}) {
  const m = piece.meter, base = clip.what === "idea" && !(clip.long && at % m === 0) ? at - clip.begins : at; return put(piece, clip, base, part);
}
function put(piece, clip, base, part) {
  if (!piece.tempo && !piece.conductor) { if (!piece.placed.length && !piece.chords.length) piece.meter = clip.meter; piece.tempo = Math.round(clip.bpm * 10) / 10; }
  const items = [], chords = []; let merged = false, sound = null;
  for (const x of clip.items) {
    const into = piece.parts.find((p) => p.id === part) || piece.parts[x.lane] || piece.parts[0], item = clone(x.item); item.from = x.item.from;
    if (!into.picked && !onTrack(piece, into.id).length) into.sound = x.sound;
    if (clip.piece !== piece.id) for (const v of item.versions) { if (v.beats) v.times = matched(v, piece); else v.went ??= clip.bpm; }
    item.at = base + x.at; item.part = into.id; if (clip.what === "idea") sound = switched(into, { sound: x.sound });
    // Merging is of what's heard: other takes stay with what it was copied from.
    const over = onTrack(piece, into.id).some((o) => { const a = struck(o, piece), b = struck(item, piece); return Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 0.25; }); if (over) item.versions = [heard(item)];
    piece.placed.push(item); const onto = over ? joined(piece, item, struck) : null; merged ||= !!onto; items.push(onto || item);
  }
  if (clip.chords.length) piece.chordTrack.sound ||= clip.chordSound; for (const c of clip.chords) chords.push(putChord(piece, c, base + c.at, c.length));
  follow(piece); return { items: [...new Set(items)].filter((i) => piece.placed.includes(i)), chords, merged, sound };
}
// Another, right after it; or an idea at a beat and on a track, as when it's dragged there.
export function twice(piece, clip, { at = null, part = null } = {}) { const x = clip.items[0]; return put(piece, clip, at === null ? clip.from + clip.length : at - x.at, part); }
