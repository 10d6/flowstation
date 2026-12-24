// The one thing shown when you keep an idea, the same in every world: its
// notes, Play and Save. Playing anything puts it away; so does the cross.
import { h, store, time } from "./dom.js";
import { slice, keyOf } from "./phrases.js";
import { Strip } from "./strip.js";
import { changes } from "./tempo.js";

export class Bar {
  constructor(el, ideas) {
    this.el = el; this.ideas = ideas; this.idea = null;
    // On the notes, Space plays and stops.
    el.addEventListener("keydown", (e) => { if (e.code === "Space" && e.target.closest(".strip")) { e.preventDefault(); if (!e.repeat) this.play.click(); } });
  }
  facts() { const s = slice(this.idea), k = keyOf(this.idea); return [time(s.seconds), `${s.notes} ${s.notes === 1 ? "note" : "notes"}`, k && `around ${k.name}`].filter(Boolean).join(" · "); }
  show(idea) {
    if (this.idea && this.idea !== idea) this.ideas.stop();
    this.idea = idea;
    const I = this.ideas;
    this.text = h("span", { className: "facts" });
    this.play = h("button", { type: "button", className: "play", onclick: () => (I.playing ? I.stop() : I.play(idea, this.strip.at)) });
    this.save = h("button", { type: "button", className: "small main", title: "The audio, the MIDI and the piano's preset", onclick: async () => {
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
    this.el.replaceChildren(this.play, h("div", { className: "body" }, h("p", {}, h("input", { className: "title", value: idea.name, "aria-label": "Name", maxLength: 60, spellcheck: false, onchange: (e) => { idea.name = e.target.value.trim() || idea.name; e.target.value = idea.name; I.touch(idea); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } }), this.text), this.strip.el, this.beat = h("div", { className: "tempo" })), this.save,
      h("button", { type: "button", className: "close", "aria-label": "Close", onclick: () => this.hide() }, "×"));
    this.text.textContent = this.facts();
    this.el.hidden = false;
    this.update();
    this.strip.draw();
    this.count();
  }
  // The tempo, once it's worked out, and whether to hold it. As it was played
  // is always there to go back to.
  async count() {
    const idea = this.idea, I = this.ideas, was = `${idea.from} ${idea.to} ${idea.times || 1}`, el = this.beat;
    if (!el.firstChild) el.textContent = "Listening for the beat…";
    const t = await I.tempo(idea);
    if (this.idea !== idea || this.beat !== el || was !== `${idea.from} ${idea.to} ${idea.times || 1}`) return;
    this.strip.beats = t ? t.beats.map((b) => b + idea.from) : []; this.strip.draw();
    if (!t) { el.replaceChildren(h("span", { className: "facts" }, "No clear beat, so it's saved just as you played it")); return; }
    const again = (set) => { const on = I.playing, at = this.strip.at; I.stop(); set(); I.touch(idea); this.count().then(() => { if (on && this.idea === idea) I.play(idea, at); }); };
    const pick = (steady, name, title) => h("button", { type: "button", title, "aria-pressed": String(!!idea.steady === steady), onclick: () => again(() => { idea.steady = steady; store.set("holdTempo", steady); }) }, name);
    const times = (by, name, title) => h("button", { type: "button", className: "times", title, "aria-label": title, disabled: (idea.times || 1) * by > 2 || (idea.times || 1) * by < 0.5, onclick: () => again(() => { idea.times = (idea.times || 1) * by; }) }, name);
    el.replaceChildren(h("b", {}, `${t.sure ? "" : "Maybe "}${t.bpm} BPM`), times(0.5, "½", "Count it half as fast"), times(2, "×2", "Count it twice as fast"),
      h("span", { className: "facts" }, changes(t, (b) => time(b)).join(" · ")),
      h("div", { className: "levels", role: "group", "aria-label": "Tempo" }, pick(false, "As played", "Every bend in the tempo as you played it"), pick(true, "Steady", "Drift taken out. Where you meant to slow down or speed up, it still does")));
  }
  // Something about the idea changed elsewhere (a phrase earlier, it stopped).
  update() {
    if (!this.idea) return;
    const on = this.ideas.playing?.idea === this.idea;
    if (this.wasOn && !on) this.strip.head(this.started ?? this.idea.from);
    if (on) this.started = this.ideas.playing.from;
    this.wasOn = on;
    this.play.textContent = on ? "■" : "▶"; this.play.setAttribute("aria-label", on ? "Stop" : "Play");
  }
  frame() { if (this.idea && this.ideas.playing?.idea === this.idea) this.strip.head(Math.min(this.idea.length, this.ideas.time)); }
  hide() {
    if (!this.idea) return;
    this.ideas.stop();
    this.idea = null; this.wasOn = false;
    this.el.hidden = true;
  }
}
