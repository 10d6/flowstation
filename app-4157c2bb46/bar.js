// The playback window: one kept idea, the same in every world. Closed up it's
// a single line: play, the notes as light, the tempo. Opened out it has the
// notes themselves, how to hear it, and what the tempo reader made of it.
// Playing over it fades all but the line of notes; playing without it puts it away.
import { h, store, time } from "./dom.js";
import { Compare } from "./compare.js";
import { clickControls } from "./click-panel.js";
import { slice, keyOf, tracksOf } from "./phrases.js";
import { Lane, Strip, notesOf } from "./strip.js";
import { changes } from "./tempo.js";

const cache = new WeakMap(), noted = (events) => { if (!cache.has(events)) cache.set(events, notesOf(events)); return cache.get(events); };

const icon = (d, size = 18) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); for (const [k, v] of Object.entries({ viewBox: "0 0 18 18", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v); const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); s.append(p); return s; };
const HEARD = [["mine", "My timing", "Just as you played it. The tempo bends to follow you"], ["steady", "Steady", "Drift taken out. Where you meant to slow down or speed up, it still does"], ["file", "The file", ""]];

export class Bar {
  constructor(el, ideas, click) {
    Object.assign(this, { el, ideas, click, idea: null });
    this.open = store.get("windowOpen", false); this.comparing = store.get("comparing", false);
    this.size = store.get("windowSize", {});
    el.addEventListener("click", (e) => { if (e.detail) e.target.closest?.("button")?.blur(); });   // so Space goes on meaning play
  }
  facts() { const s = slice(this.idea), k = keyOf(this.idea), n = tracksOf(this.idea).length; return [time(s.seconds), n > 1 ? `${n} tracks` : `${s.notes} ${s.notes === 1 ? "note" : "notes"}`, k && `around ${k.name}`].filter(Boolean).join(" · "); }
  show(idea) {
    if (this.idea && this.idea !== idea) this.ideas.stop();
    this.idea = idea; this.tempo = undefined; this.apart = new Set();   // tracks with a display of their own
    const I = this.ideas, btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);
    I.prepare(idea);
    this.text = h("span", { className: "facts" });
    this.play = btn({ className: "play", onclick: () => this.toggle() });
    this.save = btn({ className: "small main", title: "The audio, the MIDI, and everything needed to open it here again", onclick: async () => {
      I.stop(); this.save.disabled = true;
      const ok = await I.save(idea);
      this.save.disabled = false;
      if (ok && this.idea === idea) this.hide();
    } }, "Save");
    this.strip = new Strip(idea, {
      seek: (t) => { if (I.playing) I.play(idea, t); },
      trimming: () => { I.stop(); this.text.textContent = this.facts(); },
      trimmed: () => { I.touch(idea); this.count(); },
    });
    this.bpm = h("span", { className: "bpm" });
    this.met = btn({ className: "icon met", "aria-label": "Metronome", title: "Metronome (R turns it on and off)", onclick: () => this.pop() }, icon("M6 2h6l3 14H3zM9 12l5-8M4 12h10"));
    this.cmp = btn({ className: "small quiet", title: "What the tempo reader took for drift, and what for you", onclick: () => { this.comparing = !this.comparing; store.set("comparing", this.comparing); this.lay(); } }, "Compare");
    this.fold = btn({ className: "icon", onclick: () => this.expand(!this.open) });
    this.beat = h("div", { className: "tempo" });
    this.panel = h("div", { className: "compare" });
    this.grip = btn({ className: "corner", "aria-label": "Resize", onpointerdown: (e) => this.resize(e) });
    this.el.replaceChildren(this.play, h("input", { className: "title", value: idea.name, "aria-label": "Name", maxLength: 60, spellcheck: false, onchange: (e) => { idea.name = e.target.value.trim() || idea.name; e.target.value = idea.name; I.touch(idea); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } }), this.text,
      this.rows = h("div", { className: "tracks" }), this.bpm, this.cmp, this.met, this.save, this.fold, btn({ className: "icon close", "aria-label": "Close", onclick: () => this.hide() }, "×"), this.beat, this.panel, this.grip);
    this.text.textContent = this.facts();
    this.el.hidden = false; this.settings = null;
    this.tracks();
    this.lay();
    this.update();
    this.count();
  }
  expand(open) { this.open = open; store.set("windowOpen", open); this.pop(false); this.lay(); }
  // The tracks. Together they're one display, over which the ends are set. Any
  // can be given its own; opened out, the rest have a line each as well.
  tracks() {
    const idea = this.idea, I = this.ideas, all = tracksOf(idea), many = all.length > 1, strip = this.strip, btn = (label, d, onclick, on) => h("button", { type: "button", className: "tiny", "aria-label": label, title: label, "aria-pressed": on === undefined ? undefined : String(on), onclick }, icon(d, 15));
    this.apart = new Set([...this.apart].filter((i) => i < all.length && many));
    const rest = all.map((t, i) => ({ ...t, i })).filter((t) => !this.apart.has(t.i)), own = all.map((t, i) => ({ ...t, i })).filter((t) => this.apart.has(t.i));
    const mute = (t) => { const on = I.playing, to = t.i ? idea.layers[t.i - 1] : idea; if (t.muted) delete to.muted; else to.muted = true; I.touch(idea); this.tracks(); if (on) I.play(idea, I.time); };
    const who = (t, tall) => {
      const away = t.own ? null : btn(`Let go of ${t.name}`, "M5 5l8 8M13 5l-8 8", () => { if (away.dataset.sure) { I.stop(); idea.layers.splice(t.i - 1, 1); this.apart.clear(); I.touch(idea); this.tracks(); } else { away.dataset.sure = 1; away.classList.add("sure"); away.setAttribute("aria-label", "Really let go?"); away.title = "Press again to let go of it for good"; } });
      return h("div", { className: "who" }, h("span", { title: t.name }, t.name), btn(tall ? `Put ${t.name} back with the rest` : `Give ${t.name} its own display`, tall ? "M15 9H4M8 5L4 9l4 4" : "M10 3h5v5M15 3l-6 6M7 4H3v11h11v-4", () => { if (tall) this.apart.delete(t.i); else this.apart.add(t.i); this.tracks(); }, tall), btn(t.muted ? `Hear ${t.name}` : `Silence ${t.name}`, t.muted ? "M3 7h3l4-3v10l-4-3H3zM13 7l3 4M16 7l-3 4" : "M3 7h3l4-3v10l-4-3H3zM13 6a4 4 0 0 1 0 6", () => mute(t), !!t.muted), away);
    };
    const row = (t, tall) => { const lane = new Lane(strip, t.events, t.muted); strip.lanes.push(lane); return [who(t, tall), h("div", { className: tall ? "own" : "line" }, lane.el)]; };
    const one = rest.length === 1 && rest[0], label = one ? who(one, false) : h("div", { className: "who" }, h("span", {}, !rest.length ? "Start and end" : own.length ? "The rest" : "Together"));
    strip.lanes = []; strip.notes = rest.length ? rest.filter((t) => !t.muted).flatMap((t) => noted(t.events)) : [];
    this.rows.classList.toggle("many", many);
    this.rows.replaceChildren(...(many ? [...own.flatMap((t) => row(t, true)), label, strip.el, ...(one ? [] : rest.flatMap((t) => row(t, false)))] : [strip.el]));
    this.text.textContent = this.facts();
    strip.redraw();
  }
  // Everything that depends on whether it's opened out, and how big it is.
  lay() {
    if (!this.idea) return;
    const s = this.size, open = this.open;
    this.el.classList.toggle("slim", !open);
    this.el.style.setProperty("--wide", s.w ? `${s.w}px` : "62rem"); this.el.style.setProperty("--lane", `${open ? s.open || 68 : s.slim || 20}px`);
    this.fold.replaceChildren(icon(open ? "M4 7l5 5 5-5" : "M4 11l5-5 5 5")); this.fold.setAttribute("aria-label", open ? "Close up to one line" : "Open out"); this.fold.setAttribute("aria-expanded", String(open));
    const can = !!this.tempo;
    this.cmp.hidden = !can; this.cmp.setAttribute("aria-pressed", String(this.comparing));
    const showing = open && can && this.comparing;
    this.panel.hidden = !showing;
    if (showing && this.view?.tempo !== this.tempo) { this.view = new Compare(this.idea, this.tempo); this.panel.replaceChildren(this.view.el); }
    this.strip.redraw(); if (showing) this.view.draw();
  }
  resize(e) {
    if (e.button) return;
    e.preventDefault(); const el = this.grip, x = e.clientX, y = e.clientY, w = this.el.offsetWidth, lane = this.strip.el.offsetHeight, key = this.open ? "open" : "slim";
    el.setPointerCapture(e.pointerId);
    const move = (m) => { this.size.w = Math.round(Math.max(300, w + m.clientX - x)); this.size[key] = Math.round(Math.max(this.open ? 44 : 20, Math.min(this.open ? 280 : 38, lane + y - m.clientY))); this.lay(); };
    const up = () => { el.removeEventListener("pointermove", move); store.set("windowSize", this.size); };
    el.addEventListener("pointermove", move); el.addEventListener("lostpointercapture", up, { once: true });
  }

  // ---- playing it ------------------------------------------------------------
  toggle(from) { const I = this.ideas, idea = this.idea; if (!idea) return; if (I.playing && from === undefined) { const at = I.time; I.stop(); this.strip.head(Math.min(idea.length, at)); } else { if (from !== undefined) this.strip.head(from); I.play(idea, this.strip.at); } }
  // Another way of hearing it, without stopping.
  hear(how) {
    const idea = this.idea, I = this.ideas;
    if (!idea || !this.ways().includes(how)) return;
    const at = I.playing ? I.time : null;
    idea.hearing = how === "file" ? "file" : null;
    if (how !== "file" && idea.steady !== (how === "steady")) { idea.steady = how === "steady"; store.set("holdTempo", idea.steady); I.touch(idea); }
    if (at !== null) I.play(idea, at);
    this.row();
  }
  ways() { return HEARD.map(([k]) => k).filter((k) => k === "mine" || (k === "steady" ? !!this.tempo : !!this.idea?.file)); }
  get heard() { const i = this.idea; return i.hearing === "file" && i.file ? "file" : i.steady && this.tempo ? "steady" : "mine"; }
  next() { const w = this.ways(); if (w.length > 1) { this.hear(w[(w.indexOf(this.heard) + 1) % w.length]); return HEARD.find(([k]) => k === this.heard)[1]; } return null; }
  // A bar either way; two seconds where there's no beat.
  skip(d) {
    const i = this.idea, t = this.tempo, at = this.strip.at;
    let to = at + d * 2;
    if (t) { const bars = t.beats.filter((_, k) => k % (i.meter || 4) === 0).map((b) => b + i.from); to = d < 0 ? bars.filter((b) => b < at - 0.25).at(-1) ?? i.from : bars.find((b) => b > at + 0.02) ?? i.to; }
    to = Math.max(0, Math.min(i.length, to));
    this.strip.head(to); if (this.ideas.playing) this.ideas.play(i, to);
  }

  // ---- the metronome -----------------------------------------------------------
  pop(on = !this.settings) {
    this.settings?.remove(); this.settings = null;
    if (on && this.idea) {
      const I = this.ideas;
      this.settings = h("div", { className: "pop", role: "group", "aria-label": "Metronome" }, h("div", { className: "setting" }, h("b", {}, "Metronome"), h("button", { type: "button", className: "small", "aria-pressed": String(I.clicking), disabled: !this.tempo, onclick: () => { this.tick(); this.pop(true); } }, I.clicking ? "On" : "Off")),
        ...clickControls(this.click, this.idea.meter || 4, (m) => { this.idea.meter = m; I.touch(this.idea); }),
        h("p", {}, this.tempo ? "With My timing it clicks where it takes your beats to be, so you can hear whether it's right. With Steady it's even. It's never recorded or saved." : "There's no clear beat here for it to follow."));
      this.el.append(this.settings);
      const top = this.settings.getBoundingClientRect().top;
      if (top < 12) this.settings.style.transform = `translateY(${12 - top}px)`;   // a low window: over the notes rather than off the top
    }
    this.met?.setAttribute("aria-expanded", String(!!this.settings));
  }
  tick() { const I = this.ideas; I.clicking = !I.clicking; store.set("clicking", I.clicking); this.met.setAttribute("aria-pressed", String(I.clicking)); if (this.settings) this.pop(true); return I.clicking; }

  // ---- the tempo -----------------------------------------------------------------
  async count() {
    const idea = this.idea, I = this.ideas, el = this.beat, key = I.tempoKey(idea);
    if (!el.firstChild) el.textContent = "Listening for the beat…";
    const t = await I.tempo(idea);
    if (this.idea !== idea || this.beat !== el || key !== I.tempoKey(idea)) return;
    this.tempo = t;
    this.strip.beats = t ? t.beats.map((b) => b + idea.from) : [];
    this.row(); this.lay();
    if (this.settings) this.pop(true);
  }
  row() {
    const idea = this.idea, I = this.ideas, t = this.tempo, name = t && `${t.sure ? "" : "Maybe "}${t.bpm} BPM`, heard = this.heard;
    this.bpm.textContent = name || ""; this.met.setAttribute("aria-pressed", String(I.clicking));
    const pick = h("div", { className: "levels", role: "group", "aria-label": "Hear" }, HEARD.filter(([k]) => this.ways().includes(k)).map(([k, label, title]) => h("button", { type: "button", title: k === "file" ? `${idea.file.file}, as it is in the file` : title, "aria-pressed": String(k === heard), onclick: () => this.hear(k) }, label)));
    if (!t) { this.beat.replaceChildren(h("span", { className: "facts" }, "No clear beat, so it's saved just as you played it"), idea.file ? pick : ""); return; }
    const times = (by, label, title) => h("button", { type: "button", className: "times", title, "aria-label": title, disabled: (idea.times || 1) * by > 2 || (idea.times || 1) * by < 0.5, onclick: () => { const on = I.playing, at = this.strip.at; I.stop(); idea.times = (idea.times || 1) * by; I.touch(idea); this.count().then(() => { if (on && this.idea === idea) I.play(idea, at); }); } }, label);
    this.beat.replaceChildren(h("b", {}, name), times(0.5, "½", "Count it half as fast"), times(2, "×2", "Count it twice as fast"), h("span", { className: "facts" }, changes(t, (b) => time(b)).join(" · ")), pick);
  }
  // Something about the idea changed elsewhere (a phrase earlier, it stopped).
  update() {
    if (!this.idea) return;
    const p = this.ideas.playing, on = p?.idea === this.idea;
    if (this.wasOn && !on && this.ideas.ended) this.strip.head(this.started ?? this.idea.from);
    if (on && !this.wasOn) this.started = p.from;
    this.wasOn = on;
    this.el.classList.toggle("going", on);
    this.play.textContent = on ? "❚❚" : "▶"; this.play.setAttribute("aria-label", on ? "Pause" : "Play");
    this.text.textContent = this.facts(); this.strip.redraw();
  }
  frame() { if (this.idea && this.ideas.playing?.idea === this.idea) { const t = Math.min(this.idea.length, this.ideas.time); this.strip.head(t); if (this.view && !this.panel.hidden) this.view.head(t - this.idea.from, this.heard === "steady"); } }
  hide() {
    if (!this.idea) return;
    this.ideas.stop();
    this.idea.hearing = null;
    this.idea = null; this.wasOn = false; this.view = null; this.settings = null;
    this.el.hidden = true;
  }
}
