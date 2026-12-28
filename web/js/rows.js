// The rows of the roll, one for each note that could be played. They're evenly
// spaced, so a melody's shape is true, except in an empty gap between parts:
// there they shrink to thin lines. No page code here (tests/rows.test.mjs).
const THIN = 0.16, LEAST = 24;   // LEAST: rows there are room for, however few are used
export const GAPS = { 7: "over a fifth", 12: "over an octave", 0: "never" };
const NAMES = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
export const noteName = (n) => `${NAMES[n % 12]}${Math.floor(n / 12) - 1}`;

// How tall each row is, 0 (out of view) to 1. ranges: each part's [lowest, highest] note. A gap
// inside one part is that part's shape, so it's never squeezed. gap: squeeze a distance over this
// many semitones, or 0 for never. One full row is left on either side.
export function rowsOf(ranges, gap = 7) {
  const out = new Float32Array(128), l = ranges.filter(([a, b]) => a <= b).sort((a, b) => a[0] - b[0]);
  const lo = l.length ? l[0][0] : 52, hi = l.length ? Math.max(...l.map((r) => r[1])) : 76;
  for (let n = lo; n <= hi; n++) out[n] = 1;
  let top = lo;
  for (const [a, b] of l) { if (gap && a - top > gap) for (let n = top + 2; n <= a - 2; n++) out[n] = THIN; top = Math.max(top, b); }
  // A row to spare at both ends, and more if there'd be only a few.
  const used = out.reduce((s, x) => s + x, 0), more = Math.max(1, Math.ceil((LEAST - used) / 2));
  for (let k = 1; k <= more; k++) { if (lo - k >= 0) out[lo - k] = 1; if (hi + k < 128) out[hi + k] = 1; }
  return out;
}
// The stretches where parts share a note at the same time: [{ n, from, to, parts }…].
// notes: [{ n, from, to, part }…], part being anything that tells them apart.
export function shared(notes) {
  const by = new Map(), out = [];
  for (const x of notes) { if (!by.has(x.n)) by.set(x.n, []); by.get(x.n).push(x); }
  for (const [n, l] of by) {
    if (l.length < 2 || l.every((x) => x.part === l[0].part)) continue;
    const ends = l.flatMap((x) => [[x.from, 1, x.part], [x.to, -1, x.part]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), on = new Map(); let was = 0;
    for (const [at, d, part] of ends) {
      const parts = [...on.keys()].sort((a, b) => a - b), last = out.at(-1);
      if (parts.length > 1 && at > was + 1e-6) { if (last && last.n === n && Math.abs(last.to - was) < 1e-6 && last.parts.join() === parts.join()) last.to = at; else out.push({ n, from: was, to: at, parts }); }
      const c = (on.get(part) || 0) + d; if (c > 0) on.set(part, c); else on.delete(part); was = at;
    }
  }
  return out;
}
