// The one thing shown when you keep an idea, the same in every world: its
// notes, Play and Save. Playing anything puts it away; so does the cross.
import { h, time } from "./dom.js";
import { slice, keyOf } from "./phrases.js";
import { Strip } from "./strip.js";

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
      trimmed: () => I.touch(idea),
    });
    this.el.replaceChildren(this.play, h("div", { className: "body" }, h("p", {}, h("input", { className: "title", value: idea.name, "aria-label": "Name", maxLength: 60, spellcheck: false, onchange: (e) => { idea.name = e.target.value.trim() || idea.name; e.target.value = idea.name; I.touch(idea); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } }), this.text), this.strip.el), this.save,
      h("button", { type: "button", className: "close", "aria-label": "Close", onclick: () => this.hide() }, "×"));
    this.text.textContent = this.facts();
    this.el.hidden = false;
    this.update();
    this.strip.draw();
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
