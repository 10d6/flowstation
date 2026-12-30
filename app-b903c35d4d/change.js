// What's been asked of an idea: moved up or down, by octaves, and to the chords. It's a setting beside the notes, `change`
// on a version, applied as they're played, shown or written out. No page code here (tests/change.test.mjs).
//
//   steps   how far it's transposed: by steps of the key, or by semitones if exact, or if there's no key
//   key     the key that was in, when it was asked for: setting the piece's later doesn't change a note
//   exact   true for semitones, every interval as it was
//   octave  octaves up or down
//   snap    "long" or "all": notes that aren't in the chord above them go to the nearest that is. It stays on, so
//           when a chord changes, they do. Long is a beat or more
import { chordAt, holds, scaleOf } from "./chords.js";

const mod = (n, m = 12) => ((n % m) + m) % m, isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0, isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2]);
export const SNAPS = { "": "Off", long: "Long notes", all: "All notes" }, MOST = { steps: 14, exact: 24, octave: 3 };
export const inKey = (c) => !!c.key && !c.exact;
// Without anything it does left out, or null.
export function tidy(c) { const { steps, octave, snap, exact, key } = c; return steps || octave || snap ? { ...(steps ? { steps, ...(exact ? { exact: true } : {}), ...(key ? { key } : {}) } : exact ? { exact: true } : {}), ...(octave ? { octave } : {}), ...(snap ? { snap } : {}) } : null; }

// Up or down by steps of a scale. One that isn't in it stays as far above the step below it.
export function stepped(n, steps, key) {
  const s = scaleOf(key), d = mod(n - key.home), i = s.findLastIndex((x) => x <= d), to = i + steps;
  return n - d + s[mod(to, s.length)] + 12 * Math.floor(to / s.length) + (d - s[i]);
}
// The same distance counted the other way, as near as it goes: a third in the key is three or four semitones.
export const semitones = (steps, key) => { const s = scaleOf(key); return s[mod(steps, s.length)] + 12 * Math.floor(steps / s.length); };
export function stepsFor(semis, key) { let best = 0; for (let k = -MOST.steps; k <= MOST.steps; k++) { const d = Math.abs(semitones(k, key) - semis), b = Math.abs(semitones(best, key) - semis); if (d < b || (d === b && Math.abs(k) < Math.abs(best))) best = k; } return best; }
// The nearest note that's in a chord. Between two as near, the lower.
export function nearest(n, chord) { for (let k = 0; k < 12; k++) { if (holds(chord, n - k)) return n - k; if (holds(chord, n + k)) return n + k; } return n; }
// The piano has no more than this. What goes past it stays an octave inside.
const fold = (n) => { while (n > 108) n -= 12; while (n < 21) n += 12; return n; };

// events: [[beat, bytes]…] in the piece's beats. Returns them changed; a note that a chord moved has where it was as well:
// [beat, bytes, was]. snap: false leaves that out, for asking which chord would suit it.
export function changed(events, change, chords, { snap = true } = {}) {
  const c = change; if (!c) return events; const snaps = snap && c.snap && chords?.length ? c.snap : null, moves = (n) => fold((c.steps ? (inKey(c) ? stepped(n, c.steps, c.key) : n + c.steps) : n) + 12 * (c.octave || 0)); if (!snaps && !c.steps && !c.octave) return events;
  const ends = new Map(), down = new Map();
  if (snaps === "long") events.forEach(([q, b], i) => { if (isOn(b)) down.set(b[1], i); else if (isOff(b) && down.has(b[1])) { ends.set(down.get(b[1]), q); down.delete(b[1]); } });
  // Each key that's down, as what it became. Two that became one note are one, until both are let go.
  const to = new Map(), held = new Map(), out = [];
  events.forEach(([q, b], i) => {
    if (isOn(b)) {
      const plain = moves(b[1]); let n = plain;
      // A first note a little early is under the chord it was meant for.
      if (snaps && (snaps === "all" || (ends.get(i) ?? Infinity) - q >= 0.9)) { const chord = chordAt({ chords }, q + 0.12) || chordAt({ chords }, q); if (chord) n = fold(nearest(plain, chord)); }
      const l = to.get(b[1]) || []; l.push(n); to.set(b[1], l); const h = held.get(n);
      if (h?.count) { h.count++; if (q - h.q < 0.05) return; out.push([q, [0x80 | (b[0] & 15), n, 64]]); h.q = q; } else held.set(n, { count: 1, q });
      out.push(n === plain ? [q, [b[0], n, b[2]]] : [q, [b[0], n, b[2]], plain]);
    } else if (isOff(b)) {
      const n = to.get(b[1])?.shift(); if (n === undefined) return; const h = held.get(n); if (--h.count > 0) return; out.push([q, [b[0], n, b[2]]]);
    } else out.push([q, b]);
  });
  return out;
}
