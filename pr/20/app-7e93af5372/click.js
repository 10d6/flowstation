// The metronome. It sounds straight from the page, never through the piano, so
// it's in no recording. Beats are handed to it a little ahead of time.
import { Listener } from "./listen.js";

// Where its tempo comes from when it runs by itself: it's set, or found by listening.
export const MODES = { set: "Set the tempo", keep: "Find mine and keep it", follow: "Follow me" };
export const SOUNDS = { wood: "Woodblock", tick: "Click", rim: "Rim", shaker: "Shaker", bell: "Bell" };
const AHEAD = 0.08;

export class Click {
  constructor(engine, { sound = "wood", volume = 0.6, bpm = 90, meter = 4, mode = "set", starts = "play" } = {}) {
    Object.assign(this, { engine, sound, volume, bpm, meter, mode, starts });
    this.armed = null;    // { bpm, meter }: it begins with the next note played, and rests when the playing does
    this.ears = null;     // a Listener, if it goes by the playing. It's silent until that's sure of the beat
    this.told = null;     // the one before: a phrase it heard may not be over yet
    this.changed = null;  // () => it began to listen, or joined in, or went quiet
    this.free = null;     // { t0, n, bpm, meter }: running by itself, since when, and the next beat
  }
  get out() {
    const c = this.engine.ctx;
    if (!this.gain && c) { this.gain = new GainNode(c, { gain: this.volume }); this.gain.connect(c.destination); }
    return this.gain;
  }
  setVolume(v) { this.volume = v; if (this.gain) this.gain.gain.setTargetAtTime(v, this.engine.ctx.currentTime, 0.02); }

  // One beat, in this many seconds from now.
  hit(wait = 0, first = false, gain = 1) {
    const c = this.engine.ctx, out = this.out;
    if (!c || !out) return;
    const at = c.currentTime + Math.max(0, wait), up = first ? 1.5 : 1, loud = (first ? 1 : 0.62) * gain;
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
  // On, whether or not it's to be heard yet.
  get running() { return !!(this.free || this.ears); }
  get late() { return this.engine.ctx?.outputLatency || 0; }
  // wait: not until something's played.
  start(now, { bpm = this.bpm, meter = this.meter, listen = this.mode !== "set", wait = false } = {}) {
    this.armed = null;
    if (listen) return this.listen();
    if (wait) { this.armed = { bpm, meter }; this.engine.ticking("click", () => {}); this.engine.ticking("click", null); /* the clock is loaded before it's needed */ } else this.run(now + 0.1, 0, bpm, meter);
    this.changed?.();
  }
  run(t0, n, bpm, meter) { this.free = { t0, n, bpm, meter }; this.engine.ticking("click", () => this.tick(performance.now() / 1000)); }
  // The playing has stopped. If it began with that, it waits for the next.
  rest() { if (!this.armed || !this.free) return; this.free = null; this.engine.ticking("click", null); this.changed?.(); }
  stop() { this.armed = null; this.deafen(); this.free = null; this.engine.ticking("click", null); this.changed?.(); }
  setMode(mode, now) { const on = this.running; if (on) this.stop(); this.mode = mode; if (on) this.start(now); }
  setMeter(m) { this.meter = m; this.ears?.setMeter(m); if (this.free && !this.ears) this.free.meter = m; }

  // ---- by listening --------------------------------------------------------
  // Silent, until it's sure of the beat of what's played.
  // near: it only just lost the player, whose beat was about this long.
  listen(near = null) { this.deafen(); this.free = null; this.engine.ticking("click", null); this.ears = new Listener({ follow: this.mode === "follow", meter: this.meter, near }); this.changed?.(); }
  deafen() { if (this.ears?.lock) { this.ears.stopped(performance.now() / 1000); this.told = this.ears; } this.ears = null; }
  // A key was struck, at a time on the page's clock.
  heard(t, b) {
    const e = this.ears;
    if ((b[0] & 0xf0) !== 0x90 || !b[2]) return;
    // That note is beat one, as it's heard, so the first to sound is the second.
    if (this.armed && !this.free) { this.run(t - this.late, 1, this.armed.bpm, this.armed.meter); return void this.changed?.(); }
    if (!e) return;
    if (e.note(t, b[1], b[2])) {
      const now = performance.now() / 1000; let n = 1; while (e.at(n) - this.late < now + 0.03) n++;
      this.free = { n, from: n }; this.engine.ticking("click", () => this.follow(performance.now() / 1000)); this.changed?.();
    } else if (e.lost) this.listen(e.lock.p);
  }
  follow(now) {
    const f = this.free, e = this.ears;
    if (!f || !e) return;
    e.settle(now);
    // Nobody's playing: it goes quiet, and listens for what comes next.
    if (e.follow && now - e.last > Math.max(4, 2 * this.meter * e.lock.p)) return this.listen();
    for (;;) {
      const at = e.at(f.n) - this.late;
      if (at > now + AHEAD) return;
      // It comes in gently.
      // Following, it's softer where it's less sure, and never crowds two beats together.
      if (at > now - 0.05 && at - (f.last ?? -Infinity) > e.lock.p * 0.45) { this.hit(at - now, e.isFirst(f.n), Math.min(1, 0.45 + 0.14 * (f.n - f.from)) * (0.4 + 0.6 * e.sure)); f.last = at; }
      e.sounded(f.n, at + this.late); f.n++;
    }
  }
  // How fast it is, once it's known.
  get tempo() { return this.ears ? (this.ears.lock ? Math.round(120 / this.ears.lock.p) / 2 : null) : this.bpm; }
  // The beats of a phrase that it found by listening: { beats, meter }, or null.
  // follow: it was going along with the player, rather than finding one tempo to keep to.
  beatsFor(phrase, onsets) { for (const e of [this.ears, this.told]) { const b = e?.beatsFor(phrase, onsets); if (b) return { ...b, follow: !!e.follow }; } return null; }
  // A new speed takes over from the beat that's coming, so it never stumbles.
  setBpm(bpm) { this.bpm = bpm; if (this.free) this.retime(bpm, this.free.meter); }
  retime(bpm, meter) {
    if (this.armed) this.armed = { bpm, meter };
    const f = this.free; if (!f || this.ears) return;
    if (f.bpm !== bpm) { f.t0 += f.n * (60 / f.bpm); f.first = ((f.first || 0) + f.n) % f.meter; f.n = 0; f.bpm = bpm; }
    f.meter = meter;
  }
  tick(now) {
    const f = this.free;
    if (!f) return;
    for (;;) {
      const at = f.t0 + f.n * (60 / f.bpm);
      if (at > now + AHEAD) return;
      if (at > now - 0.05) this.hit(at - now, ((f.first || 0) + f.n) % f.meter === 0);
      f.n++;
    }
  }
  // The beat as a player hears it, for what's played along to it: { bpm, at, meter }, at being
  // when an accented one fell: the first of a bar.
  get beat() {
    const f = this.free, c = this.engine.ctx, e = this.ears, m = (!e && f?.meter) || this.meter;
    // Found, settled, and kept to: that's as good as one that was set. While it follows there's no one tempo to tell.
    if (e) return f && e.settled ? { bpm: 60 / e.lock.p, meter: m, at: e.at(e.first) } : null;
    return f && { bpm: f.bpm, meter: m, at: f.t0 + ((m - ((f.first || 0) % m)) % m) * (60 / f.bpm) + (c?.outputLatency || 0) };
  }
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
