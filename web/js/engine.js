// The instrument. Live playing runs in synthkit's own AudioWorklet, unchanged.
// Ideas are rendered from their notes in a worker (engine/render.js), so
// keeping one never touches the sound being played.

export class Engine {
  constructor(base) {
    this.base = base;
    this.ctx = this.node = null;
    this.onMeter = this.onError = null;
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
      this.worker = new Worker(`${this.base}/render.js`);
      this.worker.onmessage = (e) => { const j = this.jobs.get(e.data.id); this.jobs.delete(e.data.id); if (j) e.data.error ? j.reject(new Error(e.data.error)) : j.resolve(e.data); };
      this.worker.onerror = (e) => { for (const j of this.jobs.values()) j.reject(new Error(e.message || "The renderer stopped")); this.jobs.clear(); };
      const copy = bytes.slice();
      this.worker.postMessage({ wasm: copy.buffer }, [copy.buffer]);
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
  start(patch) {
    if (!this.ctx) this.ctx = new AudioContext({ latencyHint: "interactive" });
    if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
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
    })());
  }
  get running() { return !!this.node && this.ctx.state === "running"; }
  midi(b) { this.node?.port.postMessage({ t: "midi", d: b }); }
  setPatch(patch) { this.node?.port.postMessage({ t: "patch", json: JSON.stringify(patch) }); }
  allOff() { this.node?.port.postMessage({ t: "allOff" }); }
  setVolume(v) { this.volume = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03); }

  // { events, seconds } played with a patch → { left, right, sampleRate }.
  async render(part, patch) {
    await this.load();
    const id = this.nextJob++;
    return new Promise((resolve, reject) => {
      this.jobs.set(id, { resolve, reject });
      this.worker.postMessage({ id, events: part.events, seconds: part.seconds, patch: JSON.stringify(patch), sampleRate: this.ctx?.sampleRate || 48000 });
    });
  }

  // Plays a rendered idea. onEnd is called when it finishes, not when stopped.
  playBuffer({ left, right, sampleRate }, onEnd) {
    const buf = this.ctx.createBuffer(2, left.length, sampleRate);
    buf.copyToChannel(left, 0); buf.copyToChannel(right, 1);
    const src = new AudioBufferSourceNode(this.ctx, { buffer: buf }), g = new GainNode(this.ctx, { gain: 1 });
    src.connect(g).connect(this.out);
    const t0 = this.ctx.currentTime + 0.03;
    src.start(t0);
    let live = true;
    src.onended = () => { if (live) { live = false; onEnd?.(); } };
    return {
      time: () => this.ctx.currentTime - t0,
      stop: () => { if (!live) return; live = false; g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04); src.stop(this.ctx.currentTime + 0.3); },
    };
  }
}
