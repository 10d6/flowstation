// Finds the beat of someone playing, as they play: for a metronome that joins
// in. tempo.js reads an idea afterwards, with all of it to go by; this only has
// the last few seconds, so it waits until it's sure. No page code here
// (tests/listen.test.mjs).
//
// note() is given each key struck, in seconds. Once there's a beat, lock is
// { k, t, p }: beat number k fell at t, and they're p seconds apart.
export const TUNE = { window: 8, least: 7, hold: 4, score: 0.56, cover: 0.5, lead: 1.12, prior: 0.7, sigma: 0.022, bass: 1.1, sharp: 1.5, accent: 0.3, phase: 0.5, period: 0.28, recent: 4, reach: 0.2 };
const BINS = 480;
const SLOW = 60 / 48, FAST = 60 / 176, TOGETHER = 0.045, MOST = 64, LOG = 4000;
// Where in a beat notes fall, and how much each place says for there being a beat.
const PLACES = [[0, 1], [1 / 2, 0.66], [1 / 4, 0.4], [3 / 4, 0.46], [1 / 3, 0.34], [2 / 3, 0.44]];
const CHANCE = PLACES.reduce((s, [, w]) => s + w, 0) * Math.sqrt(2 * Math.PI);

export class Listener {
  // follow: go on listening once it's found, and keep up with the player.
  constructor({ follow = false, meter = 4 } = {}) { Object.assign(this, { follow, meter }); this.reset(); }
  // Starts listening afresh. What was found stays, for the idea it was found in.
  reset() { this.onsets = []; this.said = []; this.lock = null; this.first = 0; }
  get last() { return this.onsets.at(-1)?.t ?? -Infinity; }

  // A key was struck. True if that settled the beat.
  note(t, pitch, velocity) {
    const o = this.onsets.at(-1);
    if (o && t - o.t < TOGETHER) { o.low = Math.min(o.low, pitch); o.loud = Math.max(o.loud, velocity); o.n++; return false; }
    this.onsets.push({ t, low: pitch, loud: velocity, n: 1 });
    if (this.onsets.length > MOST) this.onsets.shift();
    if (this.lock) { if (this.follow) this.keepUp(t); return false; }
    return this.listen(t);
  }
  weigh(l) { const low = Math.min(...l.map((o) => o.low)); return l.map((o) => (0.6 + o.loud / 160 + 0.12 * Math.min(3, o.n - 1) + (o.low <= low + 7 && o.low < 55 ? TUNE.bass : 0)) ** TUNE.sharp); }

  // The best beat for the last few seconds: { p, t, score, cover, lead }.
  guess(now, window = TUNE.window) {
    const l = this.onsets.filter((o) => o.t > now - window), n = l.length;
    if (n < TUNE.least) return null;
    const T = l.map((o) => o.t), heavy = this.weigh(l), usual = heavy.reduce((a, b) => a + b, 0) / n, W = heavy.map((w, i) => w * Math.exp((T[i] - now) / 9)), all = W.reduce((a, b) => a + b, 0), found = [];
    // What each place in the beat is worth, at this speed.
    let size = 0, chance = 0; const table = new Float32Array(BINS), at = (p) => { if (p === size) return; size = p; const s = Math.min(TUNE.sigma, p * 0.055); table.fill(0); for (const [x, w] of PLACES) { const r = Math.ceil((3 * s * BINS) / p); for (let j = -r; j <= r; j++) { const d = (j * p) / BINS / s, b = (Math.round(x * BINS) + j + BINS) % BINS; table[b] = Math.max(table[b], w * Math.exp(-0.5 * d * d)); } } chance = Math.min(0.8, (CHANCE * s * 0.8) / p); };
    const fit = (p, t0) => { at(p); let sum = 0; for (let i = 0; i < n; i++) { const x = (T[i] - t0) / p; sum += W[i] * table[((x - Math.floor(x)) * BINS) | 0]; } return (sum / all - chance) / (1 - chance); };
    const liking = (p) => Math.exp(-0.5 * (Math.log2(p / 0.62) / TUNE.prior) ** 2);
    // Coarsely first: every tempo, with each of the weightier notes as the beat.
    const anchors = T.map((t, i) => [t, W[i]]).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t]) => t);
    for (let p = FAST; p <= SLOW; p *= 1.008) { let top = null; for (const a of anchors) { const s = fit(p, a); if (!top || s > top.s) top = { p, t: a, s }; } top.v = top.s * liking(p); found.push(top); }
    const peaks = found.filter((f, i) => f.v >= (found[i - 1]?.v ?? -1) && f.v >= (found[i + 1]?.v ?? -1)).sort((a, b) => b.v - a.v).slice(0, 7);
    // Then each of the likely ones, drawn onto the notes that fit it.
    const tried = peaks.map(({ p, t }) => {
      for (let k = 0; k < 3; k++) {
        let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0; const x0 = Math.round((now - t) / p);
        for (let i = 0; i < n; i++) { const x = (T[i] - t) / p; let near = null; for (const [at] of PLACES.slice(0, 4)) { const q = Math.round(x - at) + at; if (near === null || Math.abs(x - q) < Math.abs(x - near)) near = q; } const e = (x - near) * p; if (Math.abs(e) > TUNE.sigma * 2) continue; const q = near - x0, w = W[i]; sw += w; sx += w * q; sy += w * T[i]; sxx += w * q * q; sxy += w * q * T[i]; }
        const d = sw * sxx - sx * sx; if (d < 1e-6) break;
        const np = (sw * sxy - sx * sy) / d; if (np < FAST * 0.95 || np > SLOW * 1.05) break; p = np; t = (sy - p * sx) / sw;
      }
      const score = fit(p, t), a = Math.ceil((T[0] - t) / p - 0.1), b = Math.floor((now - t) / p + 0.1); let hit = 0, on = 0, m = 0; for (let i = 0; i < n; i++) { const x = (T[i] - t) / p; if (Math.abs(x - Math.round(x)) < 0.12) { on += heavy[i]; m++; } } const accent = m ? on / m / usual - 1 : 0; for (let k = a; k <= b; k++) if (T.some((x) => Math.abs(x - t - k * p) < Math.min(0.06, p * 0.12))) hit++;
      const cover = b >= a ? hit / (b - a + 1) : 0; return { p, t, score, cover, beats: b - a, v: score * liking(p) * (0.45 + 0.55 * cover) * (1 + TUNE.accent * Math.max(-0.4, Math.min(0.6, accent))) };
    }).sort((x, y) => y.v - x.v), best = tried[0];
    if (!best) return null;
    // Is there another reading that's nearly as good, and not just this one at half or twice the speed?
    const kin = (o) => { const r = Math.max(o.p, best.p) / Math.min(o.p, best.p); if (Math.abs(r - 1) < 0.04) { const d = Math.abs((((o.t - best.t) / best.p) % 1 + 1.5) % 1 - 0.5); return d < 0.12; } return Math.abs(r - 2) < 0.07 || Math.abs(r - 4) < 0.14; };
    const rival = tried.find((o) => o !== best && !kin(o)); best.lead = rival ? best.v / Math.max(1e-3, rival.v) : 9;
    return best;
  }
  // Sure once it has heard the same beat several times running.
  listen(now) {
    const g = this.guess(now);
    if (!g || g.score < TUNE.score || g.cover < TUNE.cover || g.lead < TUNE.lead || g.beats < 4) { this.said = []; return false; }
    const same = (a) => Math.abs(a.p / g.p - 1) < 0.04 && Math.abs((((a.t - g.t) / g.p) % 1 + 1.5) % 1 - 0.5) < 0.12;
    this.said = [...this.said.filter(same), { ...g, now }];
    if (this.said.length < TUNE.hold || now - this.said[0].now < g.p * 0.9) return false;
    const k = Math.round((now - g.t) / g.p);
    this.lock = { k: 0, t: g.t + k * g.p, p: g.p }; this.found = { ...this.lock }; this.past = [[0, this.lock.t]]; this.until = Infinity; this.fit = 0.7;
    this.first = this.one(); this.bar = { first: this.first, meter: this.meter };
    return true;
  }
  // Another number of beats in a bar.
  setMeter(m) { this.meter = m; if (this.lock) { this.first = this.one(); this.bar = { first: this.first, meter: m }; } }
  // Which beat is the first of the bar: where the bass and the weight are, and where the playing began.
  one() {
    const { t, p, k: now } = this.lock, m = this.meter, sum = Array(m).fill(0), l = this.onsets.filter((o) => o.t > this.last - 12); let start = null;
    for (const o of l) { const x = (o.t - t) / p, k = Math.round(x); if (Math.abs(x - k) > 0.16) continue; const c = (((k + now) % m) + m) % m; start ??= c; sum[c] += Math.max(0, (64 - o.low) / 24) + o.loud / 90 + 0.15 * (o.n - 1); }
    if (start !== null) sum[start] += 1.2;
    return sum.indexOf(Math.max(...sum));
  }
  // Following: each note near a beat, or half-way, draws the next beat towards it.
  keepUp(now) {
    const L = this.lock, x = (now - L.t) / L.p, k = Math.round(x), half = Math.round(x - 0.5) + 0.5, on = Math.abs(x - k) <= Math.abs(x - half) + 0.1, q = on ? k : half, e = (x - q) * L.p, reach = on ? TUNE.reach : TUNE.reach / 2;
    if (q < -1) return;
    if (Math.abs(x - q) < reach) { const w = on ? 1 : 0.45; L.t += TUNE.phase * w * e; L.p = Math.max(FAST * 0.85, Math.min(SLOW * 1.2, L.p + TUNE.period * w * e)); }
    // Has it lost the player? Then it says no more, and listens again.
    const nearest = Math.min(...PLACES.map(([at]) => { const d = Math.abs(x - Math.floor(x) - at); return Math.min(d, 1 - d); })) * L.p; this.fit += ((nearest < 0.045 ? 1 : 0) - this.fit) * 0.12;
    this.count = (this.count || 0) + 1;
    // Every so often it listens as if for the first time, to the last few seconds. If that says another beat, twice, it's believed.
    if (this.count % 3 === 0) { const g = this.guess(now, TUNE.recent); if (g && g.score > TUNE.score && g.cover > TUNE.cover && g.lead > TUNE.lead) { const r = g.p / L.p, d = (((g.t - L.t) / g.p) % 1 + 1.5) % 1 - 0.5; if (Math.abs(r - 1) < 0.25) { const off = Math.abs(r - 1) > 0.05 || Math.abs(d) > 0.18; this.doubt = off ? (this.doubt || 0) + 1 : 0; if (this.doubt >= 2) { const j = Math.round((L.t - g.t) / g.p); L.t = g.t + j * g.p; L.p = g.p; this.doubt = 0; } } } }
  }
  get lost() { return !!this.lock && this.follow && this.fit < 0.3; }

  // When beat n falls, as far as can be told now.
  at(n) { const L = this.lock; return L.t + (n - L.k) * L.p; }
  isFirst(n) { const m = this.bar.meter; return (((n - this.first) % m) + m) % m === 0; }
  // Beat n has been sounded, at t: from here on it stands.
  sounded(n, t) { const L = this.lock; if (n > this.past.at(-1)[0]) { this.past.push([n, t]); if (this.past.length > LOG) this.past.shift(); } L.t = this.at(n); L.k = n; }
  stopped(now) { if (this.until === Infinity) this.until = now; }

  // The beats of a phrase that this was listening to, from the bar it began in: { beats, meter },
  // or null if there were none. onsets: when its notes were struck. Before the
  // metronome came in, they're found by going back from there, note by note.
  beatsFor({ start, end }, onsets) {
    if (!this.past || this.until < end - 6 || this.past[0][1] > end || this.until < start) return null;
    const { first, meter } = this.bar, out = [...this.past]; let [k, t] = out[0], p = this.found.p; const near = (x, r) => onsets.reduce((a, o) => (Math.abs(o - x) < Math.abs(a - x) ? o : a), Infinity) - x;
    const early = Math.min(0.12, p * 0.25);
    while (t > start + early || (((k - first) % meter) + meter) % meter) { const x = t - p, e = near(x), ok = Math.abs(e) < p * 0.18 && x > start - early; t = x + (ok ? e * 0.5 : 0); if (ok) p -= e * 0.1; k--; out.unshift([k, t]); if (out.length > LOG * 2) return null; }
    const gap = out.length > 1 && this.past.length > 1 ? this.lastGap() : this.found.p; while (out.at(-1)[1] < end) out.push([out.at(-1)[0] + 1, out.at(-1)[1] + gap]);
    // Whole bars from long before it say nothing about it.
    let a = 0; for (const [i, [n, x]] of out.entries()) if (x <= start + early && (((n - first) % meter) + meter) % meter === 0) a = i;
    return { beats: out.slice(a).map(([, x]) => x), meter };
  }
  lastGap() { const a = this.past; return a.at(-1)[1] - a.at(-2)[1]; }
}
