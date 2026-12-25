// Keeps up with a player whose tempo bends. Rather than one guess that's nudged
// along, it keeps many readings of the same notes: this one was on the beat and
// they're slowing down; it was half-way and they aren't; a beat went by in
// silence. Each expects the next note at some time, more or less surely, and is
// marked down for how far off it was. The best one so far is believed, and a
// later note can prove another right. No page code here.
//
// A reading: pos, where the last note was, in beats; t, when that was, smoothed;
// p, seconds a beat; a, b, c, how unsure it is of those; cost; from, the one before.
export const WAYS = { noise: 0.036, calm: 0.06, bend: 0.17, bending: 0.8, stray: 3.2, skip: 0.7, home: 5, free: 0.15, half: 1.3, quarter: 1.7, third: 1.5, low: 1.4, most: 28, lean: 1.7, dead: 0.015 };
const SPOTS = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4], LONG = 4000;

export class Readings {
  constructor(t, pos, p) { this.home = p; this.all = [{ pos, t, p, a: 4e-4, b: 0, c: (0.03 * p) ** 2, cost: 0, from: null, at: t, was: p, off: 0, n: 1 }]; }
  get best() { return this.all[0]; }
  // weight: how much the note stands out, 0 to 1: bass and accents fall on beats.
  note(t, weight = 0.5) {
    const W = WAYS, next = [];
    for (const r of this.all) {
      const gap = (t - r.t) / r.p, lo = r.pos + gap * 0.55, hi = r.pos + gap * 1.5 + 0.1;
      for (let k = Math.floor(lo); k <= hi; k++) for (const s of SPOTS) {
        const pos = k + s, d = pos - r.pos;
        if (d < 0.12 || pos < lo || pos > hi) continue;
        const place = s === 0 ? (1 - weight) * W.low : (s === 1 / 2 ? W.half : s === 1 / 4 || s === 3 / 4 ? W.quarter : W.third) * (0.6 + 0.8 * weight), missed = Math.max(0, Math.ceil(pos - 1e-6) - Math.floor(r.pos + 1e-6) - 1) * W.skip;
        for (const bent of [0, 1]) {
          // How it would have gone on: steadily, or bending.
          const q = ((bent ? W.bend : W.calm) * r.p) ** 2 * d, a = r.a + 2 * d * r.b + d * d * r.c + (q * d * d) / 3, b = r.b + d * r.c + (q * d) / 2, c = r.c + q, v = a + W.noise ** 2, e = t - r.t - d * r.p;
          if (e * e > 14 * v) continue;
          const p = r.p + (b / v) * e; if (p < 0.27 || p > 2.2) continue;
          const far = Math.max(0, Math.abs(Math.log(p / this.home)) - W.free);
          next.push({ pos, t: r.t + d * r.p + (a / v) * e, p, a: a * (1 - a / v), b: b * (1 - a / v), c: c - (b * b) / v, at: t, from: r, was: r.p, n: r.n + 1, off: r.off * 0.88,
            cost: r.cost + place + missed + (bent ? W.bending : 0) + (0.5 * e * e) / v + 0.5 * Math.log(v / W.noise ** 2) * 0.5 + W.home * far * far });
        }
      }
      // Or it belongs nowhere: an ornament, a slip.
      next.push({ ...r, cost: r.cost + W.stray, off: r.off * 0.88 + 0.12 });
    }
    next.sort((x, y) => x.cost - y.cost);
    const keep = [], least = next[0].cost;
    for (const r of next) { if (r.cost > least + 12 || keep.length >= W.most) break; if (!keep.some((o) => Math.abs(o.pos - r.pos) < 0.01 && Math.abs(o.p / r.p - 1) < 0.025)) keep.push(r); }
    for (const r of keep) r.cost -= least;
    this.all = keep;
    // However long someone plays, only so much is remembered.
    if (this.best.n % LONG === 0) { let r = this.best; for (let i = 0; i < LONG && r; i++) r = r.from; if (r) r.from = null; }
    return this.best;
  }
  // The tempo that's coming: a tempo that's bending goes on bending for a while.
  get coming() { const t = this.bend, by = Math.sign(t) * Math.max(0, Math.abs(t) - WAYS.dead); return this.best.p * Math.exp(Math.max(-0.12, Math.min(0.2, by * WAYS.lean))); }
  // How much longer each beat has been getting, over the last two or so: 0.05 is a twentieth.
  get bend() { const r = this.best; let o = r; while (o.from && r.pos - o.pos < 2) o = o.from; return r.pos - o.pos < 1 ? 0 : Math.log(r.p / o.p) / (r.pos - o.pos); }
  // How sure it is of the next beat, 0 to 1: less so while the tempo bends, or when another reading is as good.
  get sure() { const r = this.best, bend = Math.abs(this.bend), rival = this.all.find((o) => Math.abs((((o.pos - (o.t / o.p) - r.pos + r.t / r.p) % 1) + 1.5) % 1 - 0.5) > 0.15); return Math.max(0, 1 - bend * 6) * (rival ? Math.min(1, 0.4 + rival.cost / 4) : 1) * (1 - Math.min(1, r.off * 1.6)); }
  // Looking back, where every beat was, as [number, time].
  path() {
    const l = []; for (let r = this.best; r; r = r.from) if (!l.length || r.pos < l.at(-1)[0] - 1e-6) l.push([r.pos, r.at]); l.reverse();
    const out = []; for (let i = 1; i < l.length; i++) { const [x0, t0] = l[i - 1], [x1, t1] = l[i]; for (let k = Math.ceil(x0 - 1e-6); k < x1 - 1e-6; k++) out.push([k, t0 + ((k - x0) / (x1 - x0)) * (t1 - t0)]); }
    const z = l.at(-1); if (Math.abs(z[0] - Math.round(z[0])) < 1e-6) out.push([Math.round(z[0]), z[1]]);
    return out;
  }
}
