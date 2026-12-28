// The window for a piece (timeline.js): its four tracks, what can be done to the
// idea that's chosen, and beside them the ideas that could go in. Playing puts
// all of it away but the thin coloured lines of what's sounding.
import { h, store } from "./dom.js";
import { clickControls } from "./click-panel.js";
import { quantizeControls } from "./quantize-panel.js";
import { Roll, colorOf, sketch } from "./roll.js";
import { barName, bpmOf, bringBack, conduct, conducts, fromLooped, heard, itemOf, layer, letGo, move, nameOf, notesIn, onTrack, pick, place, playedOver, recount, setAside, setSound, setTempo, soundOf, versionsOf } from "./timeline.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);
const plain = (idea) => idea.name.replace(`${idea.sound.name} `, "");

export class Workspace {
  constructor(el, pieces, click, ideas) {
    Object.assign(this, { el, pieces, click, ideas, piece: null, at: 0, track: null, sounds: () => [] });
    new ResizeObserver(() => { if (this.piece) document.body.style.setProperty("--bar", `${el.offsetHeight}px`); }).observe(el);
    el.addEventListener("click", (e) => { if (e.detail) e.target.closest?.("button:not(.idea)")?.blur(); });   // so Space goes on meaning play
    this.roll = new Roll({
      seek: (q) => this.go(q),
      choose: () => this.tools(),
      track: (id) => this.choose(id),
      moved: (id, at, part) => { const name = heard(this.item(id)).name, i = move(this.piece, id, at, { part }); this.did(`moving ${name}`); this.roll.pick(i.id); if (i.id !== id) this.pieces.say(`${name} is another version of what's there. Layer plays them both`, 5000); },
      stretch: (from, to) => { this.piece.region = { from, to, on: true }; this.did("the loop"); this.pieces.say(`Bars ${barName(from / this.piece.meter)} to ${barName(to / this.piece.meter - 1)} go round. Loop turns that off`, 4000); },
    });
    this.roll.tall = store.get("trackHeight", 96);
  }
  item(id = this.roll.chosen) { return this.piece?.placed.find((i) => i.id === id) || null; }
  get chosen() { return this.item(); }

  show(piece) {
    if (this.piece === piece) return;
    this.hide(); this.at = 0; this.choose(null);
    this.play = btn({ className: "play", onclick: () => this.toggle() });
    this.title = h("input", { className: "title", value: piece.name, "aria-label": "Name of the piece", maxLength: 60, spellcheck: false, onchange: (e) => { piece.name = e.target.value.trim() || piece.name; e.target.value = piece.name; this.did("the name"); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } });
    this.bpm = h("input", { type: "number", min: 20, max: 300, step: 1, "aria-label": "Tempo in BPM", onchange: (e) => { const was = bpmOf(piece); if (Number(e.target.value) !== was && setTempo(piece, Number(e.target.value))) this.did("the tempo"); else this.update(); e.target.blur(); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } });
    this.ways = btn({ className: "small", onclick: () => this.steady(!piece.steady) }, "Follow my timing");
    this.loop = btn({ className: "small", title: "Play a stretch over and over. Drag along the bar numbers to choose it", onclick: () => this.round() }, "Loop");
    this.met = btn({ className: "small", title: "The metronome's sound, volume and beats in a bar", onclick: () => this.metro() }, "Metronome"); this.ticks = btn({ className: "switch", role: "switch", "aria-label": "Metronome", title: "Metronome on or off (R)", onclick: () => this.tick() });
    this.head = h("div", { className: "top" }, this.play, this.title, h("label", { className: "tempo" }, this.bpm, "BPM"), this.ways, h("span", { className: "gap" }), this.loop, h("div", { className: "two met" }, this.met, this.ticks),
      btn({ className: "small", title: "The piece as a file, to open here again", onclick: () => this.pieces.save(piece) }, "Save"), btn({ className: "small", title: "Audio and MIDI, for use elsewhere", onclick: () => this.exporting() }, "Export"), btn({ className: "small done", title: "Put it away. It's under Ideas", onclick: () => this.hide() }, "Done"));
    const sight = h("div", { className: "sight" }, h("label", { className: "tallness", title: "How tall the tracks are" }, "Height", h("input", { type: "range", min: 64, max: 240, step: 4, value: this.roll.tall, "aria-label": "Height of the tracks", oninput: (e) => { this.roll.size(Number(e.target.value)); store.set("trackHeight", this.roll.tall); this.sizes(); } })),
      h("div", { className: "steps", role: "group", "aria-label": "Zoom" }, btn({ "aria-label": "Zoom out", onclick: () => this.roll.zoom(1 / 1.5) }, "−"), btn({ className: "fit", title: "Show all of it", onclick: () => this.roll.fit() }, "Fit"), btn({ "aria-label": "Zoom in", onclick: () => this.roll.zoom(1.5) }, "+")));
    this.parts = h("div", { className: "parts" }); this.bench = h("div", { className: "bench" }); this.tray = h("div", { className: "tray", tabIndex: -1 });
    this.el.replaceChildren(h("div", { className: "main" }, this.head, this.desk = h("div", { className: "desk" }, h("i", { className: "corner" }), this.roll.ruler, this.parts, this.roll.el), h("div", { className: "foot" }, this.bench, sight)), this.tray); this.sizes(); this.desk.addEventListener("scroll", () => this.desk.classList.toggle("scrolled", this.desk.scrollTop > 0), { passive: true });
    this.piece = piece; this.pieces.open(piece); this.el.hidden = false; this.trayed = null; this.refresh(true); this.follow();
  }
  hide() { if (!this.piece) return; this.float(); this.pieces.close(); this.piece = null; this.el.hidden = true; this.closed?.(); }
  // Something was done to the piece.
  did(what, join) {
    const by = this.pieces.touch(this.piece, what, join);
    if (by) { this.at += by; this.roll.shift(by); const n = by / this.piece.meter; this.pieces.say(`That's bar 1 now. The rest moved along ${n === 1 ? "a bar" : `${n} bars`}`, 4000); }
    this.refresh();
  }
  sizes() { this.desk.style.setProperty("--tall", `${this.roll.tall}px`); }
  // The track that Add uses. Choosing it again lets go of it.
  choose(id) { this.track = this.roll.track2 = id && id !== this.track ? id : null; this.roll.dirty = true; if (this.piece) { this.sides(); this.shelf(); } }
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
    const c = p.conductor && p.placed.find((i) => conducts(p, i)), clear = p.tempo || p.conductor; if (document.activeElement !== this.bpm) this.bpm.value = String(Math.round(bpmOf(p) * 10) / 10);
    this.bpm.parentElement.title = !p.steady && p.conductor ? "It bends as an idea was played. Type a number for one steady tempo" : clear || !p.placed.length ? "The tempo. Type another to change it" : "No idea here has a clear beat, so this is the metronome's tempo";
    this.ways.hidden = !p.conductor; this.ways.setAttribute("aria-pressed", String(!p.steady)); this.ways.title = c ? `The tempo bends as ${heard(c).name} was played (Q)` : "The tempo bends as it was played (Q)";
    this.loop.setAttribute("aria-pressed", String(!!p.region?.on)); this.lit(); this.shelf();
  }
  lit() { if (this.piece) this.ticks.setAttribute("aria-checked", String(this.ideas.clicking)); }

  // ---- the tracks -----------------------------------------------------------------
  sides() {
    const p = this.piece, a = document.activeElement, had = this.parts.contains(a) ? a.getAttribute("aria-label") : null; if (had && a.matches("input, select")) return;
    const flip = (x, key, what) => { if (x[key]) delete x[key]; else x[key] = true; this.did(what); };
    this.parts.replaceChildren(...p.parts.map((x, k) => {
      const name = nameOf(p, x), sound = soundOf(p, x), empty = !onTrack(p, x.id).length, on = this.track === x.id;
      const one = h("div", { className: "part", onclick: (e) => { if (!e.target.closest("button, input, select")) this.choose(x.id); } }, h("div", { className: "named" },
        btn({ className: "dot", "aria-pressed": String(on), "aria-label": `Choose ${name}`, title: on ? "Add puts ideas here" : "Choose it, and Add puts ideas here", onclick: () => this.choose(x.id) }),
        h("input", { value: x.name || "", placeholder: name, "aria-label": `Name of ${name}`, maxLength: 40, spellcheck: false, onchange: (e) => { const to = e.target.value.trim(); if (to) x.name = to; else delete x.name; e.target.blur(); this.did("the name of a track"); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } })),
        this.instrument(x, name, empty && !x.picked ? null : sound),
        h("div", { className: "level" }, btn({ className: "ms", "aria-pressed": String(!!x.muted), "aria-label": `Mute ${name}`, title: "Mute", onclick: () => flip(x, "muted", x.muted ? `hearing ${name}` : `muting ${name}`) }, "M"), btn({ className: "ms", "aria-pressed": String(!!x.solo), "aria-label": `Solo ${name}`, title: "Solo", onclick: () => flip(x, "solo", `solo for ${name}`) }, "S"),
          h("input", { type: "range", min: 0, max: 1, step: 0.01, value: x.volume ?? 0.8, "aria-label": `Volume of ${name}`, title: "Volume. Double-click for as it was played", oninput: (e) => { x.volume = Number(e.target.value); this.pieces.touch(p, `the volume of ${name}`, `v ${x.id}`); }, onchange: (e) => e.target.blur(), ondblclick: (e) => { x.volume = e.target.value = 0.8; this.pieces.touch(p, `the volume of ${name}`); } })));
      one.style.setProperty("--part", colorOf(p, x.id)); one.classList.toggle("on", on); one.classList.toggle("empty", empty); return one;
    }));
    if (had) [...this.parts.querySelectorAll("button, input")].find((e) => e.getAttribute("aria-label") === had)?.focus({ preventScroll: true });
  }
  // What the whole track is played on. The list is long, so it's only filled in when it's wanted.
  instrument(x, name, sound) {
    const el = h("select", { "aria-label": `Instrument of ${name}`, title: "The instrument for everything on this track" }, h("option", { value: "" }, sound ? sound.name : "Any instrument"));
    const fill = () => { if (el.options.length > 1) return; for (const [k, s] of this.sounds().entries()) if (s.name !== sound?.name) el.append(h("option", { value: k }, s.name)); };
    el.addEventListener("pointerdown", fill); el.addEventListener("focus", fill);
    el.addEventListener("change", () => { const s = this.sounds()[Number(el.value)]; el.blur(); if (el.value === "" || !s) return; setSound(x, s); this.did(`the instrument of ${name}`); });
    return el;
  }

  // ---- the idea that's chosen --------------------------------------------------------
  tools() {
    const p = this.piece, i = this.chosen, B = this.bench; if (!p || !B) return; if (this.about && this.about !== i?.id) this.float();
    if (!i) { B.replaceChildren(h("p", {}, p.placed.length ? "Click an idea to choose it, or drag it somewhere else." : "Drag an idea onto a track, or press its Add. The first one with a clear beat sets the tempo.")); return; }
    const v = heard(i), n = i.versions.length, leads = conducts(p, i) && !p.steady, own = v.beats && Math.round(v.beats.bpm * (v.times || 1));
    const times = (x, label, title) => btn({ className: "small", title, "aria-label": title, disabled: (v.times || 1) * x > 2 || (v.times || 1) * x < 0.5, onclick: () => { recount(p, i.id, x); this.did("how it's counted"); } }, label);
    B.replaceChildren(h("b", {}, v.name),
      n > 1 ? h("div", { className: "steps", role: "group", "aria-label": "Version" }, btn({ "aria-label": "Version before", onclick: () => { pick(p, i.id, -1); this.did("choosing a version"); } }, "‹"), h("span", {}, `${i.versions.indexOf(v) + 1} of ${n}`), btn({ "aria-label": "Next version", onclick: () => { pick(p, i.id, 1); this.did("choosing a version"); } }, "›")) : "",
      n > 1 ? btn({ className: "small", title: "Hear it together with the others, on a track of its own", onclick: () => { const o = layer(p, i.id); if (!o) return this.pieces.say("There's no empty track to put it on"); this.did("layering them"); this.roll.pick(o.id); } }, "Layer") : "",
      p.steady || leads ? "" : btn({ className: "small", disabled: !v.beats, title: v.beats ? "Everything follows this one's timing instead" : "Its beat isn't clear enough to follow", onclick: () => { if (conduct(p, i.id)) this.did(`following ${v.name}`); } }, "Follow this one"),
      h("span", { className: "facts", title: leads ? "" : "What it was played at. Here it goes at the piece's tempo, and keeps how it leans between beats" }, leads ? "Followed" : own ? `${own} BPM` : "No clear beat"), times(0.5, "½", "Count it half as fast"), times(2, "×2", "Count it twice as fast"),
      btn({ className: "small", "aria-pressed": String(!!v.quant?.length), onclick: () => this.quantize(i) }, "Quantize"), h("span", { className: "gap" }), btn({ className: "small", title: "Off the track, but kept with the piece (Delete)", onclick: () => this.aside() }, "Take off"));
  }
  nudge(d) { const i = this.chosen; if (!i) return false; move(this.piece, i.id, i.at + d, { join: false }); this.did(`moving ${heard(i).name}`, `m ${i.id}`); return true; }
  // To the track above or below.
  climb(d) { const i = this.chosen, p = this.piece, to = i && p.parts[p.parts.findIndex((x) => x.id === i.part) + d]; if (!i) return false; if (to) { move(p, i.id, i.at, { part: to.id, join: false }); this.did(`moving ${heard(i).name}`, `m ${i.id}`); } return true; }
  aside() { const i = this.chosen; if (!i) return false; setAside(this.piece, i.id); this.did(`taking ${heard(i).name} off`); this.pieces.say(`${heard(i).name} is kept with ${this.piece.name}`, 4000); return true; }
  quantize(i) {
    if (this.about === i.id && this.floating === "quantize") return this.float();
    const v = heard(i); this.float("quantize", `Quantize ${v.name}`, quantizeControls(v.quant?.[0] || null, (q) => { if (q) v.quant = [q]; else delete v.quant; this.did("quantizing", `q ${i.id}`); }), h("p", {}, "The notes you played are kept, so you can change this at any time.")); this.about = i.id;
  }

  // ---- what could go in ---------------------------------------------------------------
  // What's kept with the piece but isn't on a track, then the ideas on the shelf.
  shelf() {
    const p = this.piece, ideas = this.ideas.list.filter((i) => !i.piece).slice(0, 60), to = p.parts.find((x) => x.id === this.track), key = JSON.stringify([p.name, p.aside.map((i) => [i.id, i.pick, heard(i).name]), ideas.map((i) => [i.id, i.name, i.from, i.to]), Math.round(this.at), this.track]); if (key === this.trayed || this.lifting) return; this.trayed = key;
    const m = p.meter, spot = Math.max(0, Math.round(this.at)), where = `${spot % m ? `bar ${barName(Math.floor(spot / m))}, beat ${(spot % m) + 1}` : `bar ${barName(spot / m)}`}`, on = to ? nameOf(p, to) : "the first empty track";
    const row = (name, about, notes, put, ...more) => { const c = h("div", { className: "row" }, h("div", { className: "lift", title: "Drag it onto a track" }, sketch(notes, "#cfd8ea"), h("div", {}, h("b", {}, name), h("small", {}, about))), btn({ className: "small", "aria-label": `Add ${name} at ${where}`, title: `Put it on ${on} at ${where}, where the playhead is`, onclick: () => put({ at: spot, part: this.track }) }, "Add"), ...more); this.liftable(c, put); return c; };
    const long = (v) => `${Math.floor((v.to - v.from) / 60)}:${String(Math.round((v.to - v.from) % 60)).padStart(2, "0")}`, top = this.tray.scrollTop;
    const away = (i) => { const b = btn({ className: "small quiet", "aria-label": `Let go of ${heard(i).name}`, onclick: () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Really?"; return; } letGo(p, i.id); this.did(`letting go of ${heard(i).name}`); } }, "×"); return b; };
    this.tray.replaceChildren(h("h3", {}, `Kept with ${p.name}`), ...(p.aside.length ? p.aside.map((i) => row(heard(i).name, `${long(heard(i))} · ${heard(i).sound.name}`, notesIn(i, p), (o) => this.put(() => bringBack(p, i.id, o.at, o)), away(i))) : [h("p", {}, "Alternates can wait here, and what you take off a track.")]),
      h("h3", {}, "Your ideas"), ...(ideas.length ? ideas.map((i) => row(plain(i), `${long(i)} · ${i.sound.name}`, this.small(i), (o) => this.bring(i, o), btn({ className: "small quiet", "aria-label": `Keep ${plain(i)} with this piece`, title: "Keep it with this piece, without putting it on a track", onclick: () => this.bring(i, null) }, "Later"))) : [h("p", {}, "What you keep is here.")]));
    this.tray.scrollTop = top;
  }
  small(i) { return i.events.reduce((l, [t, b]) => { if ((b[0] & 0xf0) === 0x90 && b[2] && t >= i.from - 1e-6 && t < i.to) l.push({ q: t, e: t + 0.15, n: b[1] }); else if ((b[0] & 0xe0) === 0x80) { const n = l.findLast((x) => x.n === b[1]); if (n && !n.off) { n.e = t; n.off = true; } } return l; }, []); }
  liftable(c, put) {
    const el = c.firstChild; let x = 0, y = 0, ghost = null, on = false;
    const end = () => { on = false; ghost?.remove(); ghost = null; this.lifting = false; this.roll.aim(null); };
    el.addEventListener("pointerdown", (e) => { if (e.button) return; e.preventDefault(); x = e.clientX; y = e.clientY; on = true; el.setPointerCapture(e.pointerId); });
    el.addEventListener("pointermove", (e) => { if (!on || (!ghost && Math.hypot(e.clientX - x, e.clientY - y) < 6)) return; if (!ghost) { const old = el.querySelector("canvas"); ghost = el.cloneNode(true); ghost.className = "ghost"; ghost.querySelector("canvas").getContext("2d").drawImage(old, 0, 0); document.body.append(ghost); this.lifting = true; } ghost.style.transform = `translate(${e.clientX + 8}px, ${e.clientY - 20}px)`; this.roll.aim(e); });
    el.addEventListener("pointerup", (e) => { const o = ghost ? this.roll.aim(e) : null; end(); if (o) put({ ...o, drop: true }); }); el.addEventListener("pointercancel", end);
  }
  // Puts something in, and says what became of it.
  put(fn) {
    const p = this.piece, r = fn(); if (!r) { this.refresh(); this.pieces.say(this.track ? "There's something there already, and no track is empty. Drag it to where you want it" : "No track is empty. Choose one that has room, or drag it to where you want it", 6000); return null; }
    this.did(`adding ${heard(r.item).name}`); this.roll.pick(r.item.id); this.tools();
    const v = heard(r.item), bpm = v.beats && Math.round(v.beats.bpm * (v.times || 1)), home = Math.round(bpmOf(p));
    const on = nameOf(p, r.part); this.pieces.say(r.version ? `${v.name} is another version of what's there. Layer plays them both` : r.first ? `On ${on}. It sets the tempo: ${home} BPM` : !bpm && p.placed.length === 1 && !p.tempo ? `On ${on}. Its beat isn't clear, so this is the metronome's tempo, ${home} BPM` : r.times !== 1 ? `On ${on}, counted ${r.times === 2 ? "twice" : "half"} as fast to fit` : bpm && Math.abs(bpm - home) > 3 ? `On ${on}. Played at ${bpm} BPM, it goes at ${home} here` : `On ${on}`, 5000);
    return r;
  }
  // From the shelf: a copy, with all its tracks. o: { at, part, drop }, or null to wait with the piece.
  async bring(idea, o) {
    const p = this.piece, list = versionsOf(idea, await this.ideas.tempo(idea), plain(idea)); if (this.piece !== p) return;
    if (!o) { for (const v of list.reverse()) p.aside.unshift(itemOf([v])); this.did(`keeping ${plain(idea)} with it`); return; }
    this.put(() => { let first = null; for (const [k, v] of list.entries()) { const i = itemOf([v]), r = place(p, i, o.at, k ? {} : o); if (!r && !k) return null; if (!r) p.aside.push(i); first ??= r; } return first; });
  }
  // Played with the piece open: where it was heard, if the piece was playing, or else it waits.
  played(idea, phrase, name) {
    const p = this.piece, o = phrase.over?.timeline && phrase.over.play.piece === p ? phrase.over.play : null;
    if (o) { const { at, beats } = this.pieces.beatsDuring(o, phrase.start, phrase.end), zero = phrase.start - idea.from, r = playedOver(idea, { at, beats: beats.map((t) => t - zero) }, p.meter, name), i = itemOf([r.version]); if (this.put(() => place(p, i, at, { part: this.track, count: false }))) return; p.aside.unshift(i); this.did(`adding ${name}`); return this.pieces.say(`${name} is kept with ${p.name}: no track has room there. It was played at bar ${barName(Math.floor(at / p.meter))}`, 6000); }
    return this.ideas.tempo(idea).then((t) => { const [v] = versionsOf(idea, t, name); p.aside.unshift(itemOf([v])); if (this.piece === p) this.did(`adding ${name}`); else this.pieces.touch(p, `adding ${name}`); this.pieces.say(`${name} is kept with ${p.name}`, 4000); });
  }

  // ---- playing it -----------------------------------------------------------------------
  toggle(from) {
    const P = this.pieces; if (!this.piece) return;
    if (!this.piece.placed.length) return P.say("Put an idea on a track first");
    if ((P.playing || P.waiting) && from === undefined) { this.at = P.beat; P.stop(); this.follow(); return; }
    if (from !== undefined) this.at = from;
    P.play(this.at);
  }
  start() { const p = this.piece; this.toggle(p.region?.on ? p.region.from : Math.min(0, this.pieces.plan?.from ?? 0)); }
  go(q) { q = Math.max(Math.min(0, this.pieces.plan?.from ?? 0), q); this.at = q; if (this.pieces.playing || this.pieces.waiting) this.pieces.play(q); this.follow(); this.shelf(); }
  skip(d) { const m = this.piece.meter, now = this.pieces.playing ? this.pieces.beat : this.at; this.go((d > 0 ? Math.floor(now / m + 1.001) : Math.ceil(now / m - 1.15)) * m); }
  follow() { this.roll.setHead(this.at); this.roll.follow(this.at); }
  steady(on) { const P = this.pieces, p = this.piece; if (!p.conductor || !!p.steady === on) return; const was = P.playing && P.beat; p.steady = on; if (on) p.tempo ??= Math.round(p.conductor.bpm); P.store(p); P.renew(); if (was) this.at = was; this.refresh(); }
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
    this.float("export", "Export", box("mix", "The whole piece", "One WAV, as you hear it"), box("tracks", "Each track", "A WAV for each, at its volume"), box("midi", "MIDI", "A file for each track"), h("p", {}, "They all start at bar 1, so they line up elsewhere."), go);
  }
}
// A looped piece as one of these. The looped one stays as it is.
export const converted = async (idea, ideas) => fromLooped(idea, await ideas.tempo(idea), idea.name);
