// The instruments. Each synth plays live in its own synthkit's AudioWorklet, unchanged, in an audio context of its own, so
// bringing one in never interrupts another. The piano's is the page's: the tracks and the metronome sound there too.
// Only notes are kept. An idea outside a piece is played back through the same synths; a piece's
// tracks are rendered to audio in a worker (engine/render.js), to be played and exported.

import { isMulti } from "./instruments.js";

const MOST = 3, LINGER = 15000;   // synths kept running, the piano among them; and how long (ms) one goes on sounding after it's left
export const synthIn = (patch) => patch?.synth || "piano";   // ones from before there was more than one don't always say
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export class Engine {
  constructor(base) {
    this.base = base;   // where the list of synths is; each has a folder of its own beside it
    this.synths = [];   // [{ id, name, base, size, presets, categories }]
    this.ctx = null;    // the piano's, and the tracks'
    this.onError = this.onDropout = this.onBring = null;
    this.steady = false;   // a bigger buffer: safer sound, a little more delay
    this.patch = this.lent = null;
    this.dropouts = null;
    this.live = new Map();      // id → one that's running: { id, ctx, node, out, ready, at }
    this.bytes = new Map();     // id → its WebAssembly, fetched or on its way
    this.coming = new Map();    // id → one that's being brought in
    this.on = null;             // the one that's heard
    this.held = new Map();      // pedals and wheels as they stand, for the next one
    this.workers = new Map(); this.jobs = new Map(); this.nextJob = 1;
    this.volume = 0.9;          // everything's
    this.level = () => 1;       // what's played live: its track's, as workspace.js says (relevel when that may have changed)
    this.lentLevel = null;      // the same for what's borrowed
  }
  get info() { return this.synths.find((s) => s.id === "piano"); }
  get worker() { return this.workers.values().next().value || null; }
  synth(id) { const s = this.synths.find((x) => x.id === id); if (!s) throw new Error("It's for an instrument that isn't here"); return s; }

  // Fetches the list, and the piano; progress(0..1) as it arrives.
  load(progress = () => {}) {
    return (this.loading ??= (async () => {
      const r = await fetch(`${this.base}/synths.json`); if (!r.ok) throw new Error(`synths.json: ${r.status}`);
      this.synths = await r.json(); await this.fetch("piano", progress);
    })());
  }
  // A synth's WebAssembly, fetched once. It's tried again if it failed.
  fetch(id, progress = () => {}) {
    if (!this.bytes.has(id)) { const p = this.download(this.synth(id), progress); this.bytes.set(id, p); p.catch(() => this.bytes.delete(id)); }
    return this.bytes.get(id);
  }
  async download({ base, size }, progress) {
    const r = await fetch(`${base}/synth.wasm`); if (!r.ok) throw new Error(`synth.wasm: ${r.status}`);
    const parts = []; let n = 0;
    for (const reader = r.body.getReader(); ; ) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; progress(Math.min(1, n / size)); }
    const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
  }

  // Call (first) from a click or key press: browsers don't start sound otherwise.
  // The context is made at once, inside the gesture; the piano may still be loading.
  wake() { this.ctx ??= this.context(); if (this.ctx.state !== "running") this.ctx.resume().catch(() => {}); }
  context() { return new AudioContext({ latencyHint: this.steady ? 0.04 : "interactive" }); }
  // The piano, as it is or with a patch of its own.
  start(patch) {
    this.patch = patch; this.wake();
    return (this.starting ??= (async () => { await this.load(); this.on = await this.run("piano", patch, this.ctx); this.out = this.on.out; })());
  }
  // Is this patch's synth there to be played now?
  has(patch) { return this.live.has(synthIn(patch)); }
  // Brings in the synth that a patch is for, if it isn't there. One at a time for each.
  bring(patch) {
    const id = synthIn(patch); if (this.live.has(id)) return Promise.resolve(this.live.get(id));
    if (!this.coming.has(id)) {
      const p = (async () => { const s = this.synth(id); this.onBring?.(s, true); try { return await this.run(id, patch, this.context()); } finally { this.onBring?.(s, false); } })();
      this.coming.set(id, p); p.catch(() => {}).then(() => this.coming.delete(id));
    }
    return this.coming.get(id);
  }
  async run(id, patch, ctx) {
    const s = this.synth(id), one = { id, ctx, patch, at: performance.now(), stop: () => {} };
    try {
      if (ctx.state !== "running") ctx.resume().catch(() => {});
      const [wasm] = await Promise.all([this.fetch(id), ctx.audioWorklet.addModule(`${s.base}/worklet.js`)]);
      one.node = new AudioWorkletNode(ctx, "synthkit", {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
        processorOptions: { wasm: wasm.buffer, [isMulti(patch) ? "multi" : "patch"]: JSON.stringify(patch), transport: { bpm: 120, playing: false } },
      });
      one.many = isMulti(patch);
      if (id === "piano") this.bytes.delete(id);   // never let go of, so there's no need of them again
      // The audio thread prepares it before it plays anything, which for the piano can
      // take a second or two. Its first meter reading says it's really running.
      let running, fail; const ready = new Promise((r, no) => { running = r; fail = no; });
      one.node.port.onmessage = (e) => { if (e.data.t === "meter") running(); else if (e.data.t === "log" && !one.tap) { console.error(`[${id}]`, e.data.msg); this.onError?.(e.data.msg); } one.tap?.(e.data); };
      one.node.onprocessorerror = () => { if (!this.live.has(id)) return fail(new Error(`The ${s.name} didn't start.`)); this.onError?.(`The ${s.name} stopped. Reload the page to restart it; kept ideas are safe.`); };
      one.out = new GainNode(ctx, { gain: this.volume }); one.own = new GainNode(ctx, { gain: 1 }); one.node.connect(one.own).connect(one.out).connect(ctx.destination);   // the tracks go to the piano's out, past its own level
      let timer; try { await Promise.race([ready, new Promise((_, no) => { timer = setTimeout(() => no(new Error("No sound from this device. Check its audio output, then reload.")), 25000); })]); } finally { clearTimeout(timer); }
    } catch (err) { if (ctx !== this.ctx) ctx.close().catch(() => {}); throw err; }
    this.live.set(id, one); this.watch(one); if (id !== "piano") this.leave(one); this.spare(one);
    return one;
  }
  // No more of them than MOST: the one that was heard longest ago goes. Never the piano, or one that's wanted.
  spare(but) {
    for (const x of [...this.live.values()].filter((o) => o.id !== "piano" && o !== but && o !== this.on && o.id !== synthIn(this.patch)).sort((a, b) => a.at - b.at)) { if (this.live.size <= MOST) return; this.live.delete(x.id); clearTimeout(x.rest); x.stop(); x.ctx.close().catch(() => {}); }
  }
  get running() { return !!this.on && this.ctx.state === "running"; }
  midi(b) { const s = b[0] & 0xf0; if (s === 0xb0 || s === 0xd0 || s === 0xe0) this.held.set(s === 0xb0 ? `${b[0]} ${b[1]}` : b[0], b); this.on?.node.port.postMessage({ t: "midi", d: b }); }
  setVolume(v) { this.volume = v; for (const { ctx, out } of this.live.values()) out.gain.setTargetAtTime(v, ctx.currentTime, 0.03); }

  // An idea may have been played with another sound. It's borrowed for as long
  // as the idea plays, then the player's own comes back. Both are for a synth that's there already (has, bring).
  setPatch(patch) { this.patch = patch; this.lent = this.lentLevel = null; this.sendPatch(patch); this.relevel(); }
  sendPatch(patch) {
    const to = this.live.get(synthIn(patch)); if (!to) return;
    if (to !== this.on) this.turn(to);
    if (same(to.patch, patch)) return; to.patch = patch;
    // After a multi, one voice is loaded as a multi of one: a patch alone would only go in one of its places.
    const many = isMulti(patch), json = JSON.stringify(many || !to.many ? patch : { format: "sk.multi", version: 1, synth: to.id, name: patch.name || "", parts: [{ patch }] }); to.node.port.postMessage({ t: many || to.many ? "multi" : "patch", p: 0, json }); to.many = many;
  }
  // level(): how loud it is, if it's not as it was played.
  borrow(patch, level = () => 1) { this.lentLevel = level; if (!same(patch, this.lent || this.patch)) this.sendPatch(patch); this.lent = same(patch, this.patch) ? null : patch; this.relevel(); }
  giveBack() { this.lentLevel = null; if (this.lent) { this.lent = null; this.sendPatch(this.patch); } this.relevel(0.08); }   // gently: what was borrowed may be ringing
  // Only the one that's heard: one that was left rings out as loud as it was.
  relevel(slow = 0.02) { const x = this.on, to = (this.lentLevel || this.level)(); if (!x || x.to === to) return; x.to = to; x.own.gain.setTargetAtTime(to, x.ctx.currentTime, slow); }
  // For editing what's played (editor.js): what one says (null stops), and what it's told. After a change it's on no patch that's known, until it's said (edited).
  tap(id, fn) { const x = this.live.get(id); if (x) x.tap = fn; }
  tell(id, m) { const x = this.live.get(id); if (!x) return; if (!/^(msg|panic|allOff|fxBypass|auto|select)/.test(m.t)) x.patch = null; if (m.t === "multi" || m.t === "layout" || m.p > 0) x.many = true; x.node.port.postMessage(m); }
  edited(patch) { const x = this.live.get(synthIn(patch)); if (x && x === this.on) { x.patch = this.patch = patch; this.lent = this.lentLevel = null; } }
  // From one synth to another: the first lets go of what it holds and rings out, and the next takes the pedals as they are.
  turn(to) {
    const was = this.on, send = (x, d) => x.node.port.postMessage({ t: "midi", d }); this.on = to; to.at = performance.now(); clearTimeout(to.rest); if (to.ctx.state !== "running") to.ctx.resume().catch(() => {});
    to.to = (this.lentLevel || this.level)(); to.own.gain.cancelScheduledValues(0); to.own.gain.setValueAtTime(to.to, to.ctx.currentTime);   // before its first note
    for (const b of this.held.values()) send(to, b);
    if (was) { send(was, [0xb0, 64, 0]); was.node.port.postMessage({ t: "allOff" }); this.leave(was); }
  }
  // One that isn't heard stops working once it has rung out: some cost as much silent as played. The piano's context has the tracks in it.
  leave(one) { clearTimeout(one.rest); if (one.id !== "piano") one.rest = setTimeout(() => { if (this.on !== one) one.ctx.suspend().catch(() => {}); }, LINGER); }

  // Calls fn every few milliseconds, whatever the page is busy painting; null stops. who: each has one.
  ticking(who, fn) {
    this.ticks ??= new Map();
    if (fn) this.ticks.set(who, fn); else this.ticks.delete(who);
    if (!this.clock) { if (!fn) return; this.clock = new Worker(`${this.base}/tick.js`); this.clock.onmessage = () => { for (const f of [...this.ticks.values()]) f(); }; }
    this.clock.postMessage(this.ticks.size > 0);
  }

  // { events, seconds } played with a patch → { left, right, sampleRate }.
  // A renderer is another of the synth, with all its memory, so it's only there
  // while something is being made ready to play or export.
  async render(part, patch) {
    const who = synthIn(patch), { base } = this.synth(who), id = this.nextJob++;
    if (!this.workers.has(who)) {
      const w = new Worker(`${base}/render.js`), mine = () => [...this.jobs].filter(([, j]) => j.who === who); this.workers.set(who, w);
      w.onmessage = (e) => { const j = this.jobs.get(e.data.id); this.jobs.delete(e.data.id); this.rest(); if (j) e.data.error ? j.reject(new Error(e.data.error)) : j.resolve(e.data); };
      w.onerror = (e) => { for (const [k, j] of mine()) { this.jobs.delete(k); j.reject(new Error(e.message || "The renderer stopped")); } this.rest(); };
    }
    return new Promise((resolve, reject) => {
      this.jobs.set(id, { who, resolve, reject });
      this.workers.get(who).postMessage({ id, events: part.events, seconds: part.seconds, patch: JSON.stringify(patch), sampleRate: this.ctx?.sampleRate || 48000 });
    });
  }
  // hold: more is coming, one after another, so it's worth keeping until that's done.
  hold(on) { this.holding = on; if (!on) this.rest(); }
  rest() { if (!this.jobs.size && !this.holding) { for (const w of this.workers.values()) w.terminate(); this.workers.clear(); } }

  // Dropouts, as Chrome counts them (AudioContext.playbackStats): the moments
  // a synth was late and the speakers got silence. null where there's no count.
  watch(one) {
    const stats = one.ctx.playbackStats;
    if (!stats) return;
    let was = null, wait = 4;   // starting up always stumbles, and doesn't count; nor does starting again after a rest
    this.dropouts ??= { count: 0, seconds: 0 };
    const timer = setInterval(() => {
      if (one.ctx.state !== "running") { wait = 4; was = null; return; }
      if (wait-- > 0) return;
      const is = { n: stats.underrunEvents, s: stats.underrunDuration }, more = was ? is.s - was.s : 0;
      if (was) this.dropouts = { count: this.dropouts.count + is.n - was.n, seconds: this.dropouts.seconds + more };
      was = is; if (more > 0.001) this.onDropout?.(more);
    }, 1000);
    one.stop = () => clearInterval(timer);
  }
}
