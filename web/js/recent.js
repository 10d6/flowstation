// While there's no project: what's about to be played, and the ideas that were, as a project's tracks are shown. The
// last three since the app was opened, or all there are, a page at a time. Playing fades it, and until there's been a
// click or a key it's only a faint sign of what's to come.
import { h, store } from "./dom.js";
import { MODES } from "./click.js";
import { clickControls } from "./click-panel.js";
import { quantizeControls } from "./quantize-panel.js";
import { floatOver, instrument, volume } from "./controls.js";
import { pageOf } from "./idea-list.js";
import { long, notes } from "./scratch-panel.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids), FEW = 3, PER = [20, 50, 100];

export class Recent {
  // o: { el, list (idea-list.js), ideas, click, engine, synths(), live(): what's played on, choose(what the chooser needs), setLive(sound), tick(), keepTime(), start(idea), blank(), say }
  constructor(o) {
    Object.assign(this, o, { key: null, on: false, chosen: new Set(), last: null, all: false, page: 0, per: PER.includes(store.get("ideasPerPage", 20)) ? store.get("ideasPerPage", 20) : 20, pop: null });
    this.met = btn({ className: "small", title: "How the metronome finds its tempo, its sound, and quantizing", onclick: () => this.metro() }, "Metronome"); this.ticks = btn({ className: "switch", role: "switch", "aria-label": "Metronome", title: "Metronome on or off (R)", onclick: () => this.tick() });
    this.bpm = h("input", { type: "number", min: 20, max: 300, step: 1, placeholder: "–", "aria-label": "Tempo in BPM", onchange: (e) => { const v = Math.max(20, Math.min(300, Number(e.target.value))); if (e.target.value && v) { this.click.setBpm(v); store.set("clickBpm", v); this.keepTime(); } e.target.blur(); this.time(); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } });
    this.top = h("div", { className: "top" }, h("div", { className: "two met" }, this.met, this.ticks), h("label", { className: "tempo" }, this.bpm, "BPM"), volume(this.engine), h("span", { className: "gap" }), btn({ className: "small", title: "Four empty tracks, to record on", onclick: () => this.blank() }, "Start blank project"));
    this.next = h("div", { className: "line next" }); this.rows = h("div", { className: "lines" }); this.foot = h("div", { className: "foot" });
    this.el.append(this.top, this.next, this.rows, this.foot);
    this.el.addEventListener("click", (e) => { const a = document.activeElement; if (e.detail && this.el.contains(a) && a.matches("button")) a.blur(); });   // so Space goes on meaning hear
    new ResizeObserver(() => this.pictures()).observe(this.rows);
  }
  // waiting: it's seen, but can't be used yet.
  show(on, waiting = false) { this.on = on; this.el.classList.toggle("waiting", waiting); this.el.inert = waiting; if (!on) { this.chosen.clear(); this.all = false; this.page = 0; this.float(); } this.el.hidden = !on; this.update(); }
  get shown() { if (!this.all) return this.list.lately(FEW); const l = this.list.all, p = pageOf(l.length, this.page, this.per); return l.slice(p.from, p.to); }
  // The one that Enter starts a project with.
  get first() { const l = this.shown; return this.chosen.has(this.last) && l.includes(this.last) ? this.last : l.find((i) => this.chosen.has(i)) || l[0] || null; }
  // The ones that Save and Export are for: what's chosen, or else the latest that's shown.
  get targets() { const l = this.shown, on = l.filter((i) => this.chosen.has(i)); return on.length ? on : l.slice(0, 1); }
  update() {
    if (!this.on) return; this.time();
    for (const i of this.chosen) if (!this.shown.includes(i)) this.chosen.delete(i);   // only what's in sight is chosen
    const l = this.shown, playing = this.ideas.playing?.idea, n = this.list.all.length, live = this.live(), key = JSON.stringify([n, this.all, this.page, this.per, live?.name, l.map((i) => [i.id, i.name, i.sound?.name, i.from, i.to, i === playing, this.chosen.has(i)])]); if (key === this.key) return;
    const a = document.activeElement; if (this.rows.contains(a) && a.matches("input")) return;   // a name's being typed: when that's done
    this.key = key; const had = this.el.contains(a) && a.getAttribute("aria-label"); this.heardEl = null;
    this.next.replaceChildren(h("div", { className: "who" }, h("i", { className: "lamp" }), h("span", { className: "name" }, "Next idea"), live ? instrument(this.synths(), live, "the next idea", () => this.choose({ what: "the next idea", sound: live, take: (s) => this.setLive(s) })) : ""), h("p", {}, "Play. What you play is kept here as you go."));
    this.rows.replaceChildren(...l.map((i) => this.row(i, playing))); this.footer(n); this.pictures();
    if (had) [...this.el.querySelectorAll("button, select")].find((b) => b.getAttribute("aria-label") === had)?.focus({ preventScroll: true });
  }
  row(i, playing) {
    const is = i === playing, el = h("div", { className: `line${this.chosen.has(i) ? " on" : ""}${is ? " heard" : ""}` }), c = h("canvas", { "aria-hidden": "true" }); el.idea = i; el.picture = c;
    const name = h("input", { className: "name", value: i.name, "aria-label": `Name of ${i.name}`, title: "Its name", maxLength: 60, spellcheck: false, onchange: () => { if (!this.list.rename(i, name.value)) name.value = i.name; }, onblur: () => this.update(), onkeydown: (e) => { if (e.key === "Enter") name.blur(); if (e.key === "Escape") { e.stopPropagation(); name.value = i.name; name.blur(); } } });
    el.append(h("div", { className: "who" }, btn({ className: "hear", "aria-label": `${is ? "Pause" : "Play"} ${i.name}`, title: is ? "Pause (Space)" : "Play", onclick: () => this.hear(i) }, h("i")), name, instrument(this.synths(), i.sound, i.name, () => this.voice(i))),
      btn({ className: "pic", "aria-label": `Choose ${i.name}`, "aria-pressed": String(this.chosen.has(i)), title: "Choose it, and hear it. Ctrl or Shift chooses several", onclick: (e) => this.tap(i, e) }, c, h("b"), h("small", {}, long(i))),
      btn({ className: "small begin", "aria-label": `Add ${i.name} to a new project`, title: "Put it on track 1 of a new project", onclick: () => this.start(i) }, "Add to new project"),
      btn({ className: "gone", "aria-label": `Remove ${i.name}`, title: "Remove it", onclick: () => this.remove([i]) }, "×"));
    if (is) this.heardEl = el; return el;
  }
  footer(n) {
    const p = pageOf(n, this.page, this.per), few = this.shown.length, many = this.chosen.size, go = (d) => { this.page = p.page + d; this.rows.scrollTop = 0; this.update(); };
    this.foot.hidden = !this.all && n <= few && many < 2; this.el.classList.toggle("all", this.all);
    this.foot.replaceChildren(!this.all && n <= few ? "" : btn({ className: "small", "aria-expanded": String(this.all), onclick: () => { this.all = !this.all; this.page = 0; this.rows.scrollTop = 0; this.update(); } }, this.all ? "Show less" : few < FEW ? "Show previous ideas" : "Show more"), ...(many > 1 ? [h("span", { className: "many" }, `${many} chosen`), btn({ className: "small quiet", "aria-label": "Choose none", onclick: () => this.pick([]) }, "None")] : []), ...(this.all ? [h("span", { className: "gap" }),
      h("label", {}, "Per page", h("select", { "aria-label": "Ideas on a page", onchange: (e) => { const at = p.from; this.per = Number(e.target.value); store.set("ideasPerPage", this.per); this.page = Math.floor(at / this.per); e.target.blur(); this.update(); } }, PER.map((k) => h("option", { value: k, selected: k === this.per }, String(k))))),
      h("span", { className: "range", role: "status" }, n ? `${p.from + 1}–${p.to} of ${n}` : "None yet"), btn({ className: "small turn", "aria-label": "Newer ideas", disabled: p.page === 0, onclick: () => go(-1) }, "‹"), btn({ className: "small turn", "aria-label": "Older ideas", disabled: p.page >= p.pages - 1, onclick: () => go(1) }, "›")] : []));
  }
  // Each one's notes, as wide as there's room for.
  pictures() {
    for (const el of this.rows.children) {
      const c = el.picture, w = c.clientWidth, hh = c.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (!w || (c.width === Math.round(w * d) && c.drawn)) continue; c.width = Math.round(w * d); c.height = Math.round(hh * d); c.drawn = true;
      const l = notes(el.idea), g = c.getContext("2d"), a = el.idea.from, b = Math.max(a + 1, el.idea.to), lo = Math.min(...l.map((n) => n.n)), hi = Math.max(...l.map((n) => n.n)), tall = Math.max(6, hi - lo), mid = (hi + lo) / 2; g.scale(d, d); g.fillStyle = "#cfd8ea";
      for (const n of l) { const x = ((n.q - a) / (b - a)) * w; g.beginPath(); g.roundRect(x, 5 + ((mid + tall / 2 - n.n) / tall) * (hh - 13), Math.max(3, ((Math.min(n.e, b) - n.q) / (b - a)) * w - 1), 3, 1.5); g.fill(); }
    }
  }

  // ---- what's done to one ------------------------------------------------------------------
  // Chosen, and heard; or with others, without a sound. How: what was held down.
  tap(i, e) {
    if (e.shiftKey && this.last) { const l = this.shown, a = l.indexOf(this.last), b = l.indexOf(i); if (a >= 0 && b >= 0) return this.pick(l.slice(Math.min(a, b), Math.max(a, b) + 1), this.last); }
    if (e.ctrlKey || e.metaKey) { const s = new Set(this.chosen); if (!s.delete(i)) s.add(i); return this.pick(s, i); }
    this.hear(i);
  }
  pick(list, last = null) { this.chosen = new Set(list); this.last = last; this.update(); }
  hear(i = this.first) { if (!i) return this.say("Play something first"); if (this.ideas.playing?.idea === i) return this.ideas.stop(); this.pick([i], i); this.ideas.play(i, i.from); this.update(); }
  voice(i) { this.ideas.stop(); this.pick([i], i); this.choose({ what: i.name, sound: i.sound, take: (s, quiet) => { this.list.revoice(i, s); if (!quiet) this.ideas.play(i, i.from); }, hear: (s) => this.ideas.play({ ...i, sound: s }, i.from), closed: () => this.ideas.stop() }); }
  // At once, and undone in one go. The one below is chosen after, so a run of them can be gone through.
  remove(list) {
    if (list.includes(this.ideas.playing?.idea)) this.ideas.stop(); const l = this.shown, at = l.indexOf(list.at(-1)), next = l.slice(at + 1).find((i) => !list.includes(i)) || l.slice(0, at).reverse().find((i) => !list.includes(i));
    if (list.some((i) => this.chosen.has(i))) { this.chosen = new Set(next ? [next] : []); this.last = next || null; }
    this.list.remove(list); this.say(`${list.length > 1 ? `${list.length} ideas` : list[0].name} removed. Ctrl Z brings ${list.length > 1 ? "them" : "it"} back`);
  }
  // To the next one down, or up, and hear it.
  step(d) { const l = this.shown, at = l.indexOf(this.last), n = at < 0 ? l[0] : l[at + d]; if (!n) return; this.ideas.stop(); this.hear(n); this.see(n); }
  see(i) { [...this.rows.children].find((e) => e.idea === i)?.scrollIntoView({ block: "nearest" }); }
  // Ones that were opened from files: wherever they are in the list, it's turned to them.
  reveal(list) { const i = list[0]; if (!this.shown.includes(i)) { this.all = true; this.page = Math.floor(this.list.all.indexOf(i) / this.per); } this.pick(list, i); this.see(i); }
  frame() { const p = this.ideas.playing; if (p && this.heardEl) this.heardEl.style.setProperty("--at", Math.max(0, Math.min(1, (performance.now() / 1000 - p.t0) / p.seconds)).toFixed(4)); }

  // ---- the metronome -------------------------------------------------------------------------
  time() {
    const c = this.click, set = c.mode === "set", v = set ? c.bpm : c.ears ? c.tempo : null; this.ticks.setAttribute("aria-checked", String(this.ideas.clicking)); this.bpm.readOnly = !set; if (document.activeElement !== this.bpm) this.bpm.value = v ? String(v) : "";
    this.bpm.parentElement.title = set ? "The metronome's tempo" : "The tempo it hears you play at. Metronome says how it's found"; if (this.hears && this.hears.textContent !== this.words) { this.hears.textContent = this.words; this.pop?.place(); }
  }
  // What one that listens is doing, in words.
  get words() {
    const c = this.click, how = c.mode === "follow" ? "It keeps up as you speed up or slow down, and goes quiet when you stop." : "Then it stays at that tempo until you turn it off.";
    return !c.ears ? `Silent at first. It listens as you play, and joins in when it's sure of your tempo. ${how}` : c.tempo ? `Going with you at ${c.tempo} BPM. ${how}` : `Listening. Play, and it joins in when it's sure of your tempo. ${how}`;
  }
  float() { this.pop?.remove(); this.pop = this.hears = null; this.met.setAttribute("aria-expanded", "false"); }
  metro(again = false) {
    const was = this.pop; this.float(); if (was && !again) return; const c = this.click, set = c.mode === "set";
    const pick = (k) => { c.stop(); c.mode = k; store.set("clickMode", k); this.keepTime(); this.metro(true); this.time(); };
    this.hears = set ? null : h("p", { id: "hears", role: "status" });
    this.pop = floatOver(this.el, "Metronome", () => this.float(), [h("div", { className: "levels", role: "group", "aria-label": "Tempo" }, Object.entries(MODES).map(([k, name]) => btn({ "aria-pressed": String(k === c.mode), onclick: () => pick(k) }, name))), this.hears || "",
      ...clickControls(c, c.meter, (m) => { c.setMeter(m); store.set("clickMeter", m); this.keepTime(); }, set ? () => this.keepTime() : null), h("h3", {}, "Quantize what I play"), quantizeControls(this.ideas.input, (q) => this.ideas.setInput(q)), h("p", {}, "What you play to the metronome is drawn to the beat as it's caught. It can be changed afterwards.")], this.met);
    this.met.setAttribute("aria-expanded", "true"); this.time();
  }
}
