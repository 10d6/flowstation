// The instrument. Live playing runs in synthkit's own AudioWorklet, unchanged.
// Only notes are kept: an idea is played back through the same piano, and
// rendered to audio (in a worker, engine/render.js) when it's saved.

export class Engine {
  constructor(base) {
    this.base = base;
    this.ctx = this.node = null;
    this.onMeter = this.onError = this.onDropout = null;
    this.steady = false;   // a bigger buffer: safer sound, a little more delay
    this.patch = this.lent = null;
    this.dropouts = null;
    this.jobs = new Map();
    this.nextJob = 1;
    this.volume = 0.9;
  }

  // Fetches the instrument; progress(0..1) as it arrives.
  load(progress = () => {}) {
    return (this.loading ??= (async () => {
      const [info, bytes] = await Promise.all([
        fetch(`${this.base}/piano.json`).then((r) => { if (!r.ok) throw new Error(`piano.json: ${r.status}`); return r.json(); }),
        this.fetchWasm(progress),
      ]);
      this.info = info;
      this.wasm = bytes;
    })());
  }
  async fetchWasm(progress) {
    const r = await fetch(`${this.base}/piano.wasm`);
    if (!r.ok) throw new Error(`piano.wasm: ${r.status}`);
    const total = this.wasmSize || 17.8e6, parts = [];
    let n = 0;
    for (const reader = r.body.getReader(); ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); n += value.length; progress(Math.min(1, n / total));
    }
    const out = new Uint8Array(n);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  // Call (first) from a click or key press: browsers don't start sound otherwise.
  // The context is made at once, inside the gesture; the instrument may still be loading.
  wake() {
    this.ctx ??= new AudioContext({ latencyHint: this.steady ? 0.04 : "interactive" });
    if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
  }
  start(patch) {
    this.patch = patch;
    this.wake();
    return (this.starting ??= (async () => {
      await this.load();
      await this.ctx.audioWorklet.addModule(`${this.base}/worklet.js`);
      const wasm = this.wasm;
      this.wasm = null;
      this.node = new AudioWorkletNode(this.ctx, "synthkit", {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
        processorOptions: { wasm: wasm.buffer, patch: JSON.stringify(patch), transport: { bpm: 120, playing: false } },
      });
      // The audio thread prepares the piano before it plays anything, which can
      // take a second or two. Its first meter reading says it's really running.
      let running;
      const ready = new Promise((r) => { running = r; });
      this.node.port.onmessage = (e) => {
        if (e.data.t === "meter") { running(); this.onMeter?.(e.data); }
        else if (e.data.t === "log") { console.error("[piano]", e.data.msg); this.onError?.(e.data.msg); }
      };
      this.node.onprocessorerror = () => this.onError?.("The piano stopped. Reload the page to restart it; kept ideas are safe.");
      this.out = new GainNode(this.ctx, { gain: this.volume });
      this.node.connect(this.out).connect(this.ctx.destination);
      let timer;
      await Promise.race([ready, new Promise((_, no) => { timer = setTimeout(() => no(new Error("No sound from this device. Check its audio output, then reload.")), 25000); })]);
      clearTimeout(timer);
      this.watch();
    })());
  }
  get running() { return !!this.node && this.ctx.state === "running"; }
  midi(b) { this.node?.port.postMessage({ t: "midi", d: b }); }
  allOff() { this.node?.port.postMessage({ t: "allOff" }); }
  setVolume(v) { this.volume = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03); }

  // An idea may have been played with another sound. It's borrowed for as long
  // as the idea plays, then the player's own comes back.
  setPatch(patch) { this.patch = patch; this.lent = null; this.sendPatch(patch); }
  sendPatch(patch) { this.node?.port.postMessage({ t: "patch", json: JSON.stringify(patch) }); }
  borrow(patch) { const same = (a, b) => JSON.stringify(a) === JSON.stringify(b); if (!same(patch, this.lent || this.patch)) this.sendPatch(patch); this.lent = same(patch, this.patch) ? null : patch; }
  giveBack() { if (this.lent) { this.lent = null; this.sendPatch(this.patch); } }

  // Calls fn every few milliseconds, whatever the page is busy painting; null stops. who: each has one.
  ticking(who, fn) {
    this.ticks ??= new Map();
    if (fn) this.ticks.set(who, fn); else this.ticks.delete(who);
    if (!this.clock) { if (!fn) return; this.clock = new Worker(`${this.base}/tick.js`); this.clock.onmessage = () => { for (const f of [...this.ticks.values()]) f(); }; }
    this.clock.postMessage(this.ticks.size > 0);
  }

  // Pianos for playing back: what's played over an idea then can't cut its notes
  // off, and may have another sound. Each takes 350 MB and a twentieth of a
  // processor even when silent, so there are never more than two, made when
  // first needed. Making one stops the audio thread for half a second, so that's
  // done as an idea is opened, while nobody's playing.
  second(patches) {
    this.others ??= [];
    const want = patches.slice(0, 2);
    return (this.making = (this.making || Promise.resolve()).then(async () => { while (this.others.length < want.length) this.others.push(await this.another(want[this.others.length])); }).catch((err) => { console.info(err.message); }));
  }
  get other() { return this.others?.[0]; }
  async another(patch) {
    const r = await fetch(`${this.base}/piano.wasm`);
    if (!r.ok) throw new Error(`piano.wasm: ${r.status}`);
    const bytes = await r.arrayBuffer();
    this.excused = 5;
    const node = new AudioWorkletNode(this.ctx, "synthkit", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { wasm: bytes, patch: JSON.stringify(patch), transport: { bpm: 120, playing: false } } });
    await new Promise((yes, no) => { const t = setTimeout(() => no(new Error("Another piano didn't start")), 25000); node.onprocessorerror = () => { this.others = []; no(new Error("Another piano stopped")); }; node.port.onmessage = (e) => { if (e.data.t === "meter") { clearTimeout(t); yes(); } }; });
    node.connect(this.out);
    let now = JSON.stringify(patch);
    return { midi: (b) => node.port.postMessage({ t: "midi", d: b }), use: (p) => { const j = JSON.stringify(p); if (j !== now) { now = j; node.port.postMessage({ t: "patch", json: j }); } } };
  }

  // { events, seconds } played with a patch → { left, right, sampleRate }.
  // The renderer is a second piano, with all its memory, so it's only there
  // while something is being saved.
  render(part, patch) {
    const id = this.nextJob++;
    if (!this.worker) {
      const w = (this.worker = new Worker(`${this.base}/render.js`));
      w.onmessage = (e) => { const j = this.jobs.get(e.data.id); this.jobs.delete(e.data.id); this.rest(); if (j) e.data.error ? j.reject(new Error(e.data.error)) : j.resolve(e.data); };
      w.onerror = (e) => { for (const j of this.jobs.values()) j.reject(new Error(e.message || "The renderer stopped")); this.jobs.clear(); this.rest(); };
    }
    return new Promise((resolve, reject) => {
      this.jobs.set(id, { resolve, reject });
      this.worker.postMessage({ id, events: part.events, seconds: part.seconds, patch: JSON.stringify(patch), sampleRate: this.ctx?.sampleRate || 48000 });
    });
  }
  // hold: more is coming, one after another, so it's worth keeping until that's done.
  hold(on) { this.held = on; if (!on) this.rest(); }
  rest() { if (!this.jobs.size && !this.held) { this.worker?.terminate(); this.worker = null; } }

  // Dropouts, as Chrome counts them (AudioContext.playbackStats): the moments
  // the piano was late and the speakers got silence. null where there's no count.
  watch() {
    const stats = this.ctx.playbackStats;
    if (!stats) return;
    let from = null, wait = 4;   // starting up always stumbles, and doesn't count
    this.dropouts = { count: 0, seconds: 0 };
    setInterval(() => {
      if (wait-- > 0) return;
      // Getting the second piano ready isn't the picture's fault.
      if (this.excused > 0) { this.excused--; from = null; return; }
      from ??= { n: stats.underrunEvents - this.dropouts.count, s: stats.underrunDuration - this.dropouts.seconds };
      const count = stats.underrunEvents - from.n, seconds = stats.underrunDuration - from.s, more = seconds - this.dropouts.seconds;
      this.dropouts = { count, seconds };
      if (more > 0.001) this.onDropout?.(more);
    }, 1000);
  }
}
