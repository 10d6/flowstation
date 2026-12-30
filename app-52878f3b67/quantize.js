// Quantizing: notes drawn towards the beat, by track or by area. It's a
// setting kept beside the notes, never a change to them, so it can be turned
// down or off at any time. No page code here.
//
//   quant   on a track: [{ grid, amount, swing, near, ends, from?, to? }…], areas in the
//           track's own seconds. Where they overlap, the last one counts.
const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0, isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2]);
const round = (t) => Math.round(t * 1e4) / 1e4;
export const GRIDS = { 4: ["1/4", 1], 8: ["1/8", 1 / 2], "8t": ["1/8 T", 1 / 3], 16: ["1/16", 1 / 4], "16t": ["1/16 T", 1 / 6], 32: ["1/32", 1 / 8] };
export const DEFAULT = { grid: "16", amount: 100, swing: 0, near: 0, ends: false };
export const canSwing = (grid) => !String(grid).endsWith("t");

// The beats of an idea, as places on its clock: index(seconds after the first beat) and back.
export function gridOf(idea, tempo) {
  if (!tempo) return null;
  const B = tempo.beats.map((t) => t - tempo.beats[0]), n = B.length - 1, home = 60 / tempo.bpm;
  const index = (s) => { if (s >= B[n]) return n + (s - B[n]) / home; if (s < 0) return s / B[1]; let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (B[m] <= s) lo = m; else hi = m - 1; } return lo + (s - B[lo]) / (B[lo + 1] - B[lo]); };
  const at = (q) => { if (q >= n) return B[n] + (q - n) * home; if (q < 0) return q * B[1]; const k = Math.floor(q); return B[k] + (q - k) * (B[k + 1] - B[k]); };
  return { zero: idea.from + tempo.beats[0], from: idea.from, to: idea.to, index, at, key: `${idea.from} ${idea.to} ${idea.times || 1} ${n} ${tempo.beats[0]}` };
}
// The nearest line of the grid, in beats. Swing holds back every second one, up to a triplet's feel.
export function snap(q, { grid, swing }) {
  const u = GRIDS[grid][1], late = canSwing(grid) ? ((swing || 0) / 100) * (u / 3) : 0, line = (n) => n * u + (n & 1 ? late : 0), n = Math.round(q / u);
  return [n - 1, n, n + 1].map(line).reduce((a, b) => (Math.abs(b - q) < Math.abs(a - q) ? b : a));
}
const holds = (r, t) => t >= (r.from ?? -Infinity) - 1e-6 && t < (r.to ?? Infinity) - 1e-6;
const quantAt = (quant, t) => quant?.findLast((r) => holds(r, t)) || null;

// For a looped piece from before (fromLooped). Its idea often ended on the next bar's first beat. Going round, that
// beat was the first note again, so the last one wasn't heard, even if it was struck a little early.
// Returns when the notes that do so begin (Infinity if none do).
export function landing(track, loop) {
  const beats = loop.beats?.length - 1, end = loop.zero + loop.cycle;
  if (!track.own || !(beats > 0)) return Infinity;
  const early = Math.min(0.1, (loop.cycle / beats) * 0.15), on = track.events.filter(([t, b]) => isOn(b) && t >= loop.from - 1e-6 && t < loop.to - 1e-6), last = on.filter(([t]) => t >= end - early);
  return last.length && last.length < on.length && Math.abs(on[0][0] - loop.zero) <= 0.13 ? last[0][0] : Infinity;
}
// The track as it's heard: the same one if it isn't quantized.
const cache = new WeakMap();
export function played(track, grid) {
  if (!track.quant?.length || !grid) return track;
  const key = JSON.stringify([track.quant, grid.key]), had = cache.get(track.events);
  if (had?.key === key) return { ...track, events: had.events };
  const notes = [], rest = [], down = new Map();
  for (const [t, b] of track.events) {
    if (isOn(b)) { const n = { t, e: null, b, off: null }; notes.push(n); down.set(b[1], n); }
    else if (isOff(b)) { const n = down.get(b[1]); if (n) { n.e = t; n.off = b; down.delete(b[1]); } } else rest.push([t, b]);
  }
  const lo = grid.from, last = grid.to - 0.03, to = (t, r) => grid.zero + grid.at(snap(grid.index(t - grid.zero), r));
  // A note is in an area if it was struck there, or was meant for a beat there: one just ahead of
  // the area's first beat belongs to it.
  const chosen = (t) => quantAt(track.quant, t) || track.quant.findLast((r) => { const x = to(t, r); return Math.abs(x - t) < 0.13 && holds(r, x); }) || null;
  const moves = [];
  for (const n of notes) {
    n.e ??= track.events.at(-1)[0]; n.off ??= [0x80 | (n.b[0] & 15), n.b[1], 64];
    const r = chosen(n.t); n.was = n.t; let d = 0;
    if (r && n.t >= lo - 1e-6) {
      const want = to(n.t, r) - n.t; d = Math.abs(want) * 1000 <= (r.near || 0) ? 0 : (want * r.amount) / 100;
      let t = Math.max(lo, n.t + d), e = n.e + (t - n.t);
      if (r.ends) { const x = to(n.e, r); e = n.e + ((x - n.e) * r.amount) / 100; if (e < t + 0.03) e = t + Math.max(0.03, n.e - n.t); }
      if (t > last && n.t <= last) t = last;
      d = t - n.t; n.t = t; n.e = Math.max(e, t + 0.01);
    }
    if (d) moves.push([n.was, d]);
  }
  notes.sort((a, b) => a.b[1] - b.b[1] || a.t - b.t);
  const once = notes.filter((n, i) => { const p = notes[i - 1]; if (!p || p.b[1] !== n.b[1]) return true; if (n.t - p.t < 0.005) { n.e = Math.max(n.e, p.e); p.gone = true; } else if (p.e > n.t - 0.003) p.e = Math.max(p.t + 0.002, n.t - 0.004); return true; }).filter((n) => !n.gone);
  // A pedal goes along with the note it was pressed for.
  let before = -Infinity;
  const pedals = rest.map(([t, b]) => { if ((b[0] & 0xf0) !== 0xb0 || b[1] < 64 || b[1] > 67 || !moves.length) return [t, b]; const near = moves.reduce((a, m) => (Math.abs(m[0] - t) < Math.abs(a[0] - t) ? m : a)), at = Math.max(before, lo, Math.abs(near[0] - t) < 0.15 ? t + near[1] : t); before = at; return [round(at), b]; });
  const order = (b) => (isOff(b) ? 0 : isOn(b) ? 2 : 1), events = [...once.flatMap((n) => [[round(n.t), n.b], [round(n.e), n.off]]), ...pedals].sort((a, b) => a[0] - b[0] || order(a[1]) - order(b[1]));
  cache.set(track.events, { key, events });
  return { ...track, events };
}
