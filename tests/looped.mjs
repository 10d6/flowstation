// How looped pieces were made, heard and saved, before there were tracks. The app only reads them now
// (loop.js); this is kept so the tests can go on making them, and check that they still open as they were.
import { ownName, slice, tracksOf } from "../web/js/phrases.js";
import { gridOf, landing, played } from "../web/js/quantize.js";
import { between, steadyBeats } from "../web/js/tempo.js";
import { midiFile } from "../web/js/files.js";
import { clean, trackName } from "../web/js/piece.js";
import { freeName, isPiece, loopOf, picked, piecesOf } from "../web/js/loop.js";

const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0, isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2]), isCC = (b) => (b[0] & 0xf0) === 0xb0;
const isPedal = (b) => isCC(b) && b[1] >= 64 && b[1] <= 67 && b[1] !== 65;
const round = (t) => Math.round(t * 1e4) / 1e4, enc = (s) => new TextEncoder().encode(s);

// One time through a track, as [round, seconds into it, bytes], and how many rounds it lasts.
function once(track, idea, loop) {
  const lands = landing(track, loop), last = track.own ? track.events.filter(([t, b]) => isOn(b) && t >= lands - 1e-6) : [];
  track = played(track, loop.grid);
  const made = !track.own && track.cycle > 0, c0 = made ? track.cycle : loop.cycle, span = made ? Math.max(1, track.loops || 1) : 1, z0 = made ? track.zero : loop.zero, move = made ? z0 - loop.zero : 0;
  const part = made ? slice({ ...track, from: z0, to: z0 + span * c0 }) : slice({ ...track, from: idea.from, to: Math.min(Math.max(idea.to, idea.from + 0.05), loop.zero + loop.cycle) }), out = [], lost = new Set();
  for (const [t, b] of part.events) {
    const at = made ? t : t + idea.from - loop.zero, j = Math.min(span - 1, Math.max(0, Math.floor((at + 2e-4) / c0)));
    let s = at - j * c0 + move;
    // The loop was made shorter, or starts later: what no longer fits isn't heard, but stays in the track.
    if (isOn(b)) { if (s > loop.cycle - 1e-3 || last.some(([at, x]) => x[1] === b[1] && Math.abs(at - t - idea.from) < 2e-4) || s < (track.own ? -0.13 : -0.05)) { lost.add(b[1]); continue; } lost.delete(b[1]); } else if (isOff(b) && lost.delete(b[1])) continue;
    // Struck just before the first beat, it's kept there: see unroll().
    s = Math.max(track.own && isOn(b) ? -0.13 : 0, Math.min(loop.cycle, s));
    if (track.own && isOff(b)) s = Math.max(0.02, s);
    out.push([j, s, b]);
  }
  return { out, span };
}
// A track for the length of the piece, round after round. Where one ends and
// the next begins, a pedal that's down on both sides stays down.
export function unroll(track, idea, loop) {
  const { out, span } = once(track, idea, loop), list = [], down = new Set(), from = new Set(out.filter(([j, s, b]) => j === 0 && s < 1e-4 && isPedal(b) && b[2]).map(([, , b]) => b[1]));
  for (let k = 0; k < loop.times; k += span) for (const [j, s, b] of out) {
    if (k + j >= loop.times) break;
    const more = k + span < loop.times, seam = j === span - 1 && s > loop.cycle - 0.02;
    if (more && isPedal(b) && !b[2] && from.has(b[1]) && (seam || (span === 1 && track.own && s >= out.at(-1)[1] - 1e-4))) continue;
    if (isOn(b)) down.add(b[1]); else if (isOff(b)) down.delete(b[1]);
    list.push([k + j, s, b]);
  }
  for (const n of down) list.push([loop.times - 1, loop.cycle, [0x80, n, 64]]);
  return list.some(([, s]) => s < 0) ? early(list, loop) : list;
}
// Notes a little ahead of the round they begin: they sound at the end of the one
// before, just as far ahead. The very first has nowhere to go, so it's on the beat.
function early(list, loop) {
  const out = list.map(([k, s, b]) => (s >= 0 ? [k, s, b] : k ? [k - 1, loop.cycle + s, b] : [0, 0, b])).map((e, i) => [e, i]).sort(([a, i], [b, j]) => a[0] - b[0] || a[1] - b[1] || i - j).map(([e]) => e), down = new Map(), done = [];
  // The key may still be down from before: it comes up first, and only once.
  for (const e of out) {
    const n = e[2][1], held = down.get(n) || 0;
    if (isOn(e[2])) { if (held) done.push([e[0], e[1], [0x80, n, 64]]); down.set(n, held + 1); } else if (isOff(e[2])) { if (!held) continue; down.set(n, held - 1); if (held > 1) continue; }
    done.push(e);
  }
  return done;
}
// The same as it's heard, in seconds from the start of the piece, ready to save.
export function wholePart(track, idea, loop) {
  const events = unroll(track, idea, loop).map(([k, s, b]) => [k * loop.heard + loop.on(s), b]).sort((a, b) => a[0] - b[0]), seconds = loop.times * loop.heard, beats = [];
  if (loop.sounds.length) { for (let k = 0; k < loop.times; k++) for (const b of loop.sounds.slice(0, -1)) beats.push(k * loop.heard + b); beats.push(seconds); }
  return { events, seconds, notes: events.filter(([, b]) => isOn(b)).length, ...(beats.length ? { beats } : {}) };
}

// ---- takes -----------------------------------------------------------------
// Catches what's played over a piece and cuts it where the piece starts again.
// Times are seconds into the piece as it was played. A pedal that went down
// before a take is down from its start.
const EARLY = 0.12;          // a note struck this soon before the start, and held into it, belongs to the start
export class Catcher {
  constructor(length, before = []) { this.length = length; this.controls = new Map(); for (const b of before) this.control(b); this.fresh(0); }
  control(b) { const s = b[0] & 0xf0; if (s === 0xb0) { if (b[1] < 120) this.controls.set(`${b[0]}:${b[1]}`, [...b]); } else if (s === 0xe0 || s === 0xd0) this.controls.set(`${b[0]}`, [...b]); }
  fresh(at, carried = []) { this.before = [...this.controls.values()].map((b) => [...b]); this.from = at; this.events = carried.map((b) => [0, b]); this.down = new Map(carried.map((b, i) => [b[1], i])); this.carried = carried.length; }
  get notes() { return this.events.reduce((n, [, b]) => n + (isOn(b) ? 1 : 0), 0); }
  // Only notes that came over from the end of the round before: not a take yet.
  get empty() { return this.notes <= this.carried; }
  take(t, b) {
    t = round(Math.max(0, Math.min(this.length, t)));
    if (isOn(b)) this.down.set(b[1], this.events.length); else if (isOff(b)) { if (!this.down.delete(b[1])) return; } else this.control(b);
    this.events.push([t, b]);
  }
  // Ends the take at t. Returns it, or null if nothing was played.
  cut(t = this.length) {
    const end = round(Math.min(this.length, t)), over = [], events = this.events.slice(), whole = end >= this.length - 1e-6;
    for (const [n, i] of [...this.down].sort((a, b) => b[1] - a[1])) {
      const [at, b] = events[i];
      if (whole && at > this.length - EARLY && this.notes > 1) { over.push(b); events.splice(i, 1); } else events.push([end, [0x80 | (b[0] & 15), n, 64]]);
    }
    const on = events.filter(([, b]) => isOn(b)), lone = this.empty && this.carried > 0;
    const take = on.length && !lone ? { events, before: this.before, notes: on.length, covers: round(events.reduce((m, [t, b]) => (isOff(b) ? Math.max(m, t) : m), 0) - on[0][0]) } : null;
    this.fresh(whole ? 0 : end, over);
    return take;
  }
}
// Is it more than a few stray notes? A quarter of a round of playing is.
export const worth = (take, cycle) => take.covers >= cycle * 0.25;

// Puts a take on a track that's being worked on, and chooses it: the last one
// is the one, unless it was only a few notes.
export const MOST = 40;
export function addTake(idea, take, loop, sound) {
  const d = (idea.draft ??= { takes: [], pick: null, count: 0 }), id = `k${++d.count}`;
  const t = { id, name: `Take ${d.count}`, events: take.events.map(([s, b]) => [round(s + loop.zero), b]), before: take.before, notes: take.notes, covers: take.covers, length: round(loop.zero + loop.take * loop.cycle), zero: loop.zero, cycle: loop.cycle, loops: loop.take, sound };
  d.takes.push(t);
  if (worth(t, loop.cycle) || !d.pick) d.pick = id;
  // Only so many are held: the oldest that isn't chosen goes.
  while (d.takes.length > MOST) d.takes.splice(d.takes.findIndex((x) => x.id !== d.pick), 1);
  return t;
}
// The chosen take becomes a track. The others stay with it, to change to later.
export function settle(idea) {
  const d = idea.draft, t = picked(d);
  if (!t) return null;
  const { id, name, ...rest } = t, track = { ...rest, name: freeName(idea, d.name || t.sound?.name || "Piano"), ...(d.takes.length > 1 ? { takes: d.takes, pick: id } : {}) };
  (idea.layers ??= []).push(track);
  delete idea.draft;
  return track;
}

// ---- as files ------------------------------------------------------------------
// A slice (from phrases.js) made ready to save: moved to begin on a beat, held
// steady or as it was played. beats are its own, for the MIDI file's tempo.
export function onBeats(part, tempo, steady) {
  const to = steady ? steadyBeats(tempo) : tempo.beats, move = steady ? between(tempo.beats, to) : (t) => t, zero = to[0];
  return { ...part, events: part.events.map(([t, b]) => [Math.max(0, move(t) - zero), b]), seconds: move(part.seconds) - zero, beats: to.map((t) => t - to[0]) };
}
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
