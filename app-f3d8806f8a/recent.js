// While there's no piece: the last few ideas that were played, small, in a corner.
// Playing fades it. An idea is heard with a click, and a piece is started from one.
import { h } from "./dom.js";
import { long, notes } from "./scratch-panel.js";
import { sketch } from "./roll.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids), MOST = 3;

export class Recent {
  // o: { el, scratch, ideas, start(idea), blank(), say }
  constructor(o) { Object.assign(this, o); this.key = null; this.on = false; this.chosen = null; }
  show(on) { this.on = on; if (!on) this.chosen = null; this.el.hidden = !on; this.update(); }
  get list() { return this.scratch.list.slice(0, MOST); }
  // The one that Enter starts a piece with.
  get next() { return this.list.includes(this.chosen) ? this.chosen : this.list[0] || null; }
  update() {
    if (!this.on) return;
    const l = this.list, playing = this.ideas.playing?.idea, key = JSON.stringify([l.map((i) => [i.id, i.name, i === playing, i === this.chosen])]); if (key === this.key) return; this.key = key;
    const a = document.activeElement, had = this.el.contains(a) && a.getAttribute("aria-label"); this.heardEl = null;
    this.el.replaceChildren(...l.map((i) => {
      const el = h("div", { className: `clip${i === playing ? " heard" : ""}${i === this.chosen ? " on" : ""}` },
        btn({ className: "take", "aria-label": `Hear ${i.name}`, title: "Click to hear it", onclick: () => this.hear(i) }, sketch(notes(i), "#cfd8ea", 46, 24), h("span", {}, h("b", {}, i.name), h("small", {}, long(i)))),
        btn({ className: "small quiet away", "aria-label": `Remove ${i.name}`, title: "Remove it", onclick: () => { if (i === playing) this.ideas.stop(); this.scratch.remove([i]); this.say(`${i.name} removed. Ctrl Z brings it back`); } }, "×"),
        btn({ className: "small begin", "aria-label": `Start a project with ${i.name}`, title: "Put it on track 1 of a new project", onclick: () => this.start(i) }, "Start a project"),
        i === playing ? btn({ className: "stop", "aria-label": `Pause ${i.name}`, title: "Pause (Space)", onclick: () => this.ideas.stop() }, h("i")) : "");
      if (i === playing) this.heardEl = el; return el;
    }), h("div", { className: "none" }, h("p", {}, l.length ? "" : "What you play is kept here."), btn({ className: "small quiet", title: "Four empty tracks, to record on", onclick: () => this.blank() }, "Blank project")));
    if (had) [...this.el.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === had)?.focus({ preventScroll: true });
  }
  hear(i = this.next) { if (!i) return this.say("Play something first"); if (this.ideas.playing?.idea === i) return this.ideas.stop(); this.chosen = i; this.ideas.play(i, i.from); this.update(); }
  frame() { const p = this.ideas.playing; if (p && this.heardEl) this.heardEl.style.setProperty("--at", Math.max(0, Math.min(1, (performance.now() / 1000 - p.t0) / p.seconds)).toFixed(4)); }
}
