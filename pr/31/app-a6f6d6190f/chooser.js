// Choosing an instrument, in a window of its own: synths down the side, the presets of one, and a search through
// all of them. It's chosen by ear: while it's open, what's played is heard on what's chosen.
import { h } from "./dom.js";
import { find, same, synthOf } from "./instruments.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);

export class Chooser {
  // o: { synths(): all of them, listen(sound, or null when it's closed), near(id): a synth that's being looked at, so it can be fetched }
  constructor(o) {
    Object.assign(this, o); this.for = null;
    this.title = h("h2", {}); this.note = h("span", { className: "note", role: "status" }); this.search = h("input", { type: "search", placeholder: "Find a preset", "aria-label": "Find a preset", spellcheck: false, oninput: () => this.draw() });
    this.side = h("div", { className: "synths", role: "group", "aria-label": "Synth" }); this.list = h("div", { className: "presets", role: "group", "aria-label": "Preset" });
    this.el = h("dialog", { id: "chooser", className: "window", "aria-label": "Choose an instrument", onclick: (e) => { if (e.target === this.el) this.el.close(); }, onclose: () => { const f = this.for; this.for = null; this.listen(null); f?.closed?.(); const a = document.activeElement; if (this.el.contains(a) || !a.matches(":focus-visible")) a.blur(); } },
      h("div", { className: "head" }, this.title, this.note, this.search, btn({ className: "shut", "aria-label": "Close", onclick: () => this.el.close() }, "×")), h("div", { className: "both" }, this.side, this.list));
    document.body.append(this.el);
  }
  // f: { what: whose it is, sound: what it is now, take(sound), not?(sound): ones that can't be had, closed?() }
  open(f) {
    const l = this.synths(); if (!l.length) return; this.for = f; this.synth = (synthOf(l, f.sound) || l[0]).id; this.search.value = ""; this.title.textContent = `Instrument for ${f.what}`;
    this.draw(); this.el.showModal(); if (f.sound) this.listen(f.sound); const on = this.list.querySelector('[aria-pressed="true"]'); on?.scrollIntoView({ block: "center" }); (on || this.side.querySelector("button")).focus({ preventScroll: true });
  }
  draw() {
    if (!this.for) return;   // Esc empties the search as it closes
    const l = this.synths(), q = this.search.value.trim(), at = l.find((s) => s.id === this.synth), groups = (q ? find(l, q) : at.groups).map((g) => ({ ...g, presets: g.presets.filter((p) => !this.for.not?.(p.sound)) })).filter((g) => g.presets.length);
    const a = document.activeElement, had = this.el.contains(a) && a !== this.search ? a.textContent : null;
    this.side.replaceChildren(...l.map((s) => btn({ "aria-pressed": String(!q && s === at), onclick: () => { this.synth = s.id; this.near(s.id); this.search.value = ""; this.draw(); this.list.scrollTop = 0; } }, s.name)));
    this.list.replaceChildren(...(groups.length ? groups.flatMap((g) => [h("h3", {}, g.name), h("div", { className: "grid" }, g.presets.map((p) => btn({ "aria-pressed": String(same(p.sound, this.for.sound)), onclick: () => this.take(p.sound) }, p.sound.name)))]) : [h("p", {}, "No preset by that name.")]));
    if (had) [...this.el.querySelectorAll(".both button")].find((b) => b.textContent === had)?.focus({ preventScroll: true });
  }
  // name: a synth that's being brought in, or null once it's here.
  coming(name) { this.note.textContent = name ? `Bringing in the ${name}…` : ""; }
  take(sound) { const s = { ...sound }; this.for.sound = s; this.listen(s); this.for.take(s); this.draw(); }
}
