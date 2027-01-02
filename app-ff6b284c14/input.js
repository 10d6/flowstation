// Everything that can play: MIDI keyboards, the computer keyboard (synthkit's
// layout: A W S E D F ... play, Z/X octave, C/V velocity, B/N/M pedals) and
// touching the water (which isn't connected for now: see main.js). All of it becomes MIDI bytes for play(bytes, { at }).

const KEYS = { KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17 };
const PEDALS = { KeyB: 67, KeyN: 66, KeyM: 64 };
const FEET = { 64: "Sustain", 66: "Sostenuto", 67: "Soft" };
const typing = (t) => t && ((t.tagName === "INPUT" && !["range", "button"].includes(t.type)) || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);

export class Input {
  constructor({ play, keep, note }) {
    Object.assign(this, { play, keep, say: note });
    this.octave = 60; this.velocity = 84;
    this.down = new Map();      // key code -> note
    this.touches = new Map();   // pointer id -> note
    this.keepBy = null;         // the MIDI message that does what Enter does: { type: 0x90 | 0xb0, n }
    this.learning = null;
    this.keepHeld = false;
    this.latch = false;         // a pedal stays down until it's pressed again
    this.feet = new Map(); this.held = new Map();   // pedal -> is the foot on it; -> what holds it down
    this.midi = { state: "off", names: [] };
    this.onMidi = null;
  }

  // A pedal's own message, or what latching makes of it.
  pedal(b, how) {
    const n = b[1];
    if (!this.latch || !(n in FEET)) return this.play(b, how);
    const down = b[2] >= 64, was = this.feet.get(n);
    this.feet.set(n, down);
    if (!down || was) return;
    if (this.held.delete(n)) { this.play([b[0], n, 0], how); this.say(`${FEET[n]} pedal up`); } else { this.held.set(n, b[0]); this.play([b[0], n, 127], how); this.say(`${FEET[n]} pedal held`); }
  }
  setLatch(on) { this.latch = on; for (const [n, st] of this.held) this.play([st, n, 0]); this.held.clear(); this.feet.clear(); }

  keyboard(isOpen) {
    addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || !isOpen()) return;
      if (e.code === "Enter" && e.target === document.body) { e.preventDefault(); if (!e.repeat) this.keep(); return; }
      if (e.code in KEYS) {
        e.preventDefault();
        if (e.repeat || this.down.has(e.code)) return;
        const n = this.octave + KEYS[e.code];
        if (n > 127) return;
        this.down.set(e.code, n);
        this.play([0x90, n, Math.max(1, Math.min(127, this.velocity + Math.round((Math.random() - 0.5) * 10)))]);
      } else if (e.code in PEDALS) { if (!e.repeat) this.pedal([0xb0, PEDALS[e.code], 127]); }
      else if (e.code === "KeyZ" || e.code === "KeyX") { this.octave = Math.max(24, Math.min(96, this.octave + (e.code === "KeyZ" ? -12 : 12))); this.say(`Keys start at C${this.octave / 12 - 1}`); }
      else if (e.code === "KeyC" || e.code === "KeyV") { this.velocity = Math.max(12, Math.min(124, this.velocity + (e.code === "KeyC" ? -14 : 14))); this.say(this.velocity < 45 ? "Softly" : this.velocity < 95 ? "Medium touch" : "Firmly"); }
    });
    addEventListener("keyup", (e) => {
      if (this.down.has(e.code)) { this.play([0x80, this.down.get(e.code), 64]); this.down.delete(e.code); }
      else if (e.code in PEDALS && isOpen() && !typing(e.target)) this.pedal([0xb0, PEDALS[e.code], 0]);
    });
    addEventListener("blur", () => { for (const n of this.down.values()) this.play([0x80, n, 64]); this.down.clear(); for (const c of Object.values(PEDALS)) if (isOpen()) this.pedal([0xb0, c, 0]); });
  }

  // The water plays a pentatonic scale, low to high from left to right; nearer is louder.
  // reach(): how far up the view it goes, 0 to 1.
  water(el, isOpen, reach = () => 0.47) {
    const SCALE = [0, 2, 4, 7, 9], lo = 43, steps = 22;
    const at = (e) => { const b = el.getBoundingClientRect(); return { x: (e.clientX - b.left) / b.width, y: 1 - (e.clientY - b.top) / b.height }; };
    const noteAt = (p) => { const i = Math.max(0, Math.min(steps, Math.round(p.x * steps))); return lo + 12 * Math.floor(i / 5) + SCALE[i % 5]; };
    const press = (id, p) => { const n = noteAt(p), v = Math.round(38 + 72 * Math.min(1, Math.max(0, (reach() - p.y) / (reach() - 0.02)))); this.touches.set(id, n); this.play([0x91, n, v], { at: p }); };
    const lift = (id) => { if (this.touches.has(id)) { this.play([0x81, this.touches.get(id), 64]); this.touches.delete(id); } };
    el.addEventListener("pointerdown", (e) => { const p = at(e); if (!isOpen() || p.y > reach() || e.button) return; el.setPointerCapture(e.pointerId); press(e.pointerId, p); });
    // Sliding plays the notes passed over.
    el.addEventListener("pointermove", (e) => { if (!this.touches.has(e.pointerId)) return; const p = at(e); if (p.y < reach() && noteAt(p) !== this.touches.get(e.pointerId)) { lift(e.pointerId); press(e.pointerId, p); } });
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(t, (e) => lift(e.pointerId));
  }

  async connect() {
    const set = (state, names = []) => { this.midi = { state, names }; this.onMidi?.(this.midi); };
    if (!navigator.requestMIDIAccess) return set("unsupported");
    try { this.access = await navigator.requestMIDIAccess({ sysex: false }); } catch { return set("blocked"); }
    const refresh = () => {
      const inputs = [...this.access.inputs.values()].filter((i) => i.state !== "disconnected");
      for (const i of inputs) i.onmidimessage = (e) => this.message(e.data, e.timeStamp);
      set(inputs.length ? "on" : "none", inputs.map((i) => i.name || "MIDI keyboard"));
    };
    this.access.onstatechange = refresh;
    refresh();
  }

  message(d, time) {
    if (!d || d[0] >= 0xf0) return;
    let type = d[0] & 0xf0; const n = d[1], on = d[2] > 0;
    if (type === 0x80 || type === 0x90) type = 0x90;
    const pressed = (d[0] & 0xf0) !== 0x80 && on;
    if (this.learning && (type === 0x90 || type === 0xb0) && pressed) {
      const fn = this.learning; this.learning = null; this.keepBy = { type, n }; this.keepHeld = true; fn(this.keepBy); return;
    }
    if (this.keepBy && this.keepBy.type === type && this.keepBy.n === n) {   // that key or pedal doesn't sound
      if (pressed && !this.keepHeld) this.keep();
      this.keepHeld = pressed;
      return;
    }
    const b = [d[0], d[1] | 0, d[2] | 0];
    if ((d[0] & 0xf0) === 0xb0) this.pedal(b, { time }); else this.play(b, { time });
  }
}
export const keepName = (k) => (!k ? "Enter" : k.type === 0xb0 ? ({ 64: "Sustain pedal", 66: "Sostenuto pedal", 67: "Soft pedal" }[k.n] || `Controller ${k.n}`) : `${["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][k.n % 12]}${Math.floor(k.n / 12) - 1}`);
