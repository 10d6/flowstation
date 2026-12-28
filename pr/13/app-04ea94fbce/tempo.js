// The beat in free playing: where it falls, which changes of tempo were meant,
// and the same playing held to a steady tempo with those changes kept. No page
// code here (tests/tempo.test.mjs). Works on the notes of an idea, afterwards.
//
//   beatsOf    finds the likeliest reading: every onset gets a place in a beat
//              (halves, thirds, quarters), at a tempo that may bend
//   curve      when each beat fell, as a smooth line through those onsets
//   meant      splits that line into steady stretches, speeding up or slowing
//              down, and holds; whatever is left over is drift
//   steady     moves the notes from the beats as they fell to the beats as meant
const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0, isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2]);
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0; };

// Notes struck together are one onset. Loud, low, full and long ones are more likely to be on the beat.
export function onsetsOf(events) {
  const notes = [], down = new Map();
  for (const [t, b] of events) {
    if (isOn(b)) { const n = { t, n: b[1], v: b[2] / 127, e: t + 0.2 }; notes.push(n); down.set(b[1], n); }
    else if (isOff(b) && down.has(b[1])) { down.get(b[1]).e = t; down.delete(b[1]); }
  }
  const out = [];
  for (const n of notes) {
    const o = out.at(-1);
    if (o && n.t - o.last < 0.04 && n.t - o.first < 0.1) { o.notes.push(n); o.last = n.t; } else out.push({ first: n.t, last: n.t, notes: [n] });
  }
  for (const [i, o] of out.entries()) {
    const w = o.notes.reduce((a, n) => a + n.v, 0);
    o.t = o.notes.reduce((a, n) => a + n.t * n.v, 0) / w;
    o.loud = Math.max(...o.notes.map((n) => n.v)); o.low = Math.min(...o.notes.map((n) => n.n)); o.size = o.notes.length;
    o.gap = (out[i + 1]?.first ?? o.first + 1) - o.first;
  }
  const loud = median(out.map((o) => o.loud)), low = median(out.map((o) => o.low)), gap = median(out.map((o) => o.gap));
  for (const o of out) o.weight = Math.max(0.35, Math.min(2.2, 0.8 + TUNE.loud * (o.loud - loud) + 0.02 * (low - o.low) + 0.16 * (o.size - 1) + 0.35 * Math.log2(Math.max(0.3, Math.min(3, o.gap / gap)))));
  return out;
}

// Settled against made-up playing with known beats and 230 recorded performances with marked ones.
// How unlikely each place in a beat is (half, quarters, thirds, or thirds among quarters), the leaning
// towards everyday tempos, and what it costs to bend, to jump to a new tempo, to miss, and to pass a silent beat.
export const TUNE = { half: 0.72, q: 1.08, tr: 0.71, odd: 4.6, prior: 0.156, wide: 0.6, mid: 80, change: 0.13, jump: 3.3, cap: 4.33, skip: 0.73, loud: 4, bend: 0.12, tern: 0.1 };
// Twelfths of a beat, and how unlikely each is, in playing that goes in halves and quarters or in thirds.
const SPOTS = [0, 3, 4, 6, 8, 9];
const FEELS = () => [{ 0: 0, 6: TUNE.half, 3: TUNE.q + 0.1, 9: TUNE.q - 0.1, 4: TUNE.odd, 8: TUNE.odd }, { 0: 0, 4: TUNE.tr + 0.1, 8: TUNE.tr - 0.1, 6: TUNE.odd * 0.7, 3: TUNE.odd, 9: TUNE.odd }];
const STEP = 0.02, SLOW = Math.log(60 / 44), K = Math.ceil(Math.log(208 / 44) / STEP) + 1, WIDE = 9;
const PERIOD = Array.from({ length: K }, (_, k) => Math.exp(SLOW - k * STEP));   // seconds a beat
const likely = () => PERIOD.map((p) => TUNE.prior * (Math.log(60 / p / TUNE.mid) / TUNE.wide) ** 2);

export function beatsOf(onsets) {
  const [two, three] = FEELS().map((odd) => reading(onsets, odd));
  return three.each + TUNE.tern < two.each ? three : two;
}
function reading(onsets, odd) {
  const n = onsets.length, S = SPOTS.length, N = S * K, from = new Int32Array(n * N), moved = new Int16Array(n * N);
  const LIKELY = likely(), spot = (o, s) => odd[SPOTS[s]] * o.weight;
  let cost = new Float64Array(N);
  for (let s = 0; s < S; s++) for (let k = 0; k < K; k++) cost[s * K + k] = spot(onsets[0], s) * 0.6 + LIKELY[k];
  for (let i = 1; i < n; i++) {
    const d = onsets[i].t - onsets[i - 1].t, next = new Float64Array(N).fill(Infinity), sigma = 0.017 + 0.03 * Math.min(d, 1.5), base = i * N;
    // The best way to arrive at each tempo first, as that doesn't depend on where the note then falls.
    const near = new Float64Array(N), was = new Int16Array(N);
    const reach = Math.min(WIDE, 3 + Math.round(d * 8)), each = TUNE.change / Math.max(0.5, Math.sqrt(d / 0.5));
    // A fresh tempo out of nowhere (a tempo, after slowing down) has one price, however far it is.
    for (let s = 0; s < S; s++) { let low = 0; for (let j = 1; j < K; j++) if (cost[s * K + j] < cost[s * K + low]) low = j; for (let k = 0; k < K; k++) {
      let best = cost[s * K + low] + TUNE.jump, at = low;
      for (let j = Math.max(0, k - reach); j <= Math.min(K - 1, k + reach); j++) { const c = cost[s * K + j] + Math.abs(j - k) * each; if (c < best) { best = c; at = j; } }
      near[s * K + k] = best; was[s * K + k] = at;
    } }
    for (let k = 0; k < K; k++) {
      const p = PERIOD[k] / 12, x = d / p;
      for (let s = 0; s < S; s++) for (let q = 0; q < S; q++) {
        const by = (((SPOTS[q] - SPOTS[s]) % 12) + 12) % 12, turns = Math.max(by === 0 ? 1 : 0, Math.round((x - by) / 12)), go = by + 12 * turns;
        const e = ((go - x) * p) / sigma, beats = Math.floor((SPOTS[s] + go - 1) / 12);   // beats passed over with nothing on them
        const c = near[s * K + k] + Math.min(0.5 * e * e, TUNE.cap) + spot(onsets[i], q) + LIKELY[k] + TUNE.skip * Math.min(beats, 6);
        const z = q * K + k;
        if (c < next[z]) { next[z] = c; from[base + z] = s * K + was[s * K + k]; moved[base + z] = Math.min(go, 32000); }
      }
    }
    cost = next;
  }
  let z = 0;
  for (let i = 1; i < N; i++) if (cost[i] < cost[z]) z = i;
  const total = cost[z], at = new Array(n);
  let back = 0;
  for (let i = n - 1; i >= 0; i--) { at[i] = back; if (i) { back -= moved[i * N + z]; z = from[i * N + z]; } }
  const first = SPOTS[Math.floor(z / K)];
  return { at: at.map((a) => (a - at[0] + first) / 12), each: total / n };
}

// The time of every whole beat: close to the onsets, and no more bent than it needs to be.
export function curve(onsets, at) {
  const N = Math.max(2, Math.ceil(at.at(-1)) + 1), A = Array.from({ length: N }, () => [0, 0, 0]), y = new Float64Array(N);   // A[i][k]: row i, column i + k
  const p = median(onsets.slice(1).map((o, i) => (o.t - onsets[i].t) / Math.max(1 / 12, at[i + 1] - at[i])));
  for (const [i, o] of onsets.entries()) {
    const n = Math.min(N - 2, Math.floor(at[i])), f = at[i] - n, w = (f < 0.01 || f > 0.99 ? 1 : 0.35) * Math.sqrt(o.weight) / 0.016 ** 2;
    A[n][0] += w * (1 - f) ** 2; A[n][1] += w * f * (1 - f); A[n + 1][0] += w * f * f; y[n] += w * (1 - f) * o.t; y[n + 1] += w * f * o.t;
  }
  const r = 1 / (p * TUNE.bend) ** 2;
  for (let i = 0; i + 2 < N; i++) { A[i][0] += r; A[i][1] -= 2 * r; A[i][2] += r; A[i + 1][0] += 4 * r; A[i + 1][1] -= 2 * r; A[i + 2][0] += r; }
  for (let i = 0; i < N; i++) A[i][0] += 1e-6 * r;
  for (let i = 0; i < N; i++) for (let k = 1; k < 3 && i + k < N; k++) { const f = A[i][k] / A[i][0]; for (let m = k; m < 3; m++) A[i + k][m - k] -= f * A[i][m]; y[i + k] -= f * y[i]; }
  const T = new Array(N);
  for (let i = N - 1; i >= 0; i--) { let v = y[i]; for (let k = 1; k < 3 && i + k < N; k++) v -= A[i][k] * T[i + k]; T[i] = v / A[i][0]; }
  for (let i = 1; i < N; i++) T[i] = Math.max(T[i], T[i - 1] + p * 0.2);
  return T;
}

// Steady stretches, meant changes and holds, in beats. A change is meant if it
// goes one way, far enough and fast enough; a slow or small wander is drift.
const LOOSE = 0.045, PART = 5;
const meansIt = (total, slope) => (total >= 0.11 && slope >= 0.013) || (total >= 0.2 && slope >= 0.006);
export function meant(T) {
  const y = T.slice(1).map((t, i) => Math.log(t - T[i])), M = y.length, sum = (f) => { const a = new Float64Array(M + 1); for (let i = 0; i < M; i++) a[i + 1] = a[i] + f(i); return a; };
  const Y = sum((i) => y[i]), YY = sum((i) => y[i] ** 2), XY = sum((i) => i * y[i]), mid = median(y);
  const best = new Float64Array(M + 1).fill(Infinity), how = new Array(M + 1);
  best[0] = 0;
  for (let b = 1; b <= M; b++) for (let a = Math.max(0, b - 400); a < b; a++) {
    const n = b - a, m = (Y[b] - Y[a]) / n, sse = Math.max(0, YY[b] - YY[a] - n * m * m), take = (c, part) => { if (best[a] + c < best[b]) { best[b] = best[a] + c; how[b] = { a, b, ...part }; } };
    take(sse / (2 * LOOSE ** 2) + PART + (n < 3 ? 3 : 0) + (Math.abs(m - mid) > 0.1 ? 3 : 0), { kind: "steady", y0: m, y1: m });
    if (n === 1 && a > 0 && y[a] > mid + 0.35) take(PART + 1, { kind: "hold", y0: m, y1: m });
    if ((n >= 3 || (n === 2 && b === M)) && n <= 96) {
      const xm = (a + b - 1) / 2, sxx = (n * (n * n - 1)) / 12, slope = (XY[b] - XY[a] - xm * n * m) / sxx, total = Math.abs(slope) * n;
      if (total < 0.9 && meansIt(total, Math.abs(slope))) take(Math.max(0, sse - slope * slope * sxx) / (2 * LOOSE ** 2) + PART, { kind: slope > 0 ? "slower" : "faster", y0: m - (slope * n) / 2, y1: m + (slope * n) / 2 });
    }
  }
  const parts = [];
  for (let b = M; b > 0; b = how[b].a) parts.unshift(how[b]);
  // Home is the tempo of most of the steady playing. A stretch near it is it.
  const still = parts.filter((p) => p.kind === "steady").flatMap((p) => new Array(p.b - p.a).fill(p.y0));
  const home = Math.log(60 / Math.round(60 / Math.exp(still.length ? median(still) : mid)));
  const near = (v) => (Math.abs(v - home) < 0.1 ? home : Math.log(60 / Math.round(60 / Math.exp(v))));
  for (const p of parts) if (p.kind === "steady") p.y0 = p.y1 = near(p.y0);
  for (const [i, p] of parts.entries()) if (p.kind === "slower" || p.kind === "faster") {
    const by = p.y1 - p.y0, was = parts[i - 1], next = parts[i + 1];
    if (was && was.kind !== "hold" && Math.abs(was.y1 - p.y0) < 0.12) { p.y0 = was.y1; p.y1 = p.y0 + by; }
    if (next?.kind === "steady" && Math.abs(next.y0 - p.y1) < 0.12) { p.y1 = next.y0; if (!was) p.y0 = p.y1 - by; }
  }
  return { home, parts };
}

const asParts = ({ parts }) => parts.map((p) => ({ kind: p.kind, from: p.a, to: p.b, bpm: [60 / Math.exp(p.y0), 60 / Math.exp(p.y1)] }));
const whole = (T, extra) => { const m = meant(T); return { beats: T, bpm: Math.round(60 / Math.exp(m.home)), parts: asParts(m), ...extra }; };

// An idea's tempo, or null if there's no telling. beats: when each fell, the
// first at or just before the first note. strong: how much was struck on each.
// sure: false if it may well be wrong. times: count it half or twice as fast.
export function readTempo(events, times = 1) {
  const onsets = onsetsOf(events);
  if (onsets.length < 8) return null;
  const { at, each } = beatsOf(onsets);
  if (at.at(-1) < 6 || each > 1.12) return null;
  const T = curve(onsets, at);
  if (times === 2) return whole(T.slice(0, -1).flatMap((t, i) => [t, (t + T[i + 1]) / 2]).concat(T.at(-1)), { sure: each < 0.85 });
  if (times === 0.5) {
    const strong = [0, 0];
    for (const [i, o] of onsets.entries()) if (Math.abs(at[i] - Math.round(at[i])) < 0.01) strong[Math.round(at[i]) % 2] += o.weight * o.notes.length;
    const half = T.filter((_, i) => i % 2 === (strong[1] > strong[0] * 1.15 ? 1 : 0));
    if (half[0] > T[0]) half.unshift(2 * half[0] - half[1]);
    if (half.length > 4) return whole(half, { sure: each < 0.85 });
  }
  return whole(T, { sure: each < 0.85 });
}

// The same for beats that are known rather than listened for: a metronome that
// was running, or a file's own tempo. beats are on the idea's clock, and may
// not reach as far as its ends.
// bar: beats in a bar, if the first of these begins one. Then so does the first of
// what's returned, even if the playing began later in the bar. A first note struck
// a little before a bar was meant for it.
export function givenTempo(beats, from, to, times = 1, bar = 0) {
  if (!beats || beats.length < 2) return null;
  const T = beats.map((t) => t - from), first = T[1] - T[0], last = T.at(-1) - T.at(-2);
  const step = bar || 1, early = bar ? Math.min(0.12, first * 0.25) : 0.02;
  while (T[0] > early) for (let k = 0; k < step; k++) T.unshift(T[0] - first);
  const enough = () => { while (T.length <= step + 1) T.push(T.at(-1) + last); };
  for (enough(); T[step] <= early; enough()) T.splice(0, step);
  while (T.at(-1) < to - from) T.push(T.at(-1) + last);
  while (T.length > 3 && T.at(-2) >= to - from) T.pop();
  if (T.length < 3) T.push(T.at(-1) + last);
  const all = times === 2 ? T.slice(0, -1).flatMap((t, i) => [t, (t + T[i + 1]) / 2]).concat(T.at(-1)) : times === 0.5 && T.length > 5 ? T.filter((_, i) => i % 2 === 0) : T;
  return whole(all, { sure: true });
}

// In words, for the window. at(beat) gives the time to show.
export function changes(tempo, at) {
  const last = tempo.beats.length - 1, out = [];
  for (const p of tempo.parts) {
    const by = p.kind === "slower" ? "slows" : p.kind === "faster" ? "speeds up" : p.kind === "hold" ? "holds" : null;
    if (!by) continue;
    const ends = p.to >= last - 1;
    out.push(ends ? `${by} at the end` : `${by}${p.kind === "hold" ? "" : ` to ${Math.round(p.bpm[1])}`} at ${at(tempo.beats[p.from])}`);
  }
  return out.length > 2 ? [out[0], `${out.length - 1} more changes`] : out;
}

// The beats as they'd fall with the drift taken out: steady stretches at one
// tempo, meant changes smooth from one to the next, holds as long as they were.
export function steadyBeats({ beats, parts }) {
  const out = [beats[0]];
  for (const p of parts) for (let i = p.from; i < p.to; i++) {
    const f = (i - p.from + 0.5) / (p.to - p.from), long = p.kind === "hold" ? beats[i + 1] - beats[i] : 60 / Math.exp(Math.log(p.bpm[0]) * (1 - f) + Math.log(p.bpm[1]) * f);
    out.push(out.at(-1) + long);
  }
  return out;
}
// Takes a time on one set of beats to the same place on another, and past
// either end at the pace of the nearest beat. Between beats nothing is
// straightened, so swing, rolled chords and leaning on a note all stay.
export function between(from, to) {
  return (t) => {
    let lo = 0, hi = from.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (from[m] <= t) lo = m; else hi = m - 1; }
    return to[lo] + ((t - from[lo]) / (from[lo + 1] - from[lo])) * (to[lo + 1] - to[lo]);
  };
}
// A slice (from phrases.js) made ready to save: moved to begin on a beat, held
// steady or as it was played. beats are its own, for the MIDI file's tempo.
export function onBeats(part, tempo, steady) {
  const to = steady ? steadyBeats(tempo) : tempo.beats, move = steady ? between(tempo.beats, to) : (t) => t, zero = to[0];
  return { ...part, events: part.events.map(([t, b]) => [Math.max(0, move(t) - zero), b]), seconds: move(part.seconds) - zero, beats: to.map((t) => t - to[0]) };
}
