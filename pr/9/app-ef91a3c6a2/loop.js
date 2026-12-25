// Working on a piece: an idea that goes round, what's played over it, and the
// takes to choose from. No page or audio code here (tests/loop.test.mjs).
//
// Everything's on the idea's own clock, as it was played. A piece is the idea
// from its first beat, going round `times` times; one round is `cycle` seconds.
// Held steady, a round is `heard` seconds instead, and on()/off() go between.
import { ownName, slice } from "./phrases.js";
import { gridOf, landing, played } from "./quantize.js";
import { between, steadyBeats } from "./tempo.js";

const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0, isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2]), isCC = (b) => (b[0] & 0xf0) === 0xb0;
const isPedal = (b) => isCC(b) && b[1] >= 64 && b[1] <= 67 && b[1] !== 65;
const round = (t) => Math.round(t * 1e4) / 1e4;
export const LONG = 180;     // seconds a piece made of a short loop comes to, about
const SHORT = 32;            // up to this long, an idea is taken for a loop that should have no seam

// How an idea would go round if nobody says: { bars or seconds, times }. A short
// one has no gap, for about three minutes; a note that lands on the bar after
// the last is the next round's first. A long one has a bar's rest, once.
export function suggest(idea, tempo) {
  const long = idea.to - idea.from, m = idea.meter || 4, seamless = long <= SHORT;
  if (!tempo) { const seconds = Math.max(1, Math.ceil(long * 2) / 2) + (seamless ? 0 : 2); return { seconds, times: seamless ? Math.max(1, Math.round(LONG / seconds)) : 1 }; }
  const on = idea.events.filter(([t, b]) => isOn(b) && t >= idea.from - 1e-6 && t < idea.to - 1e-3), last = on.length ? on.at(-1)[0] - idea.from : long;
  const beat = Math.floor(between(tempo.beats, tempo.beats.map((_, i) => i))(last) + 0.15);
  const bars = seamless ? Math.max(1, Math.ceil(beat % m === 0 && beat >= m ? beat / m : (beat + 1) / m)) : Math.ceil((beat + 1) / m) + 1;
  return { bars, times: seamless ? Math.max(1, Math.round(LONG / loopOf({ ...idea, loop: { bars, times: 1 } }, tempo).cycle)) : 1 };
}

// Worked on, or set by hand? Until then it's only a suggestion, and the idea is saved as it is.
// (An idea that became a piece says so for good.)
export const isPiece = (idea) => !!idea.piece || !!idea.loop && (!idea.loop.auto || !!idea.draft?.takes.length || !!idea.layers?.some((l) => l.cycle > 0));

// take: how many rounds each take lasts.
export function loopOf(idea, tempo) {
  const m = idea.meter || 4, { bars, seconds, times } = idea.loop, take = Math.min(times, idea.loop.take || times), steady = !!(tempo && idea.steady);
  if (!tempo || !bars) { const c = seconds || Math.max(1, idea.to - idea.from); return { zero: idea.from, cycle: c, heard: c, times, take, meter: m, grid: null, beats: [], sounds: [], on: (t) => t, off: (t) => t, steady: false }; }
  const n = bars * m, home = 60 / tempo.bpm, S = steadyBeats(tempo);
  const lay = (B) => { const out = [0]; for (let i = 1; i <= n; i++) out.push(i < B.length ? B[i] - B[0] : out[i - 1] + home); return out; };
  const A = lay(tempo.beats), H = steady ? lay(S) : A;
  return { zero: idea.from + tempo.beats[0], cycle: A[n], heard: H[n], times, take, bars, from: idea.from, to: idea.to, meter: m, grid: gridOf(idea, tempo), beats: A, sounds: H, on: steady ? between(A, H) : (t) => t, off: steady ? between(H, A) : (t) => t, steady };
}

// The tracks of a piece: the idea itself, those kept, and the one being worked
// on, by the take that's chosen.
// The first name that's free: Felt, then Felt 2.
export const freeName = (idea, base) => { const names = [ownName(idea), ...(idea.layers || []).map((l) => l.name)]; let name = base; for (let k = 2; names.includes(name); k++) name = `${base} ${k}`; return name; };
export const picked = (d) => d?.takes?.find((t) => t.id === d.pick) || null;
export function piecesOf(idea) {
  const draft = picked(idea.draft);
  // Deleted, the first track is only out of sight: its notes still set the beat and the length.
  return [...(idea.gone ? [] : [{ id: "own", own: true, name: ownName(idea), events: idea.events, before: idea.before, sound: idea.sound, muted: !!idea.muted, quant: idea.quant }]),
    ...(idea.layers || []).map((l, i) => ({ ...l, id: `t${i}`, index: i })), ...(draft ? [{ ...draft, id: "draft", draft: true, name: freeName(idea, idea.draft.name || draft.sound?.name || "Piano") }] : [])];
}

// One time through a track, as [round, seconds into it, bytes], and how many rounds it lasts.
function once(track, idea, loop) {
  const lands = landing(track, loop), last = track.own ? track.events.filter(([t, b]) => isOn(b) && t >= lands - 1e-6) : [];
  track = played(track, loop.grid, loop);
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
// Another take for a track that's settled already.
export function choose(idea, index, id) {
  const l = idea.layers[index], t = l?.takes?.find((x) => x.id === id);
  if (!t) return;
  const { id: _, name, ...rest } = t;
  delete l.quant;
  Object.assign(l, rest, { pick: id });
}

// Lets go of one. False if it's all there is of a track that's settled.
export function dropTake(holder, id, draft) {
  if (!draft && holder.takes.length < 2) return false;
  holder.takes = holder.takes.filter((t) => t.id !== id);
  if (holder.pick === id) holder.pick = holder.takes.at(-1)?.id ?? null;
  return true;
}

// Where a moment of a piece is, from how long it's been going: which take, how
// far into it (as played), and how long that take is.
export function placeOf(loop, pos) {
  const whole = loop.times * loop.heard, per = Math.ceil(loop.times / loop.take), pass = Math.floor(pos / whole + 1e-9), at = Math.max(0, pos - pass * whole), k = Math.min(loop.times - 1, Math.floor(at / loop.heard + 1e-9)), unit = Math.floor(k / loop.take);
  const raw = k * loop.cycle + loop.off(Math.min(loop.heard, at - k * loop.heard));
  return { take: pass * per + unit, raw, t: raw - unit * loop.take * loop.cycle, length: Math.min(loop.take, loop.times - unit * loop.take) * loop.cycle };
}
// The other way: from seconds as played to seconds as heard.
export const heardAt = (loop, raw) => { const k = Math.max(0, Math.min(loop.times - 1, Math.floor(raw / loop.cycle + 1e-9))); return k * loop.heard + loop.on(Math.max(0, raw - k * loop.cycle)); };

// ---- merging -----------------------------------------------------------------
// Several takes as one. Notes that don't get in each other's way are all in.
// Where two takes struck the same note, or its neighbour, at nearly the same
// moment, the one closest to the beat stays (the later take, if there's no
// telling). A take's own notes never compete with each other.
const SPOTS = [[0, 0], [1, 0], [0.5, 0.002], [0.25, 0.007], [0.75, 0.006], [1 / 3, 0.009], [2 / 3, 0.008]];
export function mergeTakes(takes, loop) {
  const B = loop.beats, beat = B.length > 1 ? loop.cycle / (B.length - 1) : 0.5, near = Math.min(0.11, beat * 0.2), index = B.length > 1 ? between(B, B.map((_, i) => i)) : null;
  const off = (t) => { if (!index) return 0; const s = (((t - loop.zero) % loop.cycle) + loop.cycle) % loop.cycle, f = index(s) % 1; return Math.min(...SPOTS.map(([at, odd]) => Math.abs(f - at) * beat + odd)); };
  const all = takes.map((take, k) => {
    const notes = [], down = new Map(), rung = []; let pedal = take.before.some((b) => isCC(b) && b[1] === 64 && b[2] >= 64);
    for (const [t, b] of take.events) {
      if (isOn(b)) { const n = { t, e: t + 0.1, sung: null, b, k }; notes.push(n); down.set(b[1], n); }
      else if (isOff(b)) { const n = down.get(b[1]); if (n) { n.e = t; down.delete(b[1]); if (pedal) rung.push(n); } }
      else if (isCC(b) && b[1] === 64) { const was = pedal; pedal = b[2] >= 64; if (was && !pedal) for (const n of rung.splice(0)) n.sung = t; }
    }
    for (const n of rung) n.sung = take.events.at(-1)[0];
    return notes;
  });
  // The pedalling is one take's: the one with the most notes. The others' notes are held as long as their own pedal held them.
  const main = all.reduce((a, n, k) => (n.length >= all[a].length ? k : a), 0), pool = all.flat().map((n) => ({ ...n, cost: off(n.t), e: n.k === main ? n.e : Math.max(n.e, n.sung ?? 0) }));
  pool.sort((a, b) => (Math.abs(a.cost - b.cost) > 0.004 ? a.cost - b.cost : b.k - a.k || a.t - b.t));
  const kept = [];
  for (const n of pool) if (!kept.some((o) => o.k !== n.k && Math.abs(o.t - n.t) < near && Math.abs(o.b[1] - n.b[1]) <= 2)) kept.push(n);
  // One key can't be down twice: the later stroke ends the earlier.
  kept.sort((a, b) => a.b[1] - b.b[1] || a.t - b.t);
  for (let i = 1; i < kept.length; i++) if (kept[i].b[1] === kept[i - 1].b[1] && kept[i - 1].e > kept[i].t) kept[i - 1].e = Math.max(kept[i - 1].t + 0.01, kept[i].t - 0.004);
  const order = (b) => (isOff(b) ? 0 : isOn(b) ? 2 : 1), m = takes[main];
  const events = [...kept.flatMap((n) => [[round(n.t), n.b], [round(n.e), [0x80 | (n.b[0] & 15), n.b[1], 64]]]), ...m.events.filter(([, b]) => !isOn(b) && !isOff(b))].sort((a, b) => a[0] - b[0] || order(a[1]) - order(b[1]));
    return { events, before: m.before, notes: kept.length, covers: round(Math.max(...kept.map((n) => n.e)) - Math.min(...kept.map((n) => n.t))), length: m.length, zero: m.zero, cycle: m.cycle, loops: Math.max(...takes.map((t) => t.loops || 1)), sound: m.sound, ...(takes.at(-1).quant ? { quant: takes.at(-1).quant } : {}) };
}
// Merges a track's takes into one more, and chooses it. The takes stay as they were.
export function mergeInto(holder, loop) {
  const from = holder.takes.filter((t) => !t.merged && t.cycle === holder.takes.at(-1).cycle), d = holder;
  if (from.length < 2) return null;
  d.takes = d.takes.filter((t) => !t.merged);
  const t = { id: `m${Date.now().toString(36)}`, name: "Merged", merged: true, ...mergeTakes(from, { ...loop, zero: from[0].zero, cycle: from[0].cycle }) };
  d.takes.push(t); d.pick = t.id;
  return t;
}
