// Keys, chords, and how well a chord fits what's played. No page code here (tests/chords.test.mjs).
//
//   key     { home: 0 to 11, scale }, chosen by the person; { none: true } if they said it isn't decided; or null:
//           then it's guessed from the notes (guesses). It never changes a note
//   chords  on a piece: [{ id, at, length, root, notes }], in beats, in order, never overlapping. root: 0 to 11,
//           notes: how far each is above it, in semitones, so [0, 4, 7] is major. What isn't covered is open
//   chordTrack  { id: "chords", volume, muted?, solo?, sound?, every? }
import { rankKeys } from "./phrases.js";

export const SCALES = {
  major: ["major", [0, 2, 4, 5, 7, 9, 11]], minor: ["minor", [0, 2, 3, 5, 7, 8, 10]], dorian: ["dorian", [0, 2, 3, 5, 7, 9, 10]], mixolydian: ["mixolydian", [0, 2, 4, 5, 7, 9, 10]],
  lydian: ["lydian", [0, 2, 4, 6, 7, 9, 11]], phrygian: ["phrygian", [0, 1, 3, 5, 7, 8, 10]], locrian: ["locrian", [0, 1, 3, 5, 6, 8, 10]],
  harmonic: ["harmonic minor", [0, 2, 3, 5, 7, 8, 11]], melodic: ["melodic minor", [0, 2, 3, 5, 7, 9, 11]],
  pentatonic: ["major pentatonic", [0, 2, 4, 7, 9]], "minor pentatonic": ["minor pentatonic", [0, 3, 5, 7, 10]], blues: ["blues", [0, 3, 5, 6, 7, 10]],
};
// Chords are stacked in thirds, which takes seven notes: these borrow them from the scale they're part of.
const PARENT = { pentatonic: "major", "minor pentatonic": "minor", blues: "minor" };
export const scaleOf = (key) => SCALES[key.scale][1];
const seven = (key) => SCALES[PARENT[key.scale] || key.scale][1], minorish = (key) => seven(key)[2] === 3;
const mod = (n, m = 12) => ((n % m) + m) % m;
export const inScale = (key, n) => scaleOf(key).includes(mod(n - key.home));

// ---- names -----------------------------------------------------------------
const LETTERS = "CDEFGAB", NATURAL = [0, 2, 4, 5, 7, 9, 11], FLATS = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"], PLAIN = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const HOMES = [["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"], ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "G♯", "A", "B♭", "B"]];
export const homeName = (home, scale = "major") => HOMES[Number(minorish({ home, scale }))][home];
export const keyName = (key) => (key && !key.none ? `${homeName(key.home, key.scale)} ${SCALES[key.scale][0]}` : "Not decided");
// A note as it's written in a key: every step of the scale has a letter of its own.
export function spell(pc, key) {
  if (!key || key.none) return PLAIN[mod(pc)];
  const i = seven(key).indexOf(mod(pc - key.home)); if (i < 0) return FLATS[mod(pc)];
  const l = (LETTERS.indexOf(homeName(key.home, key.scale)[0]) + i) % 7, off = mod(pc - NATURAL[l] + 6) - 6;
  return Math.abs(off) > 1 ? PLAIN[mod(pc)] : LETTERS[l] + ["♭", "", "♯"][off + 1];
}
// What comes after the root's name: m7, sus4…
function kind(notes) {
  const has = (n) => notes.includes(n), m = has(3), dim = has(6) && !has(7), aug = has(8) && !has(7), nine = has(14) ? "9" : has(13) ? "♭9" : has(15) ? "♯9" : "";
  if (!has(3) && !has(4)) return has(5) ? "sus4" : has(2) ? "sus2" : "5";
  if (m && dim && has(9)) return "dim7";
  if (!has(10) && !has(11)) return m ? (dim ? "dim" : "m") : aug ? "aug" : "";
  const big = has(11), n = nine === "9" && !dim && !aug ? "9" : "7";
  return `${m ? "m" : ""}${big ? "maj" : ""}${n}${dim ? "♭5" : aug ? "♯5" : ""}${n === "7" ? nine : ""}`;
}
export const chordName = (c, key) => spell(c.root, key) + kind(c.notes);
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];
// Its place in the key, against the scale itself: III in a minor key, ♭III in a major one. "" without a key.
export function numeral(c, key) {
  if (!key || key.none) return "";
  const s = seven(key), d = mod(c.root - key.home), i = s.indexOf(d), up = s.indexOf(mod(d + 1)), base = i >= 0 ? ROMAN[i] : up >= 0 ? `♭${ROMAN[up]}` : `♯${ROMAN[s.indexOf(mod(d - 1))]}`, k = kind(c.notes), dim = c.notes.includes(3) && c.notes.includes(6) && !c.notes.includes(7);
  const rest = dim ? (k === "dim" ? "°" : k === "dim7" ? "°7" : `ø${k.replace(/^m/, "").replace("♭5", "")}`) : k.replace(/^m(?!aj7$|aj9$)/, "");
  return (c.notes.includes(3) ? base.toLowerCase() : base) + rest;
}

// ---- the map ----------------------------------------------------------------
// Across: roots. Down: how full. It stays put, so it can be learned.
export const ROWS = ["Five notes", "Four notes", "Three notes", "Suspended", "Two notes"], RANGES = { key: "Chords in the key", borrowed: "In the key, plus borrowed", major: "Any root, major", minor: "Any root, minor" };
const column = (root, stack, four = true) => { root = mod(root); const c = (notes) => ({ root, notes }), fifth = stack[2] === 7; return { root, rows: [c(stack), c(stack.slice(0, 4)), c(stack.slice(0, 3)), fifth ? c([0, four ? 5 : 2, 7]) : null, fifth ? c([0, 7]) : null] }; };
const MAJ = [0, 4, 7, 11, 14], DOM = [0, 4, 7, 10, 14], MIN = [0, 3, 7, 10, 14];
export function chordMap(key, range = "key") {
  if (!key || key.none || range === "major" || range === "minor") return Array.from({ length: 12 }, (_, k) => column((key?.home || 0) + k, range === "minor" ? MIN : MAJ));
  const s = seven(key), at = (i) => s[i % 7] + 12 * Math.floor(i / 7), own = s.map((d, i) => column(key.home + d, [0, 2, 4, 6, 8].map((k) => at(i + k) - d), [0, 1, 2, 3, 4, 5, 6].some((k) => mod(at(i + k) - d) === 5)));
  if (range !== "borrowed") return own;
  const more = minorish(key) ? [[1, MAJ], [5, DOM], [7, DOM], [0, MAJ]] : [[3, MAJ], [5, MIN], [8, MAJ], [10, DOM]];
  return [...own, ...more.filter(([d, n]) => !own.some((c) => c.root === mod(key.home + d) && c.rows[2].notes.join() === n.slice(0, 3).join())).map(([d, n]) => ({ ...column(key.home + d, n), borrowed: true }))];
}

// ---- fitting ------------------------------------------------------------------
// notes: [{ q, e, n }], in beats. Long notes count for more, and quick ones between the beats for less.
const weigh = (x) => { const long = x.e - x.q, off = Math.abs(x.q - Math.round(x.q)); return Math.min(8, long) * (long < 0.4 && off > 0.15 ? 0.5 : off < 0.1 ? 1.15 : 1); };
export const holds = (c, n) => c.notes.some((k) => mod(c.root + k - n) === 0);
export function fit(c, notes) { let all = 0, held = 0; for (const x of notes) { const w = weigh(x); all += w; if (holds(c, x.n)) held += w; } return all ? held / all : 0; }
// The best few, plainer ones first where they fit as well: [{ chord, why }…], one for each root. Without notes, the
// chords most tunes in the key are made of.
export function shortlist(columns, notes, key, most = 4) {
  if (!notes.length) return key && !key.none ? [0, 3, 4, 5].map((i) => columns[i]?.rows[2]).filter(Boolean).slice(0, most).map((chord) => ({ chord, why: "In the key" })) : [];
  const low = notes.reduce((a, b) => (b.n < a.n ? b : a)), bass = low.n < 55 ? mod(low.n) : null, less = [0.14, 0.06, 0, 0.14, 0.14], all = [];
  for (const c of columns) c.rows.forEach((chord, i) => { if (chord) all.push({ chord, score: fit(chord, notes) + (bass === c.root ? 0.2 : 0) - less[i] }); });
  all.sort((a, b) => b.score - a.score); const out = [];
  for (const { chord } of all) { if (out.length >= most) break; if (out.some((x) => x.chord.root === chord.root) || !notes.some((x) => holds(chord, x.n))) continue; out.push({ chord, why: `Holds ${notes.filter((x) => holds(chord, x.n)).length} of ${notes.length} notes${bass === chord.root ? ", bass is the root" : ""}` }); }
  return out;
}
// How it's played: the root low down, and the rest close together round middle C, so one leads to the next smoothly.
export function voicing(c) {
  const b = 36 + c.root, bass = b < 40 ? b + 12 : b, up = (k) => 55 + mod(c.root + k - 55), upper = c.notes.filter((k) => k || c.notes.length < 4).map(up);
  return [...new Set([bass, ...upper])].sort((x, y) => x - y);
}
// The keys the notes could be in, likeliest first: [{ home, scale }…].
export function guesses(notes, chords = []) {
  const w = new Array(12).fill(0); for (const x of notes) w[mod(x.n)] += Math.min(4, x.e - x.q) + 0.1; for (const c of chords) for (const k of c.notes) w[mod(c.root + k)] += Math.min(4, c.length) * 0.5;
  return rankKeys(w).filter((k) => k.score >= 0.5).slice(0, 4).map((k) => ({ home: k.tonic, scale: k.minor ? "minor" : "major" }));
}

// ---- on the piece ---------------------------------------------------------------
export const SHORT = 0.5, half = (q) => Math.round(q * 2) / 2;
let made = 0; const newId = () => `c${Date.now().toString(36)}${(made++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
export const chordAt = (piece, q) => piece.chords.find((c) => q >= c.at && q < c.at + c.length) || null;
export const chordsEnd = (piece) => piece.chords.reduce((m, c) => Math.max(m, c.at + c.length), 0);
// Only one sounds at once: what this one is put over is trimmed, or covered.
function settle(piece, c) {
  const to = c.at + c.length; piece.chords = [...piece.chords.filter((x) => x.id !== c.id).flatMap((x) => { const e = x.at + x.length; if (e <= c.at || x.at >= to) return [x]; if (x.at < c.at) return c.at - x.at >= SHORT ? [{ ...x, length: c.at - x.at }] : []; return e - to >= SHORT ? [{ ...x, at: to, length: e - to }] : []; }), c].sort((a, b) => a.at - b.at); return c;
}
export const putChord = (piece, { root, notes }, at, length) => settle(piece, { id: newId(), at: Math.max(0, half(at)), length: Math.max(SHORT, half(length)), root, notes });
export function moveChord(piece, id, at) { const c = piece.chords.find((x) => x.id === id); return c ? settle(piece, { ...c, at: Math.max(0, half(at)) }) : null; }
export function sizeChord(piece, id, end, q) { const c = piece.chords.find((x) => x.id === id); if (!c) return null; const to = c.at + c.length; q = half(q); if (end === "to") return settle(piece, { ...c, length: Math.max(SHORT, q - c.at) }); const at = Math.max(0, Math.min(to - SHORT, q)); return settle(piece, { ...c, at, length: to - at }); }
export const swapChord = (piece, id, { root, notes }) => { piece.chords = piece.chords.map((c) => (c.id === id ? { ...c, root, notes } : c)); };
export const dropChord = (piece, id) => { piece.chords = piece.chords.filter((c) => c.id !== id); };
// How often a chord sounds while it lasts: chordTrack.every. Without one it's struck once, and held.
export const EVERY = { "": "Held", bar: "Every bar", half: "Every half bar", beat: "Every quarter note" };
export const stepOf = (every, meter) => ({ bar: meter, half: meter / 2, beat: 1 })[every] || 0;
// To be played: [[beat, bytes]…]. It's struck where it starts, then wherever the piece's bars, halves or beats fall. Let go a
// moment before the next, so the same note is struck again.
export function strikesOf(c, step = 0, velocity = 62) {
  const end = c.at + c.length, at = [c.at], notes = voicing(c); if (step) for (let k = Math.floor(c.at / step + 0.001) + 1; k * step < end - 0.001; k++) at.push(k * step);
  return at.flatMap((q, i) => notes.flatMap((n) => [[q, [0x90, n, velocity]], [(at[i + 1] ?? end) - 0.04, [0x80, n, 64]]])).sort((a, b) => a[0] - b[0]);
}
// A chord's notes sound together for as long as it lasts, on any instrument: a sound's arpeggiator or sequencer is left off,
// and one that plays a note at a time has a player for each.
// (In a multi that goes for each voice, but one that's only for the highest or the lowest key held stays alone.)
const voices = (patch) => (patch?.format === "sk.multi" ? patch.parts.map((p) => p.patch) : [patch]);
export const arps = (sound) => voices(sound?.patch).some((v) => !!v?.params?.["arp.on"]);
const ALONE = new Set(["concert-flute", "french-horn"]), POLY = 2;   // synths that play one note at a time unless they're told (voiceMode)
export function struckTogether(sound) {
  const p = sound?.patch, alone = ALONE.has(p?.synth), one = (v, free) => { const arp = !!v.params?.["arp.on"], poly = alone && free && v.params?.voiceMode !== POLY; return arp || poly ? { ...v, params: { ...v.params, ...(arp ? { "arp.on": 0 } : {}), ...(poly ? { voiceMode: POLY } : {}) } } : v; };
  if (!p) return sound;
  if (p.format !== "sk.multi") { const v = one(p, true); return v === p ? sound : { ...sound, patch: v }; }
  const parts = p.parts.map((x, k) => { const v = one(x.patch, p.zones.some((z) => z.part === k && !/^(high|low)est$/.test(z.notes || ""))); return v === x.patch ? x : { ...x, patch: v }; }); return parts.every((x, k) => x === p.parts[k]) ? sound : { ...sound, patch: { ...p, parts } };
}
export const goodChord = (c) => c && Number.isFinite(c.at) && c.length > 0 && c.root >= 0 && c.root < 12 && Array.isArray(c.notes) && c.notes.length > 1;
