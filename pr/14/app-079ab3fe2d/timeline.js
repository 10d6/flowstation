// A piece on a timeline: ideas put anywhere, before bar 1 too, in up to four
// parts, with one of them conducting. No page or audio code here
// (tests/timeline.test.mjs).
//
// Places are in beats from bar 1, which begins at 0; they can be negative.
//   timeline   1, which says it's one of these and not a looped piece (loop.js)
//   parts      [{ id, name, volume, muted, solo, color }]
//   placed     [{ id, part, at, pick, versions }]   one version is heard
//   aside      the same, for what belongs to the piece but has no place yet
//   conductor  { id, version, at, mine, even, bpm } or null. The timing is kept here too,
//              so taking the conductor out changes nothing until another is chosen
//   bpm        the tempo while nothing conducts
//   region     { from, to, on }: the stretch that loops, if it's on
// A version is what was played and how its own beats fell. It's never changed:
//   { id, name, events, before, sound, from, to, length, meter, beats, times, quant?, shift? }
//   beats      { zero, mine, even, bpm }, or null if they weren't clear. zero is when the first
//              fell, on the idea's clock; mine and even count from there, in seconds
import { landing, played } from "./quantize.js";
import { slice, tracksOf } from "./phrases.js";
import { givenTempo, steadyBeats } from "./tempo.js";
import { loopOf, piecesOf } from "./loop.js";

const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0, isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2]);
const round = (t) => Math.round(t * 1e4) / 1e4;
export const PARTS = 4;
let made = 0;
export const newId = (kind) => `${kind}${Date.now().toString(36)}${(made++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// ---- beats and seconds -------------------------------------------------------
// A line of beats, and past either end at an even tempo. at(beat) → seconds, index(seconds) → beat.
export function line(B, bpm) {
  const n = B.length - 1, home = 60 / bpm;
  return {
    at: (q) => { if (q <= 0) return B[0] + q * home; if (q >= n) return B[n] + (q - n) * home; const k = Math.floor(q); return B[k] + (q - k) * (B[k + 1] - B[k]); },
    index: (s) => { if (s <= B[0]) return (s - B[0]) / home; if (s >= B[n]) return n + (s - B[n]) / home; let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (B[m] <= s) lo = m; else hi = m - 1; } return lo + (s - B[lo]) / (B[lo + 1] - B[lo]); },
  };
}
// The same beats counted twice or half as fast.
function counted(B, times) {
  if (times === 2) return B.slice(0, -1).flatMap((t, i) => [t, (t + B[i + 1]) / 2]).concat(B.at(-1));
  if (times === 0.5) { const out = B.filter((_, i) => i % 2 === 0); if (B.length % 2 === 0) out.push(2 * B.at(-1) - B.at(-2)); return out; }
  return B;
}
export const bpmOf = (piece) => piece.conductor?.bpm || piece.bpm;
// When each beat of the piece is heard, in seconds from bar 1: at(beat), and beat(seconds).
export function clockOf(piece) {
  const c = piece.conductor, l = c ? line(piece.steady ? c.even : c.mine, c.bpm) : line([0], piece.bpm), by = c ? c.at : 0, zero = l.at(-by);
  return { at: (q) => l.at(q - by) - zero, beat: (s) => by + l.index(s + zero) };
}
// An idea's own beats. One without any goes by the piece's tempo, from its first note.
export function linesOf(v, piece) {
  const times = v.times || 1, b = v.beats;
  return b ? { zero: b.zero, ...line(counted(b.mine, times), b.bpm * times) } : { zero: v.events.find(([t, x]) => isOn(x) && t >= v.from - 1e-6)?.[0] ?? v.from, ...line([0], bpmOf(piece) * times) };
}

export const heard = (item) => item.versions.find((v) => v.id === item.pick) || item.versions[0];
export const placeOf = (item, v = heard(item)) => item.at + (v.shift || 0);

// ---- what's heard ------------------------------------------------------------
// An idea's kept part, in beats of the piece: [[beat, bytes]…]. Its own tempo is
// left behind: its beats are the piece's. How it leans between beats stays.
export function beatsOf(item, piece, v = heard(item)) {
  const l = linesOf(v, piece), at = placeOf(item, v), grid = { zero: l.zero, from: v.from, to: v.to, index: l.index, at: l.at, key: `line ${v.from} ${v.to} ${v.times || 1} ${l.zero} ${v.beats ? v.beats.mine.length : bpmOf(piece)}` };
  return slice({ ...played({ events: v.events, quant: v.quant, own: true }, grid), before: v.before, from: v.from, to: v.to }).events.map(([s, b]) => [at + l.index(v.from + s - l.zero), b]);
}
// The same in seconds: { start, seconds, events from its own start, key }. Two with the same key sound the same.
export function clipOf(item, piece, clock = clockOf(piece)) {
  const v = heard(item), list = beatsOf(item, piece, v).map(([q, b]) => [clock.at(q), b]), start = list.length ? list[0][0] : clock.at(placeOf(item, v)), events = list.map(([t, b]) => [round(t - start), b]);
  let a = 2166136261, z = 5381; for (const [t, b] of events) for (const x of [Math.round(t * 1e4), b[0], b[1], b[2] | 0]) { a = Math.imul(a ^ x, 16777619); z = (Math.imul(z, 33) + x) | 0; }
  return { id: item.id, part: item.part, start, seconds: events.at(-1)?.[0] || 0.05, events, sound: v.sound, key: `${events.length} ${a} ${z} ${JSON.stringify(v.sound.patch)}` };
}
// Its notes, to be drawn: { q, e, n, v }, in beats from where it's placed.
export function notesIn(item, piece, v = heard(item)) {
  const out = [], down = new Map(), at = item.at;
  for (const [q, b] of beatsOf(item, piece, v)) { if (isOn(b)) { const n = { q: q - at, e: q - at + 0.1, n: b[1], v: b[2] }; out.push(n); down.set(b[1], n); } else if (isOff(b) && down.has(b[1])) { down.get(b[1]).e = q - at; down.delete(b[1]); } }
  return out;
}
export const spanOf = (item, piece, v = heard(item)) => { const n = notesIn(item, piece, v); return n.length ? [item.at + Math.min(...n.map((x) => x.q)), item.at + Math.max(...n.map((x) => x.e))] : [placeOf(item, v), placeOf(item, v)]; };
// From the first thing there to the last, in beats; null if it's empty.
export function extent(piece) {
  if (!piece.placed.length) return null;
  const s = piece.placed.map((i) => spanOf(i, piece));
  return [Math.min(...s.map((x) => x[0])), Math.max(...s.map((x) => x[1]))];
}
export const audible = (piece, part) => !part.muted && (!piece.parts.some((p) => p.solo) || !!part.solo);
// 0.8 is as it was played; above that it's a little louder.
export const gainOf = (part) => ((part.volume ?? 0.8) / 0.8) ** 2;
// Bars count 1, 2, 3 and, before that, −1, −2: there's no bar 0.
export const barName = (n) => String(n >= 0 ? n + 1 : `−${-n}`);

// ---- making one --------------------------------------------------------------
export const newPiece = (name, bpm = 90, meter = 4) => ({ timeline: 1, id: newId("w"), name, created: Date.now(), saved: 0, steady: false, meter, bpm, conductor: null, parts: [], placed: [], aside: [], region: null });
// An idea, or a track of one, as a version. tempo is the idea's (tempo.js), or null.
export function versionOf(track, idea, tempo, name = idea.name) {
  return { id: newId("v"), name, events: track.events, before: track.before || [], sound: track.sound, from: idea.from, to: idea.to, length: idea.length, meter: idea.meter || 4, times: 1, ...(track.quant?.length ? { quant: track.quant } : {}),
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

const pitch = (v) => { const n = v.events.filter(([t, b]) => isOn(b) && t >= v.from - 1e-6 && t < v.to).map(([, b]) => b[1]); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : 60; };
const pitchOf = (piece, part) => { const l = piece.placed.filter((i) => i.part === part.id).map((i) => pitch(heard(i))); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null; };
const meets = (a, b) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 0.25;
// A part keeps its colour whatever comes and goes around it.
export const colorNumber = (piece, id) => { const i = piece.parts.findIndex((p) => p.id === id); return piece.parts[i]?.color ?? Math.max(0, i); };
function newPart(piece, v) {
  const names = piece.parts.map((p) => p.name), low = pitch(v) < 52, name = [low ? "Bass" : "Melody", low ? "Low line" : "Counter line", `Part ${piece.parts.length + 1}`, `Part ${piece.parts.length + 2}`].find((n) => !names.includes(n)) || "Part";
  const taken = piece.parts.map((p) => colorNumber(piece, p.id)), part = { id: newId("t"), name, volume: 0.8, color: [0, 1, 2, 3, 4, 5].find((c) => !taken.includes(c)) ?? 0 };
  piece.parts.push(part);
  return part;
}
// An idea read at half or twice the speed of the piece, when that's plainly what happened, is counted again.
export function matched(v, piece) {
  if (!v.beats || !piece.conductor) return 1;
  const far = (times) => Math.abs(Math.log((v.beats.bpm * times) / bpmOf(piece))), best = [1, 0.5, 2].reduce((a, b) => (far(b) < far(a) ? b : a));
  return far(best) < 0.2 ? best : 1;
}
// Puts an item in the piece. part: where the person said, or null to choose: a part in the
// same register with room; else as another version of what starts there; else a new part.
// Returns { item, version: it joined another's versions, part, conducts, times }.
export function place(piece, item, at, { part = null, count = true } = {}) {
  const v = heard(item), first = !piece.conductor && !!v.beats;
  item.at = at;
  if (first && !piece.placed.length) piece.meter = v.meter || 4;
  if (count && piece.conductor) for (const x of item.versions) x.times = matched(x, piece);
  // It sets the tempo that others without a beat go by.
  const span = spanOf(item, first ? { ...piece, bpm: v.beats.bpm } : piece), mine = pitch(v), clash = (p) => piece.placed.find((i) => i.part === p.id && meets(spanOf(i, piece), span));
  let into = part && piece.parts.find((p) => p.id === part), onto = into ? clash(into) : null;
  if (!into) {
    const near = piece.parts.map((p) => ({ p, far: Math.abs((pitchOf(piece, p) ?? mine) - mine) })).sort((a, b) => a.far - b.far), same = near.filter((x) => x.far <= 8), free = same.find((x) => !clash(x.p));
    if (free) into = free.p;
    else {
      const there = same.map((x) => ({ p: x.p, i: clash(x.p) })).find(({ i }) => Math.abs(spanOf(i, piece)[0] - span[0]) <= 1);
      if (there) { into = there.p; onto = there.i; } else if (piece.parts.length < PARTS) into = newPart(piece, v); else into = (near.find((x) => !clash(x.p)) || near[0]).p;
    }
  }
  if (onto) {
    for (const x of item.versions) { const by = at + (x.shift || 0) - onto.at; if (by) x.shift = by; else delete x.shift; onto.versions.push(x); }
    onto.pick = item.pick;
  } else { item.part = into.id; piece.placed.push(item); }
  const now = onto || item, conducts = first && conduct(piece, now.id);
  return { item: now, version: !!onto, part: into, conducts, times: v.times || 1 };
}

// ---- the conductor -------------------------------------------------------------
// False if its beat isn't clear enough to conduct.
export function conduct(piece, id) {
  const item = piece.placed.find((i) => i.id === id), v = item && heard(item);
  if (!v?.beats) return false;
  piece.conductor = { id, version: v.id };
  follow(piece);
  return true;
}
// The timing goes along with the idea that gives it; if that's gone, it stays as it was.
export function follow(piece) {
  const c = piece.conductor, item = c && piece.placed.find((i) => i.id === c.id), v = item?.versions.find((x) => x.id === c.version);
  if (v?.beats) { const times = v.times || 1; Object.assign(c, { at: placeOf(item, v), mine: counted(v.beats.mine, times), even: counted(v.beats.even, times), bpm: v.beats.bpm * times }); }
}
export const conducts = (piece, item) => piece.conductor?.id === item.id && item.versions.some((v) => v.id === piece.conductor.version);

// ---- changing it ---------------------------------------------------------------
// A part with nothing in it goes.
const tidy = (piece) => { piece.parts = piece.parts.filter((p) => piece.placed.some((i) => i.part === p.id)); follow(piece); };
export function move(piece, id, at) { const i = piece.placed.find((x) => x.id === id); if (i) i.at = at; follow(piece); }
export function recount(piece, id, by) { const v = heard(piece.placed.find((x) => x.id === id)), t = (v.times || 1) * by; if (t > 2 || t < 0.5) return false; v.times = t; follow(piece); return true; }
export function toPart(piece, id, part) {
  const i = piece.placed.find((x) => x.id === id); if (!i) return false;
  if (part === "new") { if (piece.parts.length >= PARTS && piece.placed.filter((x) => x.part === i.part).length > 1) return false; part = newPart(piece, heard(i)).id; }
  i.part = part; tidy(piece); return true;
}
// Out of the timeline, but still the piece's.
export function setAside(piece, id) { const k = piece.placed.findIndex((x) => x.id === id); if (k < 0) return null; const [i] = piece.placed.splice(k, 1); piece.aside.unshift(i); tidy(piece); return i; }
export function bringBack(piece, id, at, how) { const k = piece.aside.findIndex((x) => x.id === id); if (k < 0) return null; const [i] = piece.aside.splice(k, 1); return place(piece, i, at, how); }
export function letGo(piece, id) { const n = piece.aside.length; piece.aside = piece.aside.filter((x) => x.id !== id); return piece.aside.length < n; }
export function pick(piece, id, by) { const i = piece.placed.find((x) => x.id === id), n = i.versions.length, k = i.versions.indexOf(heard(i)); i.pick = i.versions[(k + by + n) % n].id; follow(piece); return heard(i); }
// The version that's heard becomes an idea of its own, together with the one it was an alternative to.
export function layer(piece, id) {
  const i = piece.placed.find((x) => x.id === id), v = heard(i);
  if (i.versions.length < 2) return null;
  const part = piece.parts.length < PARTS ? newPart(piece, v).id : i.part, k = i.versions.indexOf(v), own = { ...itemOf([v], placeOf(i, v), part) };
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
  piece.steady = !!(tempo && idea.steady);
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
    const part = { id: newId("t"), name: t.name, volume: 0.8, ...(t.muted ? { muted: true } : {}) }; item.part = part.id;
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
  const { flowstation, ...rest } = p, piece = { ...newPiece(p.name || "Piece", p.bpm > 0 ? p.bpm : 90, p.meter || 4), ...rest };
  piece.placed = piece.placed.filter(good); piece.aside = (Array.isArray(p.aside) ? p.aside : []).filter(good);
  for (const i of piece.placed) if (!piece.parts.some((x) => x.id === i.part)) piece.parts.push({ id: i.part ??= newId("t"), name: `Part ${piece.parts.length + 1}`, volume: 0.8 });
  if (!(piece.conductor?.mine?.length && piece.conductor.even?.length && piece.conductor.bpm > 0)) piece.conductor = null;
  return piece;
}
// Everything to export, from the bar the first thing's in: { start, seconds, beats, parts: [{ part, events, clips }] }.
export function wholeOf(piece) {
  const x = extent(piece); if (!x) return null;
  const clock = clockOf(piece), m = piece.meter, from = Math.floor(x[0] / m + 1e-6) * m, start = clock.at(from), clips = piece.placed.map((i) => clipOf(i, piece, clock)), beats = [];
  for (let q = from; q <= Math.ceil(x[1]) + 1; q++) beats.push(round(clock.at(q) - start));
  const parts = piece.parts.map((part) => { const own = clips.filter((c) => c.part === part.id); return { part, clips: own, sound: own[0]?.sound, events: own.flatMap((c) => c.events.map(([t, b]) => [c.start - start + t, b])).sort((a, b) => a[0] - b[0]) }; }).filter((p) => p.clips.length);
  return { start, seconds: Math.max(...clips.map((c) => c.start - start + c.seconds)), beats, parts };
}
