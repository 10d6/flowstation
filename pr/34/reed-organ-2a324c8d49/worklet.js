// Shared by the page and the AudioWorklet: a minimal WASI shim and helpers
// for passing strings to and from the synth's WebAssembly module.
// (TextEncoder/TextDecoder aren't available inside AudioWorklets.)

function skUtf8Encode(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.codePointAt(i);
    if (c > 0xffff) i++;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

function skUtf8Decode(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i++];
    let c;
    if (b < 0x80) c = b;
    else if (b < 0xe0) c = ((b & 31) << 6) | (bytes[i++] & 63);
    else if (b < 0xf0) c = ((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    else c = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    s += String.fromCodePoint(c);
  }
  return s;
}

function skBase64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Imports for the module. `log` receives text the synth prints (errors).
function skImports(getMemory, log) {
  const ENOSYS = 52, EBADF = 8;
  const view = () => new DataView(getMemory().buffer);
  const bytes = (ptr, len) => new Uint8Array(getMemory().buffer, ptr, len);
  const wasi = {
    fd_write(fd, iovs, iovsLen, nwritten) {
      const dv = view();
      let total = 0, text = "";
      for (let i = 0; i < iovsLen; i++) {
        const p = dv.getUint32(iovs + i * 8, true), n = dv.getUint32(iovs + i * 8 + 4, true);
        text += skUtf8Decode(bytes(p, n));
        total += n;
      }
      dv.setUint32(nwritten, total, true);
      if (text.trim()) log(text.trim());
      return 0;
    },
    proc_exit(code) { throw new Error("synth stopped (exit " + code + ")"); },
    environ_sizes_get(c, s) { const dv = view(); dv.setUint32(c, 0, true); dv.setUint32(s, 0, true); return 0; },
    environ_get() { return 0; },
    args_sizes_get(c, s) { const dv = view(); dv.setUint32(c, 0, true); dv.setUint32(s, 0, true); return 0; },
    args_get() { return 0; },
    clock_time_get(id, precision, out) { view().setBigUint64(out, BigInt(Date.now()) * 1000000n, true); return 0; },
    random_get(buf, len) { const b = bytes(buf, len); for (let i = 0; i < len; i++) b[i] = (Math.random() * 256) | 0; return 0; },
    fd_prestat_get() { return EBADF; },
    fd_close() { return EBADF; },
    fd_fdstat_get() { return EBADF; },
    fd_seek() { return EBADF; },
    fd_read() { return EBADF; },
  };
  return {
    wasi_snapshot_preview1: new Proxy(wasi, { get: (t, k) => t[k] || (() => ENOSYS) }),
    env: {
      sk_log(ptr, len) { log(skUtf8Decode(bytes(ptr, len))); },
    },
  };
}

// Thin wrapper over an instantiated synth module.
class SkWasm {
  constructor(instance) {
    this.x = instance.exports;
    if (this.x._initialize) this.x._initialize();
    this.x.sk_init();
  }
  get memory() { return this.x.memory; }
  // Read a NUL-terminated UTF-8 string.
  str(ptr) {
    const m = new Uint8Array(this.x.memory.buffer);
    let end = ptr;
    while (m[end] !== 0) end++;
    return skUtf8Decode(m.subarray(ptr, end));
  }
  // Call fn with pointers to NUL-terminated copies of each string argument.
  withStrings(strings, fn) {
    const ptrs = strings.map((s) => {
      const enc = skUtf8Encode(String(s));
      const p = this.x.sk_alloc(enc.length + 1);
      const m = new Uint8Array(this.x.memory.buffer);
      m.set(enc, p);
      m[p + enc.length] = 0;
      return p;
    });
    try { return fn(...ptrs); } finally { ptrs.forEach((p) => this.x.sk_free(p)); }
  }
  json(ptr) { return JSON.parse(this.str(ptr)); }
}

// Recording, on the audio thread (PAGE.md §9, "Recording"). The synth's
// processor hands this every MIDI message it applies and every block it
// renders; while a take runs it passes both to the page (js/recorder.js),
// stamped with the same frame count, so the WAV and the MIDI file line up to
// the sample. Between takes it only keeps track of what's held (keys, pedals,
// wheels), so a take that starts mid-phrase knows what was already down.
//
// To the page, as { t: "rec", k, … }:
//   start  frame, transport, held: [bytes…]
//   chunk  frame, audio (interleaved stereo), events: [[frame, bytes]…],
//          tempo: [{ frame, bpm, num, den, playing, beat }…]
//   stop   frame: the notes end here; the tail is still being recorded
//   end    frame: nothing more comes
const REC_CHUNK = 4096;         // frames per message
const REC_QUIET = 0.0003;       // about -70 dB: the tail has faded…
const REC_QUIET_SECONDS = 0.5;  // …once it has been this quiet for this long
const REC_TAIL_SECONDS = 10;    // the longest tail

class SkRecorderTap {
  constructor(post, sampleRate) {
    this.post = post;
    this.sr = sampleRate;
    this.state = "idle";       // idle, recording, tail
    this.held = new Map();     // channel << 7 | note -> velocity
    this.cc = new Map();       // channel << 7 | controller -> value
    this.bend = new Map();     // channel -> [lsb, msb]
    this.touch = new Map();    // channel -> channel pressure
    this.wants = [];           // requests from the page, applied at the next block
  }

  // From the page: "start", "stop" (keep the tail) or "end" (now).
  request(cmd) { this.wants.push(cmd); }

  // A MIDI message the engine gets at `frame`.
  midi(frame, d) {
    const st = d[0] & 0xf0, ch = d[0] & 15, key = (ch << 7) | (d[1] & 127);
    if (st === 0x90 && d[2] > 0) {
      if (this.state === "tail") this.end(frame);   // a new phrase isn't this take's tail
      this.held.set(key, d[2]);
    } else if (st === 0x80 || st === 0x90) this.held.delete(key);
    else if (st === 0xb0) {
      if (d[1] === 120 || d[1] === 123) this.letGo(frame, ch);
      else if (d[1] === 121) {   // reset all controllers
        for (const k of [...this.cc.keys()]) if (k >> 7 === ch) this.cc.delete(k);
        this.bend.delete(ch);
        this.touch.delete(ch);
      }
      else if (d[1] < 120) this.cc.set(key, d[2]);
    } else if (st === 0xe0) this.bend.set(ch, [d[1], d[2]]);
    else if (st === 0xd0) this.touch.set(ch, d[1]);
    this.event(frame, [d[0], d[1] | 0, d[2] | 0]);
  }
  event(frame, bytes) { if (this.state === "recording") this.events.push([frame, bytes]); }

  // All notes off on a channel (undefined: every one): as note-offs, since a
  // DAW may not act on the controller in a MIDI file.
  letGo(frame, channel) {
    for (const key of [...this.held.keys()]) {
      if (channel !== undefined && key >> 7 !== channel) continue;
      this.held.delete(key);
      this.event(frame, [0x80 | (key >> 7), key & 127, 64]);
    }
  }
  // Stop all sound: the pedals come up too.
  panic(frame) {
    this.letGo(frame);
    this.pedalsUp(frame);
  }
  pedalsUp(frame) {
    for (const [key, v] of this.cc) {
      const n = key & 127;
      if (n < 64 || n > 69 || n === 65 || n === 68 || !v) continue;   // sustain, sostenuto, soft, hold 2
      this.cc.set(key, 0);
      this.event(frame, [0xb0 | (key >> 7), n, 0]);
    }
  }

  // What's held now, as messages: controllers first, so a held note finds its pedal down.
  snapshot() {
    const out = [];
    for (const [key, v] of this.cc) out.push([0xb0 | (key >> 7), key & 127, v]);
    for (const [ch, [a, b]] of this.bend) out.push([0xe0 | ch, a, b]);
    for (const [ch, v] of this.touch) out.push([0xd0 | ch, v, 0]);
    for (const [key, v] of this.held) out.push([0x90 | (key >> 7), key & 127, v]);
    return out;
  }

  // Before a block: `tr` is the transport it will play with. (Any MIDI for
  // the block comes after this, so a take holds every note from its start.)
  before(frame, tr) {
    while (this.wants.length) this.act(this.wants.shift(), frame, tr);
    if (this.state !== "recording") return;
    const o = this.tr;
    if (o.bpm !== tr.bpm || o.num !== tr.num || o.den !== tr.den || o.playing !== tr.playing) {
      this.tr = { ...tr };
      this.tempo.push({ frame, ...tr });
    }
  }
  act(want, frame, tr) {
    if (want === "start" && this.state === "idle") {
      this.state = "recording";
      this.audio = new Float32Array(REC_CHUNK * 2);
      this.fill = 0;
      this.chunkFrame = frame;
      this.events = [];
      this.tempo = [];
      this.tr = { ...tr };
      this.post({ t: "rec", k: "start", frame, transport: { ...tr }, held: this.snapshot() });
    } else if (want === "stop" && this.state === "recording") {
      this.flush();
      this.state = "tail";
      this.quiet = 0;
      this.tailEnd = frame + Math.round(REC_TAIL_SECONDS * this.sr);
      this.post({ t: "rec", k: "stop", frame });
    } else if (want === "end" && this.state !== "idle") this.end(frame);
  }

  // After a block: what it rendered, without the metronome.
  after(frame, L, R, n) {
    if (this.state === "idle") return;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const l = L[i], r = R[i];
      this.audio[this.fill * 2] = l;
      this.audio[this.fill * 2 + 1] = r;
      const a = Math.max(Math.abs(l), Math.abs(r));
      if (a > peak) peak = a;
      if (++this.fill === REC_CHUNK) { this.flush(); this.chunkFrame = frame + i + 1; }
    }
    if (this.state !== "tail") return;
    this.quiet = peak < REC_QUIET ? this.quiet + n : 0;
    if (this.quiet >= REC_QUIET_SECONDS * this.sr || frame + n >= this.tailEnd) this.end(frame + n);
  }

  flush() {
    if (!this.fill && !this.events.length && !this.tempo.length) return;
    const audio = this.fill === REC_CHUNK ? this.audio : this.audio.slice(0, this.fill * 2);
    this.post({ t: "rec", k: "chunk", frame: this.chunkFrame, audio, events: this.events, tempo: this.tempo }, [audio.buffer]);
    this.audio = new Float32Array(REC_CHUNK * 2);
    this.chunkFrame += this.fill;
    this.fill = 0;
    this.events = [];
    this.tempo = [];
  }
  end(frame) {
    this.flush();
    this.state = "idle";
    this.audio = null;
    this.post({ t: "rec", k: "end", frame });
  }
}

// AudioWorklet processor: runs the synth. Receives MIDI, parameter changes and
// patches from the page; sends back meters and a scope trace.
const SCOPE = 1024;

class SynthkitProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = options.processorOptions || {};
    this.log = (m) => this.port.postMessage({ t: "log", msg: m });
    let memory = null;
    const mod = new WebAssembly.Module(o.wasm);
    const inst = new WebAssembly.Instance(mod, skImports(() => memory, this.log));
    memory = inst.exports.memory;
    this.w = new SkWasm(inst);
    this.x = this.w.x;
    // Load the sound before prepare, so parameters start at their values
    // instead of gliding there from the defaults.
    // (The patch includes the mod matrix and shapes.)
    if (o.multi) this.w.withStrings([o.multi], (p) => this.x.sk_multi_load(p));
    else if (o.patch) this.w.withStrings([o.patch], (p) => this.x.sk_load_patch(p));
    for (const [id, json] of Object.entries(o.custom || {})) this.w.withStrings([id, json], (a, b) => this.x.sk_set_custom(a, b));
    this.part = this.x.sk_select_part(o.part || 0);   // the part edits go to (a multi's selected part)
    this.block = 128;
    this.click = !!o.separateClick;   // the metronome on its own output, so a recording leaves it out
    this.x.sk_separate_click(this.click ? 1 : 0);
    this.x.sk_prepare(sampleRate, this.block);
    // The metronome (API.md §7), for offline renders; live, the page sends it.
    const mt = o.metronome;
    if (mt) this.x.sk_set_metronome(mt.on === false ? 0 : 1, mt.sound | 0, Number.isFinite(mt.volume) ? mt.volume : -6, mt.accent === false ? 0 : 1);
    this.meterCount = this.x.sk_mod_meter_count();
    this.clockCorr = 0;  // beats still to absorb when following MIDI clock

    const tr = o.transport || {};
    this.bpm = tr.bpm || 120;
    this.playing = !!tr.playing;
    this.num = tr.num || 4;
    this.den = tr.den || 4;
    this.beat = 0;
    this.source = tr.source === "midi" ? 1 : 0;   // the page's tempo controls, or MIDI clock

    this.queue = [];                   // live MIDI: [status, d1, d2]
    this.schedule = o.schedule || [];  // offline renders: {sample, d | m | b}
    this.si = 0;
    this.pos = 0;
    this.scope = new Float32Array(SCOPE);
    this.scopePos = 0;
    this.peak = 0;
    this.meterEvery = Math.round(sampleRate / 30);
    this.sinceMeter = 0;
    this.meters = o.meters !== false;
    this.tap = new SkRecorderTap((m, move) => this.port.postMessage(m, move), sampleRate);   // recorder-worklet.js
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  onMessage(m) {
    const x = this.x;
    // Edits say which part they're for.
    if (m.p !== undefined && m.p !== this.part) this.part = x.sk_select_part(m.p);
    switch (m.t) {
      case "select": break;
      case "layout": this.w.withStrings([m.json], (p) => x.sk_set_multi_layout(p)); break;
      case "multi": this.w.withStrings([m.json], (p) => x.sk_multi_load(p)); this.part = x.sk_select_part(this.part); break;
      case "midi": this.queue.push(m.d); break;
      case "param": x.sk_set_param(m.i, m.v); break;
      case "name": this.w.withStrings([m.name], (p) => x.sk_set_name(p)); break;
      case "patch": this.w.withStrings([m.json], (p) => x.sk_load_patch(p)); break;
      case "custom": this.w.withStrings([m.id, m.json], (a, b) => x.sk_set_custom(a, b)); break;
      case "mod": this.w.withStrings([m.json], (p) => x.sk_set_mod(p)); break;
      case "shapes": this.w.withStrings([m.json], (p) => x.sk_set_shapes(p)); break;
      case "clock": {
        // Follow external MIDI clock: big differences are jumps, small ones
        // are absorbed gradually so the engine never sees a false jump.
        this.bpm = m.bpm;
        this.source = 1;
        if (m.playing && !this.playing) { this.beat = m.beat; this.clockCorr = 0; }
        this.playing = m.playing;
        const err = m.beat - this.beat;
        if (Math.abs(err) > 0.5) { this.beat = m.beat; this.clockCorr = 0; } else this.clockCorr = err;
        break;
      }
      case "transport":
        if (m.playing && !this.playing) this.beat = 0;  // start from the top
        this.bpm = m.bpm; this.playing = m.playing; this.num = m.num; this.den = m.den;
        this.source = m.source === "midi" ? 1 : 0;
        break;
      case "msg": {
        // For `to` (a part, or -1: every part in use), else the part it says (p).
        const v = m.v || [];
        x.sk_message_to(m.to !== undefined ? m.to : this.part, m.i, Math.min(4, v.length), v[0] || 0, v[1] || 0, v[2] || 0, v[3] || 0);
        break;
      }
      case "allOff": x.sk_all_notes_off(); this.tap.letGo(this.pos); break;
      case "panic": x.sk_panic(); this.tap.panic(this.pos); break;
      case "rec": this.tap.request(m.cmd); break;
      case "fxBypass": x.sk_set_fx_bypass(m.on ? 1 : 0); break;
      case "metronome": x.sk_set_metronome(m.on ? 1 : 0, m.sound | 0, +m.volume || 0, m.accent ? 1 : 0); break;
      // Recording automation (API.md §4b).
      case "autoArm": x.sk_auto_arm(m.layer | 0, +m.low || 0, +m.mid || 0, +m.high || 0, +m.modLow || 0, +m.step || 0); break;
      case "autoTouch": x.sk_auto_touch(+m.v || 0, m.on ? 1 : 0); break;
      case "autoWritten": x.sk_auto_written(); break;
      // Diagnostics (API.md §10a): between blocks, so the engine is idle.
      case "diag": this.port.postMessage({ t: "diag", id: m.id, json: this.w.str(x.sk_diagnostics()) }); break;
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const L = out[0], R = out[1] || out[0];
    const n = L.length;
    const x = this.x;
    const sched = this.schedule;
    const click = this.click && outputs[1] && outputs[1].length > 1 ? outputs[1] : null;
    this.tap.before(this.pos, { bpm: this.bpm, num: this.num, den: this.den, playing: this.playing, beat: this.beat });
    for (const d of this.queue) { this.tap.midi(this.pos, d); x.sk_midi(0, d[0], d[1] | 0, d[2] | 0); }
    this.queue.length = 0;
    // Offline renders may schedule messages ({sample, m: [index, values]})
    // and the FX bypass ({sample, b}); the block is split at each, as the
    // native render tool does, so the two agree sample for sample.
    const between = (e) => e.m !== undefined || e.b !== undefined;
    let done = 0;
    while (done < n) {
      const at = this.pos + done;
      while (this.si < sched.length && between(sched[this.si]) && sched[this.si].sample <= at) {
        const ev = sched[this.si++];
        if (ev.b !== undefined) { x.sk_set_fx_bypass(ev.b ? 1 : 0); continue; }
        const [i, v = []] = ev.m;
        x.sk_message(i, Math.min(4, v.length), v[0] || 0, v[1] || 0, v[2] || 0, v[3] || 0);
      }
      let end = n;
      for (let k = this.si; k < sched.length && sched[k].sample < this.pos + n; k++)
        if (between(sched[k])) { end = Math.min(end, sched[k].sample - this.pos); break; }
      if (end <= done) end = n;   // never stall
      while (this.si < sched.length && !between(sched[this.si]) && sched[this.si].sample < this.pos + end) {
        const ev = sched[this.si++];
        x.sk_midi(Math.max(0, ev.sample - at), ev.d[0], ev.d[1] | 0, ev.d[2] | 0);
      }
      const len = end - done;
      x.sk_process(len, this.bpm, this.playing ? 1 : 0, this.beat, this.num, this.den, this.source);
      // Views must be re-created if the module's memory grew.
      const buf = this.x.memory.buffer;
      L.set(new Float32Array(buf, x.sk_left(), len), done);
      if (R !== L) R.set(new Float32Array(buf, x.sk_right(), len), done);
      if (click) {
        click[0].set(new Float32Array(buf, x.sk_click_left(), len), done);
        click[1].set(new Float32Array(buf, x.sk_click_right(), len), done);
      }
      if (this.playing) {
        this.beat += (len / sampleRate) * (this.bpm / 60);
        if (this.clockCorr !== 0) {
          const step = this.clockCorr * Math.min(1, len / (sampleRate * 0.2));
          this.beat += step;
          this.clockCorr -= step;
          if (Math.abs(this.clockCorr) < 1e-6) this.clockCorr = 0;
        }
      }
      done = end;
    }
    this.tap.after(this.pos, L, R, n);
    this.pos += n;
    const l = L, r = R;

    // Parameters the engine moved (mapped MIDI controllers, ctx.setParam):
    // the page's copy follows (API.md §3).
    const nc = x.sk_take_param_changes();
    if (nc) {
      const ids = new Int32Array(this.x.memory.buffer, x.sk_param_change_buffer(), nc);
      const seen = new Set(), changes = [];
      // part << 20 | index (part 0 is the plain index)
      for (const id of ids) if (!seen.has(id)) { seen.add(id); changes.push([id & 0xfffff, x.sk_get_param_of(id >> 20, id & 0xfffff), id >> 20]); }
      this.port.postMessage({ t: "params", changes });
    }

    // Messages the synth posted for the page (API.md §9b).
    const nm = x.sk_take_messages();
    if (nm) {
      // Every part's, each as [index, values, part] (API.md §9b).
      const mb = new Float32Array(this.x.memory.buffer, x.sk_message_buffer(), nm * 7);
      const list = [];
      for (let k = 0; k < nm; k++) list.push([mb[k * 7 + 1], Array.from(mb.subarray(k * 7 + 3, k * 7 + 3 + mb[k * 7 + 2])), mb[k * 7]]);
      this.port.postMessage({ t: "msgs", list });
    }

    // What a hand did to the automation curve being recorded.
    const na = x.sk_auto_moves();
    if (na) {
      const mb = new Float32Array(this.x.memory.buffer, x.sk_auto_moves_buffer(), na * 6), list = [];
      for (let k = 0; k < na; k++) list.push(Array.from(mb.subarray(k * 6, k * 6 + 6)));
      this.port.postMessage({ t: "autoMoves", list });
    }

    if (!this.meters) return true;
    for (let i = 0; i < n; i++) {
      const v = 0.5 * (l[i] + r[i]);
      this.scope[this.scopePos] = v;
      this.scopePos = (this.scopePos + 1) % SCOPE;
      const a = Math.max(Math.abs(l[i]), Math.abs(r[i]));
      if (a > this.peak) this.peak = a;
    }
    this.sinceMeter += n;
    if (this.sinceMeter >= this.meterEvery) {
      this.sinceMeter = 0;
      const st = new Float32Array(this.x.memory.buffer, x.sk_stats(), 5);
      // Each voice's peak (a multi's parts), and the mix's before the limiter: the page's clip lights.
      const parts = x.sk_part_peaks ? new Float32Array(this.x.memory.buffer, x.sk_part_peaks(), 8).slice() : new Float32Array(8);
      const clip = st[2] > 0;
      const trace = new Float32Array(SCOPE);
      for (let i = 0; i < SCOPE; i++) trace[i] = this.scope[(this.scopePos + i) % SCOPE];
      // The keys down and the voices playing them: [key, bits, …] (API.md §5b).
      const keys = [];
      if (x.sk_key_parts) new Uint8Array(this.x.memory.buffer, x.sk_key_parts(), 128).forEach((bits, n) => { if (bits) keys.push(n, bits); });
      const mod = new Float32Array(this.meterCount);
      if (this.meterCount) mod.set(new Float32Array(this.x.memory.buffer, x.sk_mod_meters(), this.meterCount));
      this.port.postMessage({ t: "meter", voices: st[0], limiterDb: st[1], peak: this.peak, clip, parts, keys, beat: this.beat, playing: this.playing, bpm: this.bpm, sampleRate, scope: trace, mod }, [trace.buffer, mod.buffer, parts.buffer]);
      this.peak = 0;
    }
    return true;
  }
}

registerProcessor("synthkit", SynthkitProcessor);
