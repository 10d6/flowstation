// A piece on a timeline: ideas on four tracks, from bar 1, at one steady tempo.
// No page or audio code here (tests/timeline.test.mjs).
//
// Places are in beats from bar 1, which begins at 0. Something put before it becomes
// bar 1, and the rest moves along (begin).
//   timeline   1, which says it's one of these and not a looped piece (loop.js)
//   parts      the tracks: [{ id, name?, called?, sound?, picked?, volume, muted, solo, color }]. sound is the
//              instrument for everything on it, from the first idea put there, or picked by hand
//   placed     [{ id, part, at, pick, versions, from? }]   one version is heard. from: the id of what it was copied from (copying.js)
//   aside      the same, for what's kept with the piece but isn't on a track
//   tempo      BPM: from the first idea with a clear beat, or typed. null until there is one
//   bpm        the tempo until then: the metronome's
//   steady     true, or false to bend with the conductor instead
//   lead       the track that conducts, when it isn't steady: everything on it sets the tempo, what's recorded there later
//              too. The other tracks are in beats, so they go along. (Pieces from before followed one idea, and have none.)
//   conductor  { id, version, at, mine, even, bpm, after? } or null: the timing itself. It's kept here, so taking what
//              gave it off the track changes nothing. bpm goes for before it, after for what comes after it
//   region     { from, to, on }: the stretch that loops, if it's on
//   key, chords, chordTrack   see chords.js
//   looped     the id of the looped piece it was made from, if it was one from before
//   moved      by how many beats everything has moved along, for finding where something was played
// (Pieces from before there was a tempo have none: steady, they go by the conductor's evened beats.)
// A version is what was played and how its own beats fell. It's never changed:
//   { id, name, events, before, sound, from, to, length, meter, beats, times, quant?, shift?, went? }
//   beats      { zero, mine, even, bpm }, or null if they weren't clear. zero is when the first
//              fell, on the idea's clock; mine and even count from there, in seconds
//   change     what's been asked of it: transposed, moved to the chords (change.js)
//   source     the idea in scratch it's a copy of (scratch.js); merged: the names of others that are part of it now
//   beats0     without beats of its own: the time that's at its place, once its start has been moved
//   went       without beats of its own: the tempo it was counted at, if the piece's was typed since
import { changed } from "./change.js";
import { landing, played } from "./quantize.js";
import { slice, snapEnd, snapStart, tracksOf } from "./phrases.js";
import { givenTempo, steadyBeats } from "./tempo.js";
import { loopOf, piecesOf } from "./loop.js";
import { chordsEnd, goodChord, stepOf, strikesOf, struckTogether } from "./chords.js";

const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0, isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2]);
const round = (t) => Math.round(t * 1e4) / 1e4;
const TRACKS = 4;
let made = 0;
export const newId = (kind) => `${kind}${Date.now().toString(36)}${(made++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// ---- beats and seconds -------------------------------------------------------
// A line of beats, and past either end at an even tempo. at(beat) → seconds, index(seconds) → beat.
export function line(B, bpm, after = bpm) {
  const n = B.length - 1, home = 60 / bpm, past = 60 / after;
  return {
    at: (q) => { if (q <= 0) return B[0] + q * home; if (q >= n) return B[n] + (q - n) * past; const k = Math.floor(q); return B[k] + (q - k) * (B[k + 1] - B[k]); },
    index: (s) => { if (s <= B[0]) return (s - B[0]) / home; if (s >= B[n]) return n + (s - B[n]) / past; let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (B[m] <= s) lo = m; else hi = m - 1; } return lo + (s - B[lo]) / (B[lo + 1] - B[lo]); },
  };
}
// The same beats counted twice or half as fast.
function counted(B, times) {
  if (times === 2) return B.slice(0, -1).flatMap((t, i) => [t, (t + B[i + 1]) / 2]).concat(B.at(-1));
  if (times === 0.5) { const out = B.filter((_, i) => i % 2 === 0); if (B.length % 2 === 0) out.push(2 * B.at(-1) - B.at(-2)); return out; }
  return B;
}
export const bpmOf = (piece) => (piece.steady && piece.tempo) || piece.conductor?.bpm || piece.tempo || piece.bpm;
// When each beat of the piece is heard, in seconds from bar 1: at(beat), and beat(seconds).
export function clockOf(piece) {
  if (piece.steady && piece.tempo) { const b = 60 / piece.tempo; return { at: (q) => q * b, beat: (s) => s / b }; }
  const c = piece.conductor, l = c ? line(piece.steady ? c.even : c.mine, c.bpm, c.after) : line([0], bpmOf(piece)), by = c ? c.at : 0, zero = l.at(-by);
  return { at: (q) => l.at(q - by) - zero, beat: (s) => by + l.index(s + zero) };
}
// An idea's own beats. One without any goes by the piece's tempo, from its first note.
export function linesOf(v, piece) {
  const times = v.times || 1, b = v.beats;
  return b ? { zero: b.zero, ...line(counted(b.mine, times), b.bpm * times) } : { zero: v.beats0 ?? v.events.find(([t, x]) => isOn(x) && t >= v.from - 1e-6)?.[0] ?? v.from, ...line([0], (v.went || bpmOf(piece)) * times) };
}

export const heard = (item) => item.versions.find((v) => v.id === item.pick) || item.versions[0];
export const placeOf = (item, v = heard(item)) => item.at + (v.shift || 0);

// ---- what's heard ------------------------------------------------------------
// An idea's kept part, in beats of the piece: [[beat, bytes]…]. Its own tempo is
// left behind: its beats are the piece's. How it leans between beats stays.
// snap: false is without its notes being moved to the chords.
export function beatsOf(item, piece, v = heard(item), how) {
  const l = linesOf(v, piece), at = placeOf(item, v), grid = { zero: l.zero, from: v.from, to: v.to, index: l.index, at: l.at, key: `line ${v.from} ${v.to} ${v.times || 1} ${l.zero} ${v.beats ? v.beats.mine.length : v.went || bpmOf(piece)}` };
  return changed(slice({ ...played({ events: v.events, quant: v.quant, own: true }, grid), before: v.before, from: v.from, to: v.to }).events.map(([s, b]) => [at + l.index(v.from + s - l.zero), b]), v.change, piece.chords, how);
}
// The same in seconds: { start, seconds, events from its own start, key }. Two with the same key sound the same.
export function clipOf(item, piece, clock = clockOf(piece)) {
  const v = heard(item), list = beatsOf(item, piece, v).map(([q, b]) => [clock.at(q), b]), start = list.length ? list[0][0] : clock.at(placeOf(item, v)), events = list.map(([t, b]) => [round(t - start), b]), sound = piece.parts.find((p) => p.id === item.part)?.sound || v.sound;
  return { id: item.id, part: item.part, start, seconds: events.at(-1)?.[0] || 0.05, events, sound, key: keyFor(events, sound) };
}
// Two with the same key sound the same.
function keyFor(events, sound) {
  let a = 2166136261, z = 5381; for (const [t, b] of events) for (const x of [Math.round(t * 1e4), b[0], b[1], b[2] | 0]) { a = Math.imul(a ^ x, 16777619); z = (Math.imul(z, 33) + x) | 0; }
  return `${events.length} ${a} ${z} ${JSON.stringify(sound.patch)}`;
}
// The chord track's, one for each chord.
export const chordClips = (piece, clock = clockOf(piece)) => (piece.chordTrack?.sound ? piece.chords || [] : []).map((c) => { const start = clock.at(c.at), events = strikesOf(c, stepOf(piece.chordTrack.every, piece.meter)).map(([q, b]) => [round(clock.at(q) - start), b]), sound = struckTogether(piece.chordTrack.sound); return { id: c.id, part: "chords", start, seconds: events.at(-1)[0], events, sound, key: keyFor(events, sound) }; });
// Everything that can be heard on its own volume.
export const voicesOf = (piece) => [...piece.parts, ...(piece.chordTrack ? [piece.chordTrack] : [])];
// Its notes, to be drawn: { q, e, n, v, was? }, in beats from where it's placed. was: what it would be, if a chord hadn't moved it.
export function notesIn(item, piece, v = heard(item), how) {
  const out = [], down = new Map(), at = item.at;
  for (const [q, b, was] of beatsOf(item, piece, v, how)) { if (isOn(b)) { const n = { q: q - at, e: q - at + 0.1, n: b[1], v: b[2], ...(was === undefined ? {} : { was }) }; out.push(n); down.set(b[1], n); } else if (isOff(b) && down.has(b[1])) { down.get(b[1]).e = q - at; down.delete(b[1]); } }
  return out;
}
export const spanOf = (item, piece, v = heard(item)) => { const n = notesIn(item, piece, v); return n.length ? [item.at + Math.min(...n.map((x) => x.q)), item.at + Math.max(...n.map((x) => x.e))] : [placeOf(item, v), placeOf(item, v)]; };
// From the first thing there to the last, in beats; null if it's empty.
export function extent(piece) {
  if (!piece.placed.length) return null;
  const s = piece.placed.map((i) => spanOf(i, piece));
  return [Math.min(...s.map((x) => x[0])), Math.max(...s.map((x) => x[1]))];
}
export const audible = (piece, part) => !part.muted && (!voicesOf(piece).some((p) => p.solo) || !!part.solo);
// 0.8 is as it was played, and it can go past 1. What's stored has always meant this, so it may not change.
export const gainOf = (part) => ((part.volume ?? 0.8) / 0.8) ** 2;
// Where its slider is, from 0 to 1: each step is as many decibels as the next, from silence, then -48, to 12 louder.
const SPAN = 60, AS_PLAYED = 0.8;
export const dbOf = (part) => 20 * Math.log10(gainOf(part));
export const volumeAt = (x) => (x <= 0 ? 0 : 0.8 * 10 ** (((x - AS_PLAYED) * SPAN) / 40));
export const sliderOf = (part) => (gainOf(part) > 0 ? Math.max(0.01, Math.min(1, AS_PLAYED + dbOf(part) / SPAN)) : 0);
export const barName = (n) => String(n + 1);

// ---- the tracks --------------------------------------------------------------
function tracks(parts = []) {
  const out = [...parts];
  while (out.length < TRACKS) { const used = out.map((p, i) => p.color ?? i); out.push({ id: newId("t"), volume: 0.8, color: [0, 1, 2, 3].find((c) => !used.includes(c)) ?? out.length }); }
  return out;
}
export const colorNumber = (piece, id) => { const i = piece.parts.findIndex((p) => p.id === id); return piece.parts[i]?.color ?? Math.max(0, i); };
export const onTrack = (piece, id) => piece.placed.filter((i) => i.part === id);
export const soundOf = (piece, part) => part.sound || (onTrack(piece, part.id)[0] && heard(onTrack(piece, part.id)[0]).sound) || null;
// Its own name; or that of the idea that was put on it first (called), for as long as there's anything there; or Track 3.
// Never its instrument's: that can be changed, and is shown beside it.
export function nameOf(piece, part) {
  if (part.id === "chords") return "Chords";
  return part.name || (part.called && onTrack(piece, part.id).length ? part.called : `Track ${piece.parts.indexOf(part) + 1}`);
}
export function setSound(part, sound) { part.sound = sound; part.picked = true; }
// Something before bar 1 becomes bar 1: everything moves along by whole bars. (A first note that's only a little
// early belongs to the bar it was meant for.) Returns by how many beats.
export function begin(piece) {
  const first = extent(piece)?.[0] ?? 0, by = first < -0.25 ? Math.ceil((-first - 0.25) / piece.meter) * piece.meter : 0;
  if (!by) return 0;
  for (const i of piece.placed) i.at += by;
  if (piece.chords?.length) piece.chords = piece.chords.map((c) => ({ ...c, at: c.at + by }));
  if (piece.region) piece.region = { ...piece.region, from: piece.region.from + by, to: piece.region.to + by };
  if (piece.conductor) piece.conductor = { ...piece.conductor, at: piece.conductor.at + by };
  piece.moved = (piece.moved || 0) + by;
  return by;
}
// Typed. What has no beat of its own stretches along with the rest from now on.
export function setTempo(piece, bpm) {
  if (!(bpm > 0)) return false;
  const was = bpmOf(piece);
  for (const i of [...piece.placed, ...piece.aside]) for (const v of i.versions) if (!v.beats) v.went ??= was;
  piece.tempo = Math.max(20, Math.min(300, Math.round(bpm * 10) / 10)); piece.steady = true; piece.lead = null; return true;
}

// ---- making one --------------------------------------------------------------
export const newPiece = (name, bpm = 90, meter = 4) => ({ timeline: 1, id: newId("w"), name, created: Date.now(), saved: 0, steady: true, lead: null, meter, bpm, tempo: null, conductor: null, parts: tracks(), placed: [], aside: [], region: null, key: null, chords: [], chordTrack: { id: "chords", volume: 0.8 } });
// An idea, or a track of one, as a version. tempo is the idea's (tempo.js), or null.
export function versionOf(track, idea, tempo, name = idea.name) {
  return { id: newId("v"), ...(idea.id ? { source: idea.id } : {}), name, events: track.events, before: track.before || [], sound: track.sound, from: idea.from, to: idea.to, length: idea.length, meter: idea.meter || 4, times: 1, ...(track.quant?.length ? { quant: track.quant } : {}),
    beats: tempo?.beats.length > 1 ? beatsFrom(tempo, idea.from) : null };
}
function beatsFrom(tempo, from) {
  const even = steadyBeats(tempo), z = tempo.beats[0];
  return { zero: round(from + z), mine: tempo.beats.map((t) => round(t - z)), even: even.map((t) => round(t - even[0])), bpm: tempo.bpm };
}
// Something played while the piece was going: beats are when the piece's own were heard, on
// the idea's clock, the first of them at `at`. So it lands exactly where it was played.
export function playedOver(idea, { beats, at }, meter, name) {
  const tempo = givenTempo(beats, beats[0], beats.at(-1));
  return { at, version: { ...versionOf(idea, { ...idea, meter }, null, name), beats: tempo && beatsFrom(tempo, beats[0]) } };
}
export const itemOf = (versions, at = 0, part = null) => ({ id: newId("n"), part, at, pick: versions.at(-1).id, versions });

const meets = (a, b) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
// Is anything there; and is there something else?
const clash = (piece, part, span) => onTrack(piece, part).find((i) => meets(spanOf(i, piece), span) > 0.25);
const under = (piece, part, span, but, of = spanOf) => onTrack(piece, part).find((i) => i !== but && meets(of(i, piece), span) > 0.25);
export const emptyTrack = (piece) => piece.parts.find((p) => !onTrack(piece, p.id).length);
// Two ideas on top of each other become one, with every note of both. It goes by the beats of the one that was
// there, and each note stays where it was in the piece. What either was quantized or changed to is how it's written now.
function merge(piece, item, onto) {
  const v = heard(onto), l = linesOf(v, piece), at = placeOf(onto, v), here = (q) => l.zero + l.at(q - at), a = beatsOf(onto, piece), b = beatsOf(item, piece), keys = new Map(), pedals = new Map(), out = [];
  const all = [...a.map(([q, x]) => [q, x, 0]), ...b.map(([q, x]) => [q, x, 1])].sort((x, y) => x[0] - y[0] || isOn(x[1]) - isOn(y[1]));
  for (const [q, x, who] of all) {
    const st = x[0] & 0xf0, n = x[1];
    // A key both hold is struck again, and let go of when the last of them does.
    if (isOn(x)) { const s = keys.get(n) || new Set(); if (s.size) out.push([q, [0x80 | (x[0] & 15), n, 64]]); s.add(who); keys.set(n, s); out.push([q, x]); }
    else if (isOff(x)) { const s = keys.get(n); if (!s?.delete(who) || s.size) continue; out.push([q, x]); }
    // A pedal is down while either has it down.
    else if (st === 0xb0 && n >= 64 && n <= 69) { const p = pedals.get(n) || [0, 0], was = Math.max(...p); p[who] = x[2]; pedals.set(n, p); if (Math.max(...p) !== was) out.push([q, [x[0], n, Math.max(...p)]]); }
    else out.push([q, x]);
  }
  const times = out.map(([q, x]) => [here(q), x]), low = Math.min(...times.map((x) => x[0]), v.from), by = low < 0 ? -low : 0, events = times.map(([t, x]) => [round(t + by), x]), from = events[0]?.[0] ?? v.from + by, to = (events.at(-1)?.[0] ?? v.to + by) + 0.001, other = heard(item);
  const one = { ...v, events, before: [], from, to, length: to, merged: [...(v.merged || []), other.name, ...(other.merged || [])], ...(v.beats ? { beats: { ...v.beats, zero: round(v.beats.zero + by) } } : { beats0: round(l.zero + by) }) };
  delete one.quant; delete one.change;
  onto.versions[onto.versions.indexOf(v)] = one;
  // Other takes it had are still the piece's.
  const rest = item.versions.filter((x) => x !== other); if (rest.length) piece.aside.unshift(itemOf(rest));
  return onto;
}
// Everything it's on top of, one after another. of: what counts as where an idea is.
const mergeAll = (piece, item) => joined(piece, item);
export function joined(piece, item, of = spanOf) {
  let into = null;
  for (let o; (o = under(piece, item.part, of(into || item, piece), into || item, of)); ) { const from = into || item; merge(piece, from, o); piece.placed = piece.placed.filter((x) => x !== from); into = o; }
  return into;
}
export const labelOf = (v) => (v.merged?.length ? `${v.name} + ${v.merged.length} more` : v.name);

// An idea read at half or twice the speed of the piece, when that's plainly what happened, is counted again.
export function matched(v, piece) {
  if (!v.beats || !(piece.tempo || piece.conductor)) return 1;
  const far = (times) => Math.abs(Math.log((v.beats.bpm * times) / bpmOf(piece))), best = [1, 0.5, 2].reduce((a, b) => (far(b) < far(a) ? b : a));
  return far(best) < 0.2 ? best : 1;
}
// Puts an item on a track. Without drop, it's the track given if there's room there, or else the first empty one, and
// null if there's none: nothing is covered unasked. lead: if it's what sets the tempo and it bends, its track conducts.
// With drop it goes just there, and on top of another they become one.
// Returns { item, merged: it's part of another now, part, first: it sets the tempo, led: its track conducts now, times, sound: the track's, if it's not what it was played on }.
export function place(piece, item, at, { part = null, drop = false, count = true, lead: leading = false } = {}) {
  const v = heard(item), first = !piece.conductor && !!v.beats, alone = !piece.placed.length;
  if (count) for (const x of item.versions) x.times = matched(x, piece);
  item.at = at;
  const span = spanOf(item, piece), said = piece.parts.find((p) => p.id === part), into = said && (drop || !clash(piece, said.id, span)) ? said : emptyTrack(piece);
  if (!into) return null;
  if (!onTrack(piece, into.id).length) { if (!into.picked) into.sound = v.sound; delete into.called; }
  item.part = into.id; piece.placed.push(item);
  if (first) { if (alone) piece.meter = v.meter || 4; conduct(piece, item.id); }
  const onto = drop ? mergeAll(piece, item) : null, now = onto || item, sound = switched(into, v);
  const sets = first && !piece.tempo; if (sets) piece.tempo = Math.round(piece.conductor.bpm);
  const led = leading && first && bends(v) && lead(piece, into.id); follow(piece);
  return { item: now, merged: !!onto, part: into, first: sets, led, times: v.times || 1, sound };
}
export const switched = (part, v) => (part.sound && JSON.stringify(part.sound.patch) !== JSON.stringify(v.sound?.patch) ? part.sound : null);

// ---- a track that conducts ------------------------------------------------------
// Was it played freely? What's played to a metronome is even, and there's nothing to follow.
export function bends(v) { const b = v.beats?.mine || [], d = b.slice(1).map((t, i) => t - b[i]); return d.length > 1 && Math.max(...d) / Math.min(...d) > 1.02; }
// The timing of everything on a track that has beats of its own: how long each beat of the piece lasts. Between two
// ideas it goes on evenly at the tempo of the one before. null if nothing there has a clear beat.
function timing(piece, id) {
  const l = onTrack(piece, id).map((i) => [placeOf(i), heard(i)]).filter(([, v]) => v.beats).sort((a, b) => a[0] - b[0]).map(([at, v]) => {
    const l = linesOf(v, piece), times = v.times || 1, n = counted(v.beats.mine, times).length - 1, from = Math.max(0, Math.floor(l.index(v.from - l.zero) + 0.1));
    return { at, line: l, from: at + from, to: at + Math.max(from + 1, Math.min(n, Math.ceil(l.index(v.to - l.zero) - 0.1))), bpm: v.beats.bpm * times };
  });
  if (!l.length) return null;
  const start = Math.floor(l[0].from + 1e-6), end = Math.ceil(Math.max(...l.map((x) => x.to)) - 1e-6), mine = [0]; let home = 60 / l[0].bpm, last = l[0];
  for (let q = start; q < end; q++) {
    const x = l.findLast((x) => q + 0.5 >= x.from && q + 0.5 <= x.to); if (x) { last = x; home = 60 / x.bpm; }
    mine.push(round(mine.at(-1) + (x ? x.line.at(q + 1 - x.at) - x.line.at(q - x.at) : home)));
  }
  const bpm = l[0].bpm; return { id: null, version: null, at: start, mine, even: mine.map((_, k) => round((k * 60) / bpm)), bpm, after: last.bpm };
}
// A track takes over the tempo, from any other that had it; null for one steady tempo. False if nothing on it has a clear beat.
export function lead(piece, id) {
  if (!id) { piece.tempo ??= Math.round(bpmOf(piece)); piece.steady = true; piece.lead = null; return true; }
  const c = timing(piece, id); if (!c) return false;
  piece.lead = id; piece.steady = false; piece.conductor = c; return true;
}
// The track that conducts, or null.
export const leader = (piece) => (piece.steady ? null : piece.lead || piece.placed.find((i) => conducts(piece, i))?.part || null);

// ---- following one idea's timing, in pieces from before -------------------------
// The one that's followed, when the piece isn't steady. // False if its beat isn't clear enough to conduct.
export function conduct(piece, id) {
  const item = piece.placed.find((i) => i.id === id), v = item && heard(item);
  if (!v?.beats) return false;
  piece.conductor = { id, version: v.id };
  follow(piece);
  return true;
}
// The timing goes along with the idea that gives it; if that's gone, it stays as it was.
export function follow(piece) {
  if (piece.lead) { if (!piece.steady) piece.conductor = timing(piece, piece.lead) || piece.conductor; return; }
  const c = piece.conductor, item = c && piece.placed.find((i) => i.id === c.id), v = item?.versions.find((x) => x.id === c.version);
  if (v?.beats) { const times = v.times || 1; Object.assign(c, { at: placeOf(item, v), mine: counted(v.beats.mine, times), even: counted(v.beats.even, times), bpm: v.beats.bpm * times }); }
}
export const conducts = (piece, item) => piece.lead ? item.part === piece.lead && !!heard(item).beats : piece.conductor?.id === item.id && item.versions.some((v) => v.id === piece.conductor.version);

// ---- changing it ---------------------------------------------------------------
// To another place, and track. On top of another idea they become one, unless join is false. Returns { item: the one it's in now,
// merged, sound: the new track's, if it isn't what it was heard on before }.
export function move(piece, id, at, { part = null, join: joins = true } = {}) {
  const i = piece.placed.find((x) => x.id === id); if (!i) return null;
  i.at = at; const was = piece.parts.find((p) => p.id === i.part)?.sound || heard(i).sound; let sound = null;
  const into = part && part !== i.part && piece.parts.find((p) => p.id === part); if (into) { if (!into.picked && !onTrack(piece, into.id).length) into.sound = soundOf(piece, piece.parts.find((p) => p.id === i.part)) || heard(i).sound; i.part = into.id; sound = switched(into, { sound: was }); }
  const onto = joins ? mergeAll(piece, i) : null;
  follow(piece); return { item: onto || i, merged: !!onto, sound };
}
// Moves one end of an idea to a beat of the piece, or the note nearest it. What's past it is still there.
export function trim(piece, id, end, q) {
  const i = piece.placed.find((x) => x.id === id), v = i && heard(i); if (!v) return false;
  const l = linesOf(v, piece), t = l.zero + l.at(q - placeOf(i, v)), to = end === "from" ? snapStart(v, t) : snapEnd(v, t); if (Math.abs(to - v[end]) < 1e-4) return false;
  if (!v.beats && end === "from") v.beats0 ??= l.zero;
  v[end] = to; follow(piece); return true;
}
export function recount(piece, id, by) { const v = heard(piece.placed.find((x) => x.id === id)), t = (v.times || 1) * by; if (t > 2 || t < 0.5) return false; v.times = t; follow(piece); return true; }
// Off its track, and gone but for undoing. (One brought in from scratch is still there.)
export function takeAway(piece, id) { const k = piece.placed.findIndex((x) => x.id === id); if (k < 0) return null; const [i] = piece.placed.splice(k, 1); follow(piece); return i; }
export function bringBack(piece, id, at, how) { const k = piece.aside.findIndex((x) => x.id === id); if (k < 0) return null; const r = place(piece, piece.aside[k], at, how); if (r) piece.aside.splice(k, 1); return r; }
export function letGo(piece, id) { const n = piece.aside.length; piece.aside = piece.aside.filter((x) => x.id !== id); return piece.aside.length < n; }
export function pick(piece, id, by) { const i = piece.placed.find((x) => x.id === id), n = i.versions.length, k = i.versions.indexOf(heard(i)); i.pick = i.versions[(k + by + n) % n].id; follow(piece); return heard(i); }
// The version that's heard goes on a track of its own, together with the one it was an alternative to. null if none is empty.
export function layer(piece, id) {
  const i = piece.placed.find((x) => x.id === id), v = heard(i);
  const track = emptyTrack(piece); if (i.versions.length < 2 || !track) return null;
  if (!track.picked) track.sound = piece.parts.find((p) => p.id === i.part)?.sound || v.sound;
  const part = track.id, k = i.versions.indexOf(v), own = { ...itemOf([v], placeOf(i, v), part) };
  i.versions.splice(k, 1); i.pick = i.versions[Math.max(0, k - 1)].id; delete v.shift;
  piece.placed.push(own);
  if (piece.conductor?.id === i.id && piece.conductor.version === v.id) piece.conductor.id = own.id;
  follow(piece);
  return own;
}

// ---- from a looped piece ---------------------------------------------------------
// The same music, once through as far as anything was played over it, and set to go
// round. Takes become versions. The looped piece itself stays as it is.
export function fromLooped(idea, tempo, name = idea.name) {
  const loop = loopOf(idea.loop ? idea : { ...idea, loop: { seconds: Math.max(1, idea.to - idea.from), times: 1 } }, tempo), piece = newPiece(name, tempo?.bpm || 90, idea.meter || 4);
  piece.steady = !!(tempo && idea.steady); piece.parts = [];
  // Without a beat, one's made up that fits the loop evenly.
  let n = loop.beats.length - 1, mine = loop.beats, even = loop.sounds, bpm = tempo?.bpm;
  if (!(n > 0)) { n = piece.meter * Math.max(1, Math.round((loop.cycle * 1.5) / piece.meter)); bpm = (60 * n) / loop.cycle; mine = even = Array.from({ length: n + 1 }, (_, k) => (k * loop.cycle) / n); piece.bpm = bpm; }
  const l = line(mine, bpm), e = line(even, bpm);
  // Beats over some rounds of a track, which may have been made when the loop was another length.
  const rounds = (zero, cycle, k) => { const each = Math.max(1, Math.round(l.index(cycle))), M = [], E = []; for (let j = 0; j < k; j++) for (let b = 0; b < each; b++) { M.push(round(j * cycle + l.at(b))); E.push(round(j * e.at(each) + e.at(b))); } M.push(round(k * cycle)); E.push(round(k * e.at(each))); return { zero: round(zero), mine: M, even: E, bpm }; };
  const version = (t, own, quant) => {
    const cycle = own || !(t.cycle > 0) ? loop.cycle : t.cycle, zero = own || !(t.cycle > 0) ? loop.zero : t.zero, last = t.events.filter(([, b]) => isOn(b)).at(-1)?.[0] ?? zero;
    const k = own || !(t.cycle > 0) ? 1 : Math.max(1, Math.min(t.loops || 1, Math.ceil((last - zero + 1e-3) / cycle))), from = own || !(t.cycle > 0) ? idea.from : Math.max(0, zero - 0.05);
    const to = own || !(t.cycle > 0) ? Math.min(Math.max(idea.to, idea.from + 0.05), loop.zero + loop.cycle, own ? landing({ events: t.events, own: true }, loop) : Infinity) : zero + k * cycle;
    return { id: newId("v"), name: (own ? idea.name : t.name) || "Take", events: t.events, before: t.before || [], sound: t.sound, from, to: round(to), length: t.length ?? idea.length, meter: piece.meter, times: 1, beats: rounds(zero, cycle, k), ...(quant?.length ? { quant } : {}), k };
  };
  let most = 1;
  const add = (t, own) => {
    const from = t.takes?.length > 1 ? t.takes : [t], versions = from.map((x) => version({ ...x, name: t.takes?.length > 1 ? x.name : t.name, sound: x.sound || t.sound }, own, x === t || x.id === t.pick ? t.quant ?? x.quant : x.quant)), at = Math.max(0, from.findIndex((x) => x.id === t.pick)), item = itemOf(versions);
    item.pick = versions[at].id; most = Math.max(most, versions[at].k);
    const part = { id: newId("t"), ...(t.name === t.sound?.name ? {} : { name: t.name }), sound: t.sound, color: piece.parts.length, volume: 0.8, ...(t.muted ? { muted: true } : {}) }; item.part = part.id;
    piece.parts.push(part); piece.placed.push(item);
    return item;
  };
  const all = piecesOf(idea).map((t) => ({ t: t.draft ? { ...t, takes: idea.draft.takes, pick: idea.draft.pick } : t, own: !!t.own })), made = all.map(({ t, own }) => ({ item: add(t, own), own }));
  // The conductor bends each round the same way, so its beats go on for all of them.
  const long = rounds(loop.zero, loop.cycle, most);
  for (const { item, own } of made) if (own) for (const v of item.versions) v.beats = long;
  // What's shorter comes round again under what's longer.
  for (const { item } of made) { const { k } = heard(item); for (let j = k; j < most; j += k) piece.placed.push({ ...item, id: newId("n"), at: j * n, versions: item.versions.map((v) => ({ ...v })) }); }
  for (const i of piece.placed) for (const v of i.versions) delete v.k;
  const own = made.find((m) => m.own)?.item;
  piece.conductor = { id: own?.id || null, version: own?.pick || null, at: 0, mine: long.mine, even: long.even, bpm };
  piece.region = { from: 0, to: most * n, on: true };
  piece.parts = tracks(piece.parts);
  return piece;
}
// A plain idea, every track of it, ready to be placed together: [{ version, name }…].
export const versionsOf = (idea, tempo, name) => tracksOf(idea).map((t, i) => versionOf(t, idea, tempo, i ? `${name}, ${t.name}` : name));

// ---- files --------------------------------------------------------------------------
// piece.json for one of these. Add to it; never drop or rename a field.
export const fileOf = (piece) => ({ flowstation: 2, ...piece });
const good = (i) => i && Number.isFinite(i.at) && Array.isArray(i.versions) && i.versions.length > 0 && i.versions.every((v) => Array.isArray(v.events) && Number.isFinite(v.from) && Number.isFinite(v.to));
export const isTimeline = (p) => !!p && p.timeline >= 1 && Array.isArray(p.placed) && Array.isArray(p.parts);
export function opened(p) {
  const { flowstation, ...rest } = p, piece = { ...newPiece(p.name || "Project", p.bpm > 0 ? p.bpm : 90, p.meter || 4), steady: false, ...rest };
  piece.placed = piece.placed.filter(good); piece.aside = (Array.isArray(p.aside) ? p.aside : []).filter(good);
  for (const i of piece.placed) if (!piece.parts.some((x) => x.id === i.part)) piece.parts.push({ id: i.part ??= newId("t"), volume: 0.8 });
  if (!(piece.conductor?.mine?.length && piece.conductor.even?.length && piece.conductor.bpm > 0)) piece.conductor = null;
  if (!piece.parts.some((x) => x.id === piece.lead)) piece.lead = null;
  return ready(piece);
}
// One from before there were four tracks, or before a piece began at bar 1. It's heard as it was.
export function ready(piece) {
  piece.parts.forEach((p, i) => { p.color ??= i; if (!p.sound) { const l = onTrack(piece, p.id).map((i) => heard(i).sound); if (l.length && l.every((s) => JSON.stringify(s?.patch) === JSON.stringify(l[0]?.patch))) p.sound = l[0]; } });
  piece.key ??= null; piece.chords = (Array.isArray(piece.chords) ? piece.chords : []).filter(goodChord); piece.chordTrack ??= { id: "chords", volume: 0.8 };
  piece.parts = tracks(piece.parts); begin(piece); return piece;
}
// Everything to export, from bar 1 (or a bar before, if its first note is a little early): { start, seconds, beats, parts: [{ part, events, clips }] }.
export function wholeOf(piece) {
  const x = extent(piece) || (piece.chords?.length ? [0, 0] : null); if (!x) return null; x[1] = Math.max(x[1], chordsEnd(piece));
  const clock = clockOf(piece), m = piece.meter, from = x[0] < -0.02 ? -m : 0, start = clock.at(from), clips = [...piece.placed.map((i) => clipOf(i, piece, clock)), ...chordClips(piece, clock)], beats = [];
  for (let q = from; q <= Math.ceil(x[1]) + 1; q++) beats.push(round(clock.at(q) - start));
  const parts = voicesOf(piece).map((part) => { const own = clips.filter((c) => c.part === part.id); return { part, clips: own, sound: own[0]?.sound, events: own.flatMap((c) => c.events.map(([t, b]) => [c.start - start + t, b])).sort((a, b) => a[0] - b[0]) }; }).filter((p) => p.clips.length);
  return { start, seconds: Math.max(...clips.map((c) => c.start - start + c.seconds)), beats, parts };
}
