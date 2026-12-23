// Kept ideas: the list, a card for each, and the strip where a start or an end
// can be moved. A card also shows a phrase that hasn't been kept yet.
import { h, time, store, download } from "./dom.js";
import { slice, keyOf, snapStart, snapEnd, onsets, reachBack } from "./phrases.js";
import { wavFile, midiFile } from "./files.js";

const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0;

export class Ideas {
  constructor({ engine, say, changed, playNote, stopNotes }) {
    Object.assign(this, { engine, say, changed, playNote, stopNotes });
    this.list = store.get("ideas", []);        // newest first
    this.sounds = new Map();                   // idea -> { key, promise } of its rendered sound
    this.playing = null;
  }

  save() { if (!store.set("ideas", this.list)) this.say("This browser's storage is full. Save your ideas as files.", 6000); }
  add(idea, lantern) {
    if (this.list.includes(idea)) return;
    const n = store.get("count", 0) + 1;
    store.set("count", n);
    Object.assign(idea, { id: `i${Date.now().toString(36)}${n}`, name: `Idea ${n}`, created: Date.now(), lantern });
    this.list.unshift(idea);
    this.touch(idea);
  }
  // An idea's start or end moved: remember it, and render it again once it settles.
  touch(idea) {
    if (this.list.includes(idea)) { this.save(); clearTimeout(this.warm); this.warm = setTimeout(() => this.sound(idea).catch(() => {}), 1200); }
    this.changed();
  }
  remove(idea) {
    if (this.playing?.idea === idea) this.stop();
    this.list = this.list.filter((i) => i !== idea);
    this.sounds.delete(idea);
    this.save(); this.changed();
  }

  sound(idea) {
    const key = `${idea.from}:${idea.to}`, had = this.sounds.get(idea);
    if (had?.key === key) return had.promise;
    const promise = this.engine.render(slice(idea), idea.sound.patch);
    this.sounds.set(idea, { key, promise });
    promise.catch(() => this.sounds.delete(idea));
    while (this.sounds.size > 6) this.sounds.delete(this.sounds.keys().next().value);
    return promise;
  }

  async play(idea) {
    this.stop();
    const p = (this.playing = { idea, events: slice(idea).events, at: 0, handle: null, down: new Set() });
    this.changed();
    try {
      const buf = await this.sound(idea);
      if (this.playing !== p) return;
      p.handle = this.engine.playBuffer(buf, () => { if (this.playing === p) this.stop(); });
      this.changed();
    } catch (err) { console.error(err); if (this.playing === p) this.stop(); this.say(`That couldn't be played back. ${err.message}`, 6000); }
  }
  stop() {
    const p = this.playing;
    if (!p) return;
    this.playing = null;
    p.handle?.stop();
    this.stopNotes();
    this.changed();
  }
  toggle(idea) { if (this.playing?.idea === idea) this.stop(); else this.play(idea); }
  // Every frame: the world hears the idea too.
  frame() {
    const p = this.playing;
    if (!p?.handle) return;
    const t = p.handle.time();
    for (; p.at < p.events.length && p.events[p.at][0] <= t; p.at++) this.playNote(p.events[p.at][1]);
    if (this.strip?.idea === p.idea) this.strip.head(p.idea.from + t);
  }

  fileName(idea) { const d = new Date(idea.created || Date.now()), z = (n) => String(n).padStart(2, "0"); return `${(idea.name || "Phrase").replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").trim() || "Idea"} ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; }
  async export(idea, kinds) {
    const name = this.fileName(idea);
    const make = {
      wav: async () => { const s = await this.sound(idea); return [wavFile(s.left, s.right, s.sampleRate), "audio/wav", `${name}.wav`]; },
      mid: () => [midiFile(slice(idea), idea.name || "Phrase"), "audio/midi", `${name}.mid`],
      sound: () => [JSON.stringify(idea.sound.patch, null, 2) + "\n", "application/json", `${name} - ${idea.sound.name}.json`],
    };
    try {
      if (kinds.includes("wav")) this.say("Rendering the audio…", 8000);
      // A little apart: some browsers drop downloads started at the same moment.
      for (const k of kinds) { download(...(await make[k]())); await new Promise((r) => setTimeout(r, 250)); }
      this.say(kinds.length > 1 ? "Saved the audio, the MIDI and the sound" : "Saved");
    } catch (err) { console.error(err); this.say(`Couldn't save it. ${err.message}`, 6000); }
  }

  // ---- the card -----------------------------------------------------------
  card(idea, { kept, onKeep, onRemove, withStrip }) {
    const on = this.playing?.idea === idea, loading = on && !this.playing.handle, s = slice(idea), key = keyOf(idea);
    const facts = h("p", { className: "facts" });
    const show = () => { const n = slice(idea), k = keyOf(idea); facts.textContent = [time(n.seconds), `${n.notes} ${n.notes === 1 ? "note" : "notes"}`, k && `around ${k.name}`, idea.sound.name].filter(Boolean).join(" · "); };
    show();
    const bail = h("button", { type: "button", className: "small", onclick: () => { if (bail.dataset.sure) onRemove(); else { bail.dataset.sure = 1; bail.textContent = "Really let go?"; } } }, "Let go");
    const card = h("section", { className: "idea" },
      h("header", {},
        h("button", { type: "button", className: "play", "aria-label": on ? `Stop ${idea.name || "phrase"}` : `Play ${idea.name || "phrase"}`, onclick: () => this.toggle(idea) }, loading ? "…" : on ? "■" : "▶"),
        kept ? h("input", { className: "name", value: idea.name, "aria-label": "Name", maxLength: 80, spellcheck: false, onchange: (e) => { idea.name = e.target.value.trim() || idea.name; e.target.value = idea.name; this.save(); this.changed("name"); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } })
          : h("span", { className: "name" }, "This phrase")),
      facts);
    if (withStrip) card.append((this.strip = new Strip(idea, show, () => { if (this.playing?.idea === idea) this.stop(); this.touch(idea); })).el);
    const earlier = idea.starts.some((t) => t < idea.from - 0.001);
    card.append(h("div", { className: "acts" },
      kept ? [
        h("button", { type: "button", className: "small main", title: "The audio, the MIDI and the piano's preset", onclick: () => this.export(idea, ["wav", "mid", "sound"]) }, "Save all"),
        h("button", { type: "button", className: "small", onclick: () => this.export(idea, ["wav"]) }, "Audio"),
        h("button", { type: "button", className: "small", onclick: () => this.export(idea, ["mid"]) }, "MIDI"),
        h("button", { type: "button", className: "small", title: "The piano's preset, to import in the plugin", onclick: () => this.export(idea, ["sound"]) }, "Sound"),
      ] : h("button", { type: "button", className: "small main", onclick: onKeep }, "Keep"),
      withStrip && earlier && h("button", { type: "button", className: "small", onclick: () => { reachBack(idea); if (this.playing?.idea === idea) this.stop(); this.touch(idea); } }, "Start a phrase earlier"),
      kept && bail));
    return card;
  }
}
// The notes as dots, with what came before the idea dimmed. Drag either end; it
// lands on a note. Arrow keys move it a note at a time.
class Strip {
  constructor(idea, show, done) {
    Object.assign(this, { idea, show, done });
    this.canvas = h("canvas");
    const grip = (end, label) => h("button", { type: "button", className: "grip", role: "slider", "aria-label": label, onkeydown: (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); this.step(end, d); } } });
    this.a = grip("from", "Start"); this.b = grip("to", "End");
    this.el = h("div", { className: "strip", title: "Drag an end to change where the idea starts or stops" }, this.canvas, this.a, this.b);
    // The window: the idea, and up to a minute (or twice its length) before it.
    this.lo = Math.max(0, idea.from - Math.max(20, Math.min(90, (idea.to - idea.from) * 1.5)));
    const down = [];
    this.notes = [];
    for (const [t, b] of idea.events) {
      if (isOn(b)) { const n = { t, e: t + 0.1, n: b[1], v: b[2] }; this.notes.push(n); down.push(n); }
      else if ((b[0] & 0xf0) === 0x80 || (b[0] & 0xf0) === 0x90) { const i = down.findIndex((n) => n.n === b[1]); if (i >= 0) down.splice(i, 1)[0].e = t; }
    }
    this.el.addEventListener("pointerdown", (e) => {
      const t = this.time(e), end = e.target === this.a ? "from" : e.target === this.b ? "to" : Math.abs(t - idea.from) < Math.abs(t - idea.to) ? "from" : "to";
      this.drag = end; this.el.setPointerCapture(e.pointerId); this.move(t); e.preventDefault(); (end === "from" ? this.a : this.b).focus({ preventScroll: true });
    });
    this.el.addEventListener("pointermove", (e) => { if (this.drag) this.move(this.time(e)); });
    const up = () => { if (this.drag) { this.drag = null; this.done(); } };
    this.el.addEventListener("pointerup", up); this.el.addEventListener("pointercancel", up);
    new ResizeObserver(() => this.draw()).observe(this.el);
  }
  get span() { return Math.max(0.5, this.idea.length - this.lo); }
  time(e) { const b = this.el.getBoundingClientRect(); return this.lo + ((e.clientX - b.left - 12) / (b.width - 24)) * this.span; }
  x(t) { return 12 + ((t - this.lo) / this.span) * (this.el.clientWidth - 24); }
  move(t) { const i = this.idea; if (this.drag === "from") i.from = snapStart(i, t); else i.to = snapEnd(i, t); this.show(); this.draw(); }
  step(end, d) {
    const i = this.idea, all = end === "from" ? onsets(i) : [...i.events.filter(([, b]) => !isOn(b) && (b[0] & 0xe0) === 0x80).map(([t]) => t), i.length], at = i[end];
    const next = d < 0 ? all.filter((t) => t < at - 0.02).at(-1) : all.find((t) => t > at + 0.02);
    if (next === undefined || (end === "from" ? next > i.to - 0.05 : next < i.from + 0.05)) return;
    i[end] = next; this.lo = Math.min(this.lo, i.from); this.show(); this.draw(); clearTimeout(this.t); this.t = setTimeout(() => { this.done(); }, 700);
  }
  head(t) { this.at = t; this.draw(); }
  draw() {
    const w = this.el.clientWidth, hh = this.el.clientHeight, d = Math.min(2, devicePixelRatio || 1), c = this.canvas, i = this.idea;
    if (!w) return;
    if (c.width !== Math.round(w * d)) { c.width = Math.round(w * d); c.height = Math.round(hh * d); }
    const g = c.getContext("2d");
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, hh);
    g.fillStyle = "#ffb4541f"; g.fillRect(this.x(i.from), 0, this.x(i.to) - this.x(i.from), hh);
    const ns = this.notes.map((n) => n.n), lo = Math.min(...ns, 55) - 2, hi = Math.max(...ns, 67) + 2;
    for (const n of this.notes) {
      if (n.e < this.lo) continue;
      const inside = n.t >= i.from - 0.001 && n.t < i.to;
      g.fillStyle = inside ? "#ffd89a" : "#f8f1e4"; g.globalAlpha = inside ? 0.5 + n.v / 254 : 0.22;
      g.beginPath(); g.roundRect(this.x(n.t), hh - 5 - ((n.n - lo) / (hi - lo)) * (hh - 10) - 1.5, Math.max(3, this.x(n.e) - this.x(n.t)), 3, 1.5); g.fill();
    }
    g.globalAlpha = 1;
    if (this.at !== undefined && this.at >= i.from && this.at <= i.to) { g.fillStyle = "#f8f1e4"; g.fillRect(this.x(this.at) - 0.5, 0, 1, hh); }
    for (const [el, t] of [[this.a, i.from], [this.b, i.to]]) { el.style.left = `${this.x(t)}px`; el.setAttribute("aria-valuenow", t.toFixed(2)); el.setAttribute("aria-valuemin", "0"); el.setAttribute("aria-valuemax", i.length.toFixed(2)); el.setAttribute("aria-valuetext", time(t)); }
  }
}
