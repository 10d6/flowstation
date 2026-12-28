// The window for a piece on a timeline (timeline.js): its parts, the roll, what
// can be done to the idea that's chosen, and what could still go in. Playing
// puts all of it away but the thin coloured lines of what's sounding.
import { h, store } from "./dom.js";
import { clickControls } from "./click-panel.js";
import { quantizeControls } from "./quantize-panel.js";
import { Roll, colorOf, sketch } from "./roll.js";
import { GAPS } from "./rows.js";
import { PARTS, barName, bpmOf, bringBack, conduct, conducts, fromLooped, heard, itemOf, layer, letGo, move, notesIn, pick, place, playedOver, recount, setAside, toPart, versionsOf } from "./timeline.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);
const plain = (idea) => idea.name.replace(`${idea.sound.name} `, "");

export class Workspace {
  constructor(el, pieces, click, ideas) {
    Object.assign(this, { el, pieces, click, ideas, piece: null, at: 0 });
    new ResizeObserver(() => { if (this.piece) document.body.style.setProperty("--bar", `${el.offsetHeight}px`); }).observe(el);
    el.addEventListener("click", (e) => { if (e.detail) e.target.closest?.("button:not(.idea)")?.blur(); });   // so Space goes on meaning play
    this.roll = new Roll({
      seek: (q) => this.go(q),
      choose: () => this.tools(),
      moved: (id, at) => { const i = this.item(id); move(this.piece, id, at); this.did(`moving ${heard(i).name}`); },
      stretch: (from, to) => { this.piece.region = { from, to, on: true }; this.did("the loop"); this.pieces.say(`Bars ${barName(from / this.piece.meter)} to ${barName(to / this.piece.meter - 1)} go round. Loop turns that off`, 4000); },
    });
  }
  item(id = this.roll.chosen) { return this.piece?.placed.find((i) => i.id === id) || null; }
  get chosen() { return this.item(); }

  show(piece) {
    if (this.piece === piece) return;
    this.hide(); this.at = 0;
    this.play = btn({ className: "play", onclick: () => this.toggle() });
    this.title = h("input", { className: "title", value: piece.name, "aria-label": "Name of the piece", maxLength: 60, spellcheck: false, onchange: (e) => { piece.name = e.target.value.trim() || piece.name; e.target.value = piece.name; this.did("the name"); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } });
    this.bpm = h("span", { className: "facts" }); this.ways = h("div", { className: "levels", role: "group", "aria-label": "Hear" });
    this.loop = btn({ className: "small", title: "Play a stretch over and over. Drag along the bar numbers to choose it", onclick: () => this.round() }, "Loop");
    this.met = btn({ className: "small", title: "The metronome's sound, volume and beats in a bar", onclick: () => this.metro() }, "Metronome"); this.ticks = btn({ className: "switch", role: "switch", "aria-label": "Metronome", title: "Metronome on or off (R)", onclick: () => this.tick() });
    const look = (this.look = { gap: 7, tall: 0, open: "combo", keep: false, ...store.get("roll", {}) }), save = () => store.set("roll", look);
    const fold = (which, name) => btn({ className: "fold", onclick: () => this.opened(which) }, h("i"), name);
    this.kept = btn({ className: "small", title: "It stays open when another is opened", onclick: () => { look.keep = !look.keep; save(); this.lay(); } }, "Keep open");
    this.comboHead = h("div", { className: "label" }, fold("combo", "Combo"), this.kept, h("div", { className: "sight" }, h("label", {}, "Row height", h("input", { type: "range", min: 0, max: 1, step: 0.02, value: look.tall, title: "At its lowest, every note is in view", oninput: (e) => { look.tall = Number(e.target.value); this.roll.set({ tall: look.tall }); save(); } })),
      h("label", { title: "An empty stretch between parts takes less room. A part's own leaps never do" }, "Squeeze gaps", h("select", { "aria-label": "Squeeze gaps", onchange: (e) => { look.gap = Number(e.target.value); e.target.blur(); this.roll.set({ gap: look.gap }); save(); } }, Object.entries(GAPS).reverse().sort((a, b) => (Number(a[0]) || 99) - (Number(b[0]) || 99)).map(([k, name]) => h("option", { value: k, selected: Number(k) === look.gap }, name)))),
      h("div", { className: "steps", role: "group", "aria-label": "Zoom" }, btn({ "aria-label": "Zoom out", onclick: () => this.roll.zoom(1 / 1.5) }, "−"), btn({ className: "fit", title: "Show all of it", onclick: () => this.roll.fit() }, "Fit"), btn({ "aria-label": "Zoom in", onclick: () => this.roll.zoom(1.5) }, "+"))));
    this.ideasHead = h("div", { className: "label" }, fold("ideas", "Ideas"));
    this.head = h("div", { className: "top" }, this.play, this.title, this.bpm, this.ways, h("span", { className: "gap" }), this.loop, h("div", { className: "two met" }, this.met, this.ticks),
      btn({ className: "small", title: "The piece as a file, to open here again", onclick: () => this.pieces.save(piece) }, "Save"), btn({ className: "small", title: "Audio and MIDI, for use elsewhere", onclick: () => this.exporting() }, "Export"), btn({ className: "small done", title: "Put it away. It's under Ideas", onclick: () => this.hide() }, "Done"));
    this.parts = h("div", { className: "parts" }); this.bench = h("div", { className: "bench" }); this.tray = h("div", { className: "tray" });
    this.el.replaceChildren(this.head, this.combo = h("div", { className: "track combo" }, this.comboHead, h("div", { className: "desk" }, this.parts, this.roll.el), this.bench), this.scratch = h("div", { className: "track scratch" }, this.ideasHead, this.tray));
    this.roll.set({ gap: look.gap, tall: look.tall }); this.lay();
    this.piece = piece; this.pieces.open(piece); this.el.hidden = false; this.trayed = null; this.refresh(true); this.follow();
  }
  hide() { if (!this.piece) return; this.float(); this.pieces.close(); this.piece = null; this.el.hidden = true; this.closed?.(); }
  // Tracks are compact unless they're being worked on. Opening one closes the other, unless it's kept open.
  opened(which, on) {
    const l = this.look, was = this.showing(which); if (on === was) return;
    if (was) { if (which === "combo") l.keep = false; l.open = which === "ideas" && l.keep ? "combo" : null; } else l.open = which;
    store.set("roll", l); this.lay();
  }
  showing(which) { return this.look.open === which || (which === "combo" && this.look.keep); }
  lay() {
    for (const [which, el] of [["combo", this.combo], ["ideas", this.scratch]]) { const on = this.showing(which); el.classList.toggle("compact", !on); const f = el.querySelector(".fold"); f.setAttribute("aria-expanded", String(on)); f.title = on ? "Close it up" : "Open it out"; }
    this.kept.setAttribute("aria-pressed", String(!!this.look.keep)); this.roll.set({ compact: !this.showing("combo") }); if (!this.showing("combo")) this.float();
  }
  // Something was done to the piece.
  did(what, join) { this.pieces.touch(this.piece, what, join); this.refresh(); }
  // Something was undone, or done again.
  undone() { this.pieces.store(this.piece); this.pieces.renew(); this.float(); this.refresh(); }
  refresh(fresh = false) {
    if (!this.piece) return;
    if (document.activeElement !== this.title) this.title.value = this.piece.name;
    this.roll.show(this.piece, { fresh }); this.sides(); this.tools(); this.update();
  }
  // What may change by itself: playing, getting ready, the shelf.
  update() {
    const p = this.piece, P = this.pieces; if (!p) return;
    const on = !!P.playing, wait = !!P.waiting; if (this.was && !on && P.ended !== null && P.ended !== undefined) this.at = P.ended; this.was = on;
    this.play.textContent = on ? "❚❚" : wait ? "…" : "▶"; this.play.setAttribute("aria-label", on ? "Pause" : wait ? "Getting ready" : "Play"); this.play.disabled = !p.placed.length;
    const c = p.conductor && p.placed.find((i) => conducts(p, i)); this.bpm.textContent = p.placed.length ? `${Math.round(bpmOf(p))} BPM` : ""; this.bpm.title = c ? `${heard(c).name} conducts: everything follows its beats` : p.conductor ? "The timing of the idea that conducted before" : "No idea here has a clear beat, so it's the metronome's tempo";
    this.ways.hidden = !p.conductor; this.ways.replaceChildren(...[[false, "My timing", "The tempo bends as the conductor was played"], [true, "Steady", "The conductor's drift taken out"]].map(([v, name, title]) => btn({ title, "aria-pressed": String(!!p.steady === v), onclick: () => this.steady(v) }, name)));
    this.loop.setAttribute("aria-pressed", String(!!p.region?.on)); this.lit(); this.shelf();
  }
  lit() { if (this.piece) this.ticks.setAttribute("aria-checked", String(this.ideas.clicking)); }

  // ---- the parts ------------------------------------------------------------------
  sides() {
    const p = this.piece, a = document.activeElement; if (a?.tagName === "INPUT" && this.parts.contains(a) && a.type !== "range") return;
    const had = this.parts.contains(a) ? a.getAttribute("aria-label") : null; if (a?.type === "range" && had) return;
    const flip = (x, key, what) => { if (x[key]) delete x[key]; else x[key] = true; this.did(what); };
    this.parts.replaceChildren(...p.parts.map((x) => {
      const sounds = [...new Set(p.placed.filter((i) => i.part === x.id).map((i) => heard(i).sound.name))].join(", ");
      const one = h("div", { className: "part" }, h("i", { className: "dot" }), h("div", { className: "named" }, h("input", { value: x.name, "aria-label": `Name of ${x.name}`, maxLength: 40, spellcheck: false, onchange: (e) => { x.name = e.target.value.trim() || x.name; e.target.blur(); this.did("the name of a part"); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } }), h("span", { title: sounds }, sounds)),
        btn({ className: "ms", "aria-pressed": String(!!x.muted), "aria-label": `Mute ${x.name}`, title: "Mute", onclick: () => flip(x, "muted", x.muted ? `hearing ${x.name}` : `muting ${x.name}`) }, "M"), btn({ className: "ms", "aria-pressed": String(!!x.solo), "aria-label": `Solo ${x.name}`, title: "Solo", onclick: () => flip(x, "solo", `solo for ${x.name}`) }, "S"),
        h("input", { type: "range", min: 0, max: 1, step: 0.01, value: x.volume ?? 0.8, "aria-label": `Volume of ${x.name}`, title: "Volume. Double-click for as it was played", oninput: (e) => { x.volume = Number(e.target.value); this.pieces.touch(p, `the volume of ${x.name}`, `v ${x.id}`); }, ondblclick: (e) => { x.volume = e.target.value = 0.8; this.pieces.touch(p, `the volume of ${x.name}`); } }));
      one.style.setProperty("--part", colorOf(p, x.id)); return one;
    }), p.parts.length ? "" : h("p", {}, "Each part gets a row here."));
    if (had) [...this.parts.querySelectorAll("button, input")].find((e) => e.getAttribute("aria-label") === had)?.focus({ preventScroll: true });
  }

  // ---- the idea that's chosen --------------------------------------------------------
  tools() {
    const p = this.piece, i = this.chosen, B = this.bench; if (!p || !B) return; if (this.about && this.about !== i?.id) this.float();
    if (!i) { B.replaceChildren(h("p", {}, p.placed.length ? "Click an idea to choose it, or drag it somewhere else. What comes before bar 1 is as good a place as any." : "Drag an idea up here from below, or press its Add. The first one with a clear beat conducts.")); return; }
    const v = heard(i), n = i.versions.length, leads = conducts(p, i), own = v.beats && Math.round(v.beats.bpm * (v.times || 1));
    const by = (d, what) => { move(p, i.id, i.at + d); this.did(what, `m ${i.id}`); }, times = (x, label, title) => btn({ className: "small", title, "aria-label": title, disabled: (v.times || 1) * x > 2 || (v.times || 1) * x < 0.5, onclick: () => { recount(p, i.id, x); this.did("how it's counted"); } }, label);
    const part = h("select", { "aria-label": "Part", onchange: (e) => { const to = e.target.value; e.target.blur(); if (toPart(p, i.id, to)) this.did("its part"); else this.refresh(); } }, p.parts.map((x) => h("option", { value: x.id, selected: x.id === i.part }, x.name)), p.parts.length < PARTS ? h("option", { value: "new" }, "A new part") : null);
    B.replaceChildren(h("b", {}, v.name),
      n > 1 ? h("div", { className: "steps", role: "group", "aria-label": "Version" }, btn({ "aria-label": "Version before", onclick: () => { pick(p, i.id, -1); this.did("choosing a version"); } }, "‹"), h("span", {}, `${i.versions.indexOf(v) + 1} of ${n}`), btn({ "aria-label": "Next version", onclick: () => { pick(p, i.id, 1); this.did("choosing a version"); } }, "›")) : "",
      n > 1 ? btn({ className: "small", title: "Hear it together with the others, in a part of its own", onclick: () => { const o = layer(p, i.id); this.did("layering them"); if (o) this.roll.pick(o.id); } }, "Layer") : "",
      h("div", { className: "steps", role: "group", "aria-label": "Move by a beat" }, btn({ "aria-label": "A beat earlier", title: "A beat earlier (←)", onclick: () => by(-1, "moving it") }, "←"), btn({ "aria-label": "A beat later", title: "A beat later (→)", onclick: () => by(1, "moving it") }, "→")), part,
      leads ? h("span", { className: "facts" }, "Conducts") : btn({ className: "small", disabled: !v.beats, title: v.beats ? "Everything follows this one's beats instead" : "Its beat isn't clear enough to conduct", onclick: () => { if (conduct(p, i.id)) this.did(`${v.name} conducting`); } }, "Make conductor"),
      h("span", { className: "facts", title: leads ? "" : "It follows the conductor's beats, and keeps how it leans between them" }, own ? `${leads ? "" : "Played at "}${own} BPM` : "No clear beat"), times(0.5, "½", "Count it half as fast"), times(2, "×2", "Count it twice as fast"),
      btn({ className: "small", "aria-pressed": String(!!v.quant?.length), onclick: () => this.quantize(i) }, "Quantize"), h("span", { className: "gap" }), btn({ className: "small", title: "Out of the timeline, but kept with the piece (Delete)", onclick: () => this.aside() }, "Set aside"));
  }
  nudge(d) { const i = this.chosen; if (!i) return false; move(this.piece, i.id, i.at + d); this.did(`moving ${heard(i).name}`, `m ${i.id}`); return true; }
  aside() { const i = this.chosen; if (!i) return false; setAside(this.piece, i.id); this.did(`setting ${heard(i).name} aside`); this.pieces.say(`${heard(i).name} waits with the piece, under Not placed yet`, 4000); return true; }
  quantize(i) {
    if (this.about === i.id && this.floating === "quantize") return this.float();
    const v = heard(i); this.float("quantize", `Quantize ${v.name}`, quantizeControls(v.quant?.[0] || null, (q) => { if (q) v.quant = [q]; else delete v.quant; this.did("quantizing", `q ${i.id}`); }), h("p", {}, "The notes you played are kept, so you can change this at any time.")); this.about = i.id;
  }

  // ---- what could go in ---------------------------------------------------------------
  // What belongs to the piece without a place yet, then the ideas on the shelf.
  shelf() {
    const p = this.piece, ideas = this.ideas.list.filter((i) => !i.piece).slice(0, 24), key = JSON.stringify([p.aside.map((i) => [i.id, i.pick, heard(i).name]), ideas.map((i) => [i.id, i.name, i.from, i.to]), Math.round(this.at)]); if (key === this.trayed || this.lifting) return; this.trayed = key;
    const m = p.meter, spot = Math.round(this.at), where = spot % m ? `bar ${barName(Math.floor(spot / m))}, beat ${(((spot % m) + m) % m) + 1}` : `bar ${barName(spot / m)}`;
    const chip = (name, notes, color, put, ...more) => { const c = h("div", { className: "chip" }, h("div", { className: "lift", title: "Drag it onto the timeline" }, h("b", {}, name), sketch(notes, color)), btn({ className: "small", "aria-label": `Add ${name} at ${where}`, title: `Put it at ${where}, where the playhead is`, onclick: () => put(spot) }, "Add"), ...more); this.liftable(c, put); return c; };
    const away = (i) => { const b = btn({ className: "small quiet", "aria-label": `Let go of ${heard(i).name}`, onclick: () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Really?"; return; } letGo(p, i.id); this.did(`letting go of ${heard(i).name}`); } }, "×"); return b; };
    const left = this.tray.scrollLeft;
    this.tray.replaceChildren(h("div", { className: "group" }, h("span", {}, "Not placed yet"), ...(p.aside.length ? p.aside.map((i) => chip(heard(i).name, notesIn(i, p), "#f8f1e4", (at) => this.put(() => bringBack(p, i.id, at)), away(i))) : [h("p", {}, "Alternates can wait here.")])),
      ideas.length ? h("div", { className: "group" }, h("span", {}, "Your ideas"), ...ideas.map((i) => chip(plain(i), this.small(i), "#b9c6dc", (at) => this.bring(i, at), btn({ className: "small quiet", "aria-label": `Keep ${plain(i)} with this piece`, title: "Put it with the piece, without a place yet", onclick: () => this.bring(i, null) }, "Later")))) : "");
    this.tray.scrollLeft = left;
  }
  small(i) { return i.events.reduce((l, [t, b]) => { if ((b[0] & 0xf0) === 0x90 && b[2] && t >= i.from - 1e-6 && t < i.to) l.push({ q: t, e: t + 0.15, n: b[1] }); else if ((b[0] & 0xe0) === 0x80) { const n = l.findLast((x) => x.n === b[1]); if (n && !n.off) { n.e = t; n.off = true; } } return l; }, []); }
  liftable(c, put) {
    const el = c.firstChild; let x = 0, y = 0, ghost = null, on = false;
    const end = () => { on = false; ghost?.remove(); ghost = null; this.lifting = false; this.roll.aim(null); };
    el.addEventListener("pointerdown", (e) => { if (e.button) return; e.preventDefault(); x = e.clientX; y = e.clientY; on = true; el.setPointerCapture(e.pointerId); });
    el.addEventListener("pointermove", (e) => { if (!on || (!ghost && Math.hypot(e.clientX - x, e.clientY - y) < 6)) return; if (!ghost) { const old = el.querySelector("canvas"); ghost = el.cloneNode(true); ghost.className = "ghost"; ghost.querySelector("canvas").getContext("2d").drawImage(old, 0, 0); document.body.append(ghost); this.lifting = true; } ghost.style.transform = `translate(${e.clientX + 8}px, ${e.clientY - 20}px)`; this.roll.aim(e); });
    el.addEventListener("pointerup", (e) => { const q = ghost ? this.roll.aim(e) : null; end(); if (q !== null) put(q); }); el.addEventListener("pointercancel", end);
  }
  // Puts something in, and says what became of it.
  put(fn) {
    const p = this.piece, r = fn(); if (!r) return null;
    this.did(`adding ${heard(r.item).name}`); this.roll.pick(r.item.id); this.tools();
    const v = heard(r.item), bpm = v.beats && Math.round(v.beats.bpm * (v.times || 1)), home = Math.round(bpmOf(p));
    this.pieces.say(r.version ? `${v.name} is another version of what's there. Layer plays them together` : r.conducts ? `${v.name} conducts: ${home} BPM` : bpm && Math.abs(bpm - home) > 3 ? `In ${r.part.name}. Played at ${bpm} BPM, it follows ${home} here` : r.times !== 1 ? `In ${r.part.name}, counted ${r.times === 2 ? "twice" : "half"} as fast to fit` : `In ${r.part.name}`, 5000);
    return r;
  }
  // From the shelf: a copy, with all its tracks. at: a beat, or null to wait with the piece.
  async bring(idea, at) {
    const p = this.piece, list = versionsOf(idea, await this.ideas.tempo(idea), plain(idea)); if (this.piece !== p) return;
    if (at === null) { for (const v of list.reverse()) p.aside.unshift(itemOf([v])); this.did(`keeping ${plain(idea)} with it`); return; }
    this.put(() => { let first = null; for (const v of list) { const r = place(p, itemOf([v]), at); first ??= r; } return first; });
  }
  // Played with the piece open: where it was heard, if the piece was playing, or else it waits.
  played(idea, phrase, name) {
    const p = this.piece, o = phrase.over?.timeline && phrase.over.play.piece === p ? phrase.over.play : null;
    if (o) { const { at, beats } = this.pieces.beatsDuring(o, phrase.start, phrase.end), zero = phrase.start - idea.from, r = playedOver(idea, { at, beats: beats.map((t) => t - zero) }, p.meter, name); return this.put(() => place(p, itemOf([r.version]), at, { count: false })); }
    return this.ideas.tempo(idea).then((t) => { const [v] = versionsOf(idea, t, name); p.aside.unshift(itemOf([v])); if (this.piece === p) this.did(`adding ${name}`); else this.pieces.touch(p, `adding ${name}`); this.pieces.say(`${name} waits under Not placed yet`, 4000); });
  }

  // ---- playing it -----------------------------------------------------------------------
  toggle(from) {
    const P = this.pieces; if (!this.piece) return;
    if (!this.piece.placed.length) return P.say("Put an idea on the timeline first");
    if ((P.playing || P.waiting) && from === undefined) { this.at = P.beat; P.stop(); this.follow(); return; }
    if (from !== undefined) this.at = from;
    P.play(this.at);
  }
  start() { const p = this.piece; this.toggle(p.region?.on ? p.region.from : Math.floor(this.pieces.plan?.from ?? 0)); }
  go(q) { this.at = q; if (this.pieces.playing || this.pieces.waiting) this.pieces.play(q); this.follow(); this.shelf(); }
  skip(d) { const m = this.piece.meter, now = this.pieces.playing ? this.pieces.beat : this.at; this.go((d > 0 ? Math.floor(now / m + 1.001) : Math.ceil(now / m - 1.15)) * m); }
  follow() { this.roll.setHead(this.at); this.roll.follow(this.at); }
  steady(on) { const P = this.pieces, p = this.piece; if (!p.conductor || !!p.steady === on) return; const was = P.playing && P.beat; p.steady = on; P.store(p); P.renew(); if (was) this.at = was; this.refresh(); }
  round(on = !this.piece.region?.on) { const p = this.piece, m = p.meter, plan = this.pieces.plan; if (!p.region) { if (!p.placed.length) return; p.region = { from: Math.floor(plan.from / m + 0.03) * m, to: Math.max(Math.floor(plan.from / m + 0.03) * m + m, Math.ceil(plan.to / m - 0.03) * m), on }; } else p.region = { ...p.region, on }; this.did("the loop"); return on; }
  tick() { this.ideas.setClicking(!this.ideas.clicking); this.lit(); return this.ideas.clicking; }
  frame(dt) {
    if (!this.piece) return;
    const slim = document.body.classList.contains("playing"); if (slim !== this.roll.slim) { this.roll.slim = slim; this.roll.dirty = true; }
    if (this.pieces.playing) { this.at = this.pieces.beat; this.follow(); }
    this.roll.frame(dt);
  }

  // ---- what floats over it -----------------------------------------------------------------
  float(kind = null, title = "", ...kids) {
    this.pop?.remove(); this.pop = this.about = null; this.floating = kind; if (!kind) return;
    this.pop = h("div", { className: "pop", role: "group", "aria-label": title }, h("div", { className: "setting" }, h("b", {}, title), btn({ className: "icon", "aria-label": "Close", onclick: () => this.float() }, "×")), ...kids);
    this.el.append(this.pop);
  }
  metro() { if (this.floating === "metronome") return this.float(); this.float("metronome", "Metronome", ...clickControls(this.click, this.piece.meter, (m) => { this.piece.meter = m; this.did("beats in a bar"); }), h("p", {}, "It clicks on the piece's beats. It's never recorded or saved.")); }
  exporting() {
    if (this.floating === "export") return this.float();
    const what = { mix: true, tracks: false, midi: false, ...store.get("export", {}) }, go = btn({ className: "small main" }, "Export"), any = () => { go.disabled = !what.mix && !what.tracks && !what.midi; };
    const box = (key, name, about) => h("label", { className: "setting" }, h("div", {}, h("div", {}, name), h("span", {}, about)), h("input", { type: "checkbox", checked: what[key], onchange: (e) => { what[key] = e.target.checked; store.set("export", what); any(); } })); any();
    go.addEventListener("click", () => { this.pieces.stop(); this.float(); this.pieces.export(this.piece, what); });
    this.float("export", "Export", box("mix", "The whole piece", "One WAV, as you hear it"), box("tracks", "Each part", "A WAV for each, at its volume"), box("midi", "MIDI", "A file for each part"), h("p", {}, "They all start at the bar the first idea is in, so they line up elsewhere."), go);
  }
}
// A looped piece as one of these. The looped one stays as it is.
export const converted = async (idea, ideas) => fromLooped(idea, await ideas.tempo(idea), idea.name);
