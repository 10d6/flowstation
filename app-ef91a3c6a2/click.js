// The metronome. It sounds straight from the page, never through the piano, so
// it's in no recording. Beats are handed to it a little ahead of time.
export const SOUNDS = { wood: "Woodblock", tick: "Click", rim: "Rim", shaker: "Shaker", bell: "Bell" };
const AHEAD = 0.08;

export class Click {
  constructor(engine, { sound = "wood", volume = 0.6, bpm = 90, meter = 4 } = {}) {
    Object.assign(this, { engine, sound, volume, bpm, meter });
    this.free = null;     // { t0, n, bpm }: running by itself, since when, and the next beat
  }
  get out() {
    const c = this.engine.ctx;
    if (!this.gain && c) { this.gain = new GainNode(c, { gain: this.volume }); this.gain.connect(c.destination); }
    return this.gain;
  }
  setVolume(v) { this.volume = v; if (this.gain) this.gain.gain.setTargetAtTime(v, this.engine.ctx.currentTime, 0.02); }

  // One beat, in this many seconds from now.
  hit(wait = 0, first = false) {
    const c = this.engine.ctx, out = this.out;
    if (!c || !out) return;
    const at = c.currentTime + Math.max(0, wait), up = first ? 1.5 : 1, loud = first ? 1 : 0.62;
    const env = (peak, long) => { const g = new GainNode(c, { gain: 0 }); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak * loud, at + 0.0015); g.gain.exponentialRampToValueAtTime(1e-4, at + long); g.connect(out); return g; };
    const tone = (type, f, peak, long, drop = 1) => { const o = new OscillatorNode(c, { type, frequency: f }); if (drop !== 1) { o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(f * drop, at + long); } o.connect(env(peak, long)); o.start(at); o.stop(at + long + 0.02); };
    const hiss = (f, q, peak, long) => { this.noise ??= (() => { const b = new AudioBuffer({ length: c.sampleRate / 4, sampleRate: c.sampleRate }), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })(); const s = new AudioBufferSourceNode(c, { buffer: this.noise }), b = new BiquadFilterNode(c, { type: "bandpass", frequency: f, Q: q }); s.connect(b).connect(env(peak, long)); s.start(at, 0, long + 0.02); };
    if (this.sound === "tick") tone("square", 1900 * up, 0.16, 0.018);
    else if (this.sound === "rim") { tone("triangle", 1150 * up, 0.5, 0.04, 0.7); hiss(3200, 1.2, 0.35, 0.022); }
    else if (this.sound === "shaker") hiss(first ? 7600 : 6200, 0.9, 0.9, first ? 0.085 : 0.055);
    else if (this.sound === "bell") { tone("sine", 1318 * up, 0.3, 0.5); tone("sine", 1318 * up * 2.76, 0.1, 0.22); }
    else { tone("sine", 760 * up, 0.75, 0.075, 0.88); tone("sine", 1290 * up, 0.25, 0.035); }
  }

  // ---- by itself -----------------------------------------------------------
  start(now) { this.free = { t0: now + 0.1, n: 0, bpm: this.bpm }; this.engine.ticking("click", () => this.tick(performance.now() / 1000)); }
  stop() { this.free = null; this.engine.ticking("click", null); }
  // A new speed takes over from the beat that's coming, so it never stumbles.
  setBpm(bpm) { this.bpm = bpm; const f = this.free; if (f) { f.t0 += f.n * (60 / f.bpm); f.first = ((f.first || 0) + f.n) % this.meter; f.n = 0; f.bpm = bpm; } }
  tick(now) {
    const f = this.free;
    if (!f) return;
    for (;;) {
      const at = f.t0 + f.n * (60 / f.bpm);
      if (at > now + AHEAD) return;
      if (at > now - 0.05) this.hit(at - now, ((f.first || 0) + f.n) % this.meter === 0);
      f.n++;
    }
  }
  // The beat as a player hears it, for what's played along to it: { bpm, at, meter }, at being
  // when an accented one fell: the first of a bar.
  get beat() { const f = this.free, c = this.engine.ctx, m = this.meter; return f && { bpm: f.bpm, meter: m, at: f.t0 + ((m - ((f.first || 0) % m)) % m) * (60 / f.bpm) + (c?.outputLatency || 0) }; }
}
// Beats across a stretch of time, from a metronome's beat. The first begins a bar.
export function beatsAcross({ bpm, at, meter = 1 }, from, to) {
  const p = 60 / bpm, out = [];
  for (let k = Math.floor((from - at) / (p * meter)) * meter; at + k * p <= to + p; k++) out.push(at + k * p);
  return out;
}
// Has it gone on the same, bar for bar? (Its latency may be measured a little differently.)
export function sameBeat(a, b) {
  if (a.bpm !== b.bpm || a.meter !== b.meter) return false;
  const bar = (60 / a.bpm) * (a.meter || 1), off = (((b.at - a.at) % bar) + bar) % bar;
  return Math.min(off, bar - off) < 0.04;
}
