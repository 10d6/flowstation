// The window for a piece (timeline.js): its four tracks, what can be done to the
// idea that's chosen, and beside them the ideas that could go in. Playing puts
// all of it away but the thin coloured lines of what's sounding.
import { h, store } from "./dom.js";
import { clickControls } from "./click-panel.js";
import { quantizeControls } from "./quantize-panel.js";
import { Roll, colorOf } from "./roll.js";
import { ScratchPanel } from "./scratch-panel.js";
import { spotIn } from "./scratch.js";
import { barName, bpmOf, bringBack, conduct, conducts, emptyTrack, fromLooped, heard, itemOf, labelOf, layer, letGo, move, nameOf, onTrack, pick, place, playedOver, recount, setAside, setSound, setTempo, soundOf, trim, versionsOf } from "./timeline.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);

export class Workspace {
  constructor(el, pieces, click, ideas, scratch) {
    Object.assign(this, { el, pieces, click, ideas, scratch, kepts: new WeakMap(), piece: null, at: 0, track: null, sounds: () => [] });
    new ResizeObserver(() => { if (this.piece) document.body.style.setProperty("--bar", `${el.offsetHeight}px`); }).observe(el);
    el.addEventListener("click", (e) => { const a = document.activeElement; if (e.detail && el.contains(a) && a.matches("button:not(.idea, .take)")) a.blur(); });   // so Space goes on meaning play
    this.roll = new Roll({
      seek: (q) => this.go(q),
      choose: (id) => { if (id) this.panel.choose(null); this.tools(); },
      track: (id) => this.choose(id),
      moved: (id, at, part) => { const name = heard(this.item(id)).name, r = move(this.piece, id, at, { part }); this.did(`moving ${name}`); this.roll.pick(r.item.id); this.switched(r); if (r.merged) this.pieces.say("They're one idea now, with the notes of both. Ctrl Z parts them", 5000); },
      trimmed: (id, end, q) => { const name = heard(this.item(id)).name; if (trim(this.piece, id, end, q)) this.did(`where ${name} ${end === "from" ? "starts" : "ends"}`); else this.refresh(); },
      stretch: (from, to) => { this.piece.region = { from, to, on: true }; this.did("the loop"); this.pieces.say(`Bars ${barName(from / this.piece.meter)} to ${barName(to / this.piece.meter - 1)} go round. Loop turns that off`, 4000); },
      sized: (l) => this.sizes(l),
    });
    this.roll.tall = store.get("trackHeight", 72);
    this.panel = new ScratchPanel({
      scratch, ideas, say: (t) => pieces.say(t, 4000), piece: () => this.piece, pieceName: (p) => pieces.list.find((x) => x.id === p.id)?.name, stopPiece: () => { if (pieces.playing || pieces.waiting) this.toggle(); },
      where: (i) => this.where(i), put: (i, o) => this.bring(i, o || undefined), keep: (i) => this.bring(i, null), asPiece: (i) => this.asPiece(i), onTrack: (i) => this.isOn(i), aim: (e) => this.roll.aim(e), picked: () => { this.roll.pick(null); },
      kept: () => this.kept(), putKept: (i, o) => this.put((at) => bringBack(this.piece, i.item, at.at, at), o || this.spot(), i.name), dropKept: (i) => { letGo(this.piece, i.item); this.did(`letting go of ${i.name}`); },
    });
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
      this.files = h("div", { className: "two" }, btn({ className: "small", title: "The piece as a file, to open here again", onclick: () => this.pieces.save(piece) }, "Save"), btn({ className: "small", title: "Audio and MIDI, for use elsewhere", onclick: () => this.exporting() }, "Export"), btn({ className: "small done", title: "Close it, and start a new one. It stays under Pieces", onclick: () => { this.hide(); this.pieces.say(`${piece.name} is under Pieces. This is a new one`, 4000); } }, "Done")));
    const sight = this.sight = h("div", { className: "sight" }, h("label", { className: "tallness", title: "How tall the tracks are" }, "Height", h("input", { type: "range", min: 48, max: 240, step: 4, value: this.roll.tall, "aria-label": "Height of the tracks", oninput: (e) => { this.roll.size(Number(e.target.value)); store.set("trackHeight", this.roll.tall); } })),
      h("div", { className: "steps", role: "group", "aria-label": "Zoom" }, btn({ "aria-label": "Zoom out", onclick: () => this.roll.zoom(1 / 1.5) }, "−"), btn({ className: "fit", title: "Show all of it", onclick: () => this.roll.fit() }, "Fit"), btn({ "aria-label": "Zoom in", onclick: () => this.roll.zoom(1.5) }, "+")));
    this.parts = h("div", { className: "parts" }); this.bench = h("div", { className: "bench" }); this.panel.key = null;
    this.el.replaceChildren(h("div", { className: "main" }, this.head, this.desk = h("div", { className: "desk" }, h("i", { className: "corner" }), this.roll.ruler, this.parts, this.roll.el), h("div", { className: "foot" }, this.bench, sight)), this.panel.el); this.desk.addEventListener("scroll", () => this.desk.classList.toggle("scrolled", this.desk.scrollTop > 0), { passive: true });
    this.piece = piece; this.pieces.open(piece); this.el.hidden = false; this.refresh(true); this.follow();
  }
  hide() { if (!this.piece) return; this.float(); this.pieces.close(); this.click.armed = null; const was = this.piece; this.piece = null; this.panel.chosen.clear(); this.el.hidden = true; this.closed?.(was); }
  // Something was done to the piece.
  did(what, join) {
    const new2 = !this.pieces.has(this.piece), by = this.pieces.touch(this.piece, what, join); if (new2 && this.pieces.has(this.piece)) this.began?.(this.piece);
    if (by) { this.at += by; this.roll.shift(by); const n = by / this.piece.meter; this.pieces.say(`That's bar 1 now. The rest moved along ${n === 1 ? "a bar" : `${n} bars`}`, 4000); }
    this.refresh();
  }
  sizes(l = this.roll.talls) { for (const [k, el] of [...(this.parts?.children || [])].entries()) if (l[k]) el.style.height = `${l[k]}px`; }
  // The track that Add uses. Choosing it again lets go of it.
  choose(id) { this.track = this.roll.track2 = id && id !== this.track ? id : null; this.roll.dirty = true; if (this.piece) { this.sides(); this.panel.update(); } }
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
    this.loop.setAttribute("aria-pressed", String(!!p.region?.on)); this.loop.hidden = this.sight.hidden = !p.placed.length; this.files.hidden = !P.has(p); this.keepTime(); this.lit(); this.panel.update();
  }
  // The metronome goes by what's playing back. When nothing is, it goes by itself at the piece's tempo: at once, or
  // from the first note that's played. One that listens does so until the piece has a tempo.
  keepTime() {
    const c = this.click, p = this.piece, P = this.pieces, blank = p && !p.tempo && !p.placed.length; if (!p) return;
    if (blank && !P.has(p)) { p.bpm = c.bpm; p.meter = c.meter; }
    if (!this.ideas.clicking || P.playing || P.waiting || this.ideas.playing) { if (c.running || c.armed) c.stop(); return; }
    const listen = blank && c.mode !== "set", wait = c.starts === "play", own = { bpm: bpmOf(p), meter: p.meter };
    if (listen ? c.ears : !c.ears && (wait ? c.armed : c.free && !c.armed)) { if (!listen) c.retime(own.bpm, own.meter); return; }
    c.stop(); c.start(performance.now() / 1000, { ...own, listen, wait });
  }
  // What it's doing, in words. It can be on and silent, and that should never look like a fault.
  get timing() { const c = this.click; return !this.ideas.clicking ? "Metronome off" : this.pieces.playing || this.ideas.playing ? "Metronome on" : c.ears ? "Metronome on. Play, and it joins in when it's sure of your tempo" : c.armed ? `Metronome on. It starts when you play, at ${Math.round(c.armed.bpm)} BPM` : `Metronome on, at ${Math.round(bpmOf(this.piece))} BPM`; }
  lit() { if (this.piece) this.ticks.setAttribute("aria-checked", String(this.ideas.clicking)); }

  // ---- the tracks -----------------------------------------------------------------
  sides() {
    const p = this.piece, a = document.activeElement, had = this.parts.contains(a) ? a.getAttribute("aria-label") : null; if (had && a.matches("input, select")) return;
    const flip = (x, key, what) => { if (x[key]) delete x[key]; else x[key] = true; this.did(what); };
    this.parts.replaceChildren(...p.parts.map((x, k) => {
      const name = nameOf(p, x), sound = soundOf(p, x), empty = !onTrack(p, x.id).length, on = this.track === x.id;
      const one = h("div", { className: "part", onclick: (e) => { if (!e.target.closest("button, input, select")) this.choose(x.id); } }, h("div", { className: "named" },
        btn({ className: "dot", "aria-pressed": String(on), "aria-label": `Choose ${name}`, title: on ? "Ideas are added here" : "Choose it, and ideas are added here", onclick: () => this.choose(x.id) }),
        h("input", { value: x.name || "", placeholder: name, "aria-label": `Name of ${name}`, maxLength: 40, spellcheck: false, onchange: (e) => { const to = e.target.value.trim(); if (to) x.name = to; else delete x.name; e.target.blur(); this.did("the name of a track"); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } }), btn({ className: "ms", "aria-pressed": String(!!x.muted), "aria-label": `Mute ${name}`, title: "Mute", onclick: () => flip(x, "muted", x.muted ? `hearing ${name}` : `muting ${name}`) }, "M"), btn({ className: "ms", "aria-pressed": String(!!x.solo), "aria-label": `Solo ${name}`, title: "Solo", onclick: () => flip(x, "solo", `solo for ${name}`) }, "S")),
        h("div", { className: "level" }, this.instrument(x, name, empty && !x.picked ? null : sound), h("input", { type: "range", min: 0, max: 1, step: 0.01, value: x.volume ?? 0.8, "aria-label": `Volume of ${name}`, title: "Volume. Double-click for as it was played", oninput: (e) => { x.volume = Number(e.target.value); this.pieces.touch(p, `the volume of ${name}`, `v ${x.id}`); }, onchange: (e) => e.target.blur(), ondblclick: (e) => { x.volume = e.target.value = 0.8; this.pieces.touch(p, `the volume of ${name}`); } })));
      one.style.setProperty("--part", colorOf(p, x.id)); one.classList.toggle("on", on); one.classList.toggle("empty", empty); one.classList.toggle("picked", !!x.picked); return one;
    })); this.sizes();
    if (had) [...this.parts.querySelectorAll("button, input")].find((e) => e.getAttribute("aria-label") === had)?.focus({ preventScroll: true });
  }
  // What the whole track is played on. The list is long, so it's only filled in when it's wanted.
  instrument(x, name, sound) {
    const el = h("select", { "aria-label": `Instrument of ${name}`, title: "The instrument for everything on this track" }, h("option", { value: "" }, sound ? sound.name : "Instrument"));
    const fill = () => { if (el.options.length > 1) return; for (const [k, s] of this.sounds().entries()) if (s.name !== sound?.name) el.append(h("option", { value: k }, s.name)); };
    el.addEventListener("pointerdown", fill); el.addEventListener("focus", fill);
    el.addEventListener("change", () => { const s = this.sounds()[Number(el.value)]; el.blur(); if (el.value === "" || !s) return; setSound(x, s); this.did(`the instrument of ${name}`); });
    return el;
  }

  // ---- the idea that's chosen --------------------------------------------------------
  tools() {
    const p = this.piece, i = this.chosen, B = this.bench; if (!p || !B) return; if (this.about && this.about !== i?.id) this.float();
    if (!i) { B.replaceChildren(h("p", {}, p.placed.length ? "Click an idea to choose it. Drag it to move it, or its edge to trim it." : "Play something, and it's in Scratch. Drag an idea from there onto a track to start a piece.")); return; }
    const v = heard(i), n = i.versions.length, leads = conducts(p, i) && !p.steady, own = v.beats && Math.round(v.beats.bpm * (v.times || 1));
    const times = (x, label, title) => btn({ className: "small", title, "aria-label": title, disabled: (v.times || 1) * x > 2 || (v.times || 1) * x < 0.5, onclick: () => { recount(p, i.id, x); this.did("how it's counted"); } }, label);
    B.replaceChildren(h("b", { title: v.merged ? `${v.name}, and ${v.merged.join(", ")}` : v.name }, labelOf(v)),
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
  // What's kept with the piece, as ideas that can be heard.
  kept() { return this.piece.aside.map((x) => { const v = heard(x); let i = this.kepts.get(v); if (!i) this.kepts.set(v, (i = { ...v, id: x.id, item: x.id, layers: undefined, starts: [v.from], given: undefined })); i.from = v.from; i.to = v.to; return i; }); }
  // The track an idea in scratch is on, or another piece's sign that it was used.
  isOn(i) { const p = this.piece, on = p.placed.find((x) => x.versions.some((v) => v.source && v.source === i.id)); return on ? nameOf(p, p.parts.find((x) => x.id === on.part)) : i.used && !p.aside.some((x) => x.versions.some((v) => v.source === i.id)) && this.pieces.list.some((q) => q !== p && [...q.placed, ...q.aside].some((x) => x.versions.some((v) => v.source === i.id))) ? "another piece" : null; }
  spot() { return { at: Math.max(0, Math.round(this.at)), part: this.track }; }
  where(i) {
    const p = this.piece, own = spotIn(i, p), at = own ? own.at : this.spot().at, m = p.meter, to = p.parts.find((x) => x.id === this.track) || emptyTrack(p), beat = own ? 0 : ((at % m) + m) % m;
    return { text: `Add${to ? ` to ${nameOf(p, to)}` : ""} at bar ${Math.floor(at / m) + 1}${beat ? `, beat ${beat + 1}` : ""}`, title: own ? "Just where you played it" : "Where the playhead is" };
  }
  // Puts something on a track, and says what became of it. fn is given { at, part, drop }.
  put(fn, o = this.spot(), name = "it") {
    const p = this.piece, r = fn(o); if (!r) { this.refresh(); this.pieces.say(this.track ? "There's something there already, and no track is empty. Drag it to where you want it" : "No track is empty. Choose one that has room, or drag it to where you want it", 6000); return null; }
    this.did(`adding ${name}`); this.roll.pick(r.item.id); this.tools(); this.switched(r); this.added?.();
    const v = heard(r.item), bpm = v.beats && Math.round(v.beats.bpm * (v.times || 1)), home = Math.round(bpmOf(p)), on = nameOf(p, r.part);
    this.pieces.say(r.merged ? "They're one idea now, with the notes of both. Ctrl Z parts them" : r.first ? `On ${on}. It sets the tempo: ${home} BPM` : !bpm && p.placed.length === 1 && !p.tempo ? `On ${on}. Its beat isn't clear, so this is the metronome's tempo, ${home} BPM` : r.times !== 1 ? `On ${on}, counted ${r.times === 2 ? "twice" : "half"} as fast to fit` : bpm && Math.abs(bpm - home) > 3 ? `On ${on}. Played at ${bpm} BPM, it goes at ${home} here` : `On ${on}`, 5000);
    return r;
  }
  // Said on the idea itself, for a moment: it's heard on another instrument here.
  switched(r) { if (r.sound) this.roll.tell(r.item.id, `Switching to this track's instrument: ${r.sound.name}`); }
  // From scratch: a copy, with all its tracks if it has some. o: { at, part, drop }, or null to keep it with the piece. Without o it goes where it was played, or to the playhead.
  async bring(idea, o) {
    const p = this.piece, tempo = await this.ideas.tempo(idea), list = versionsOf(idea, tempo, idea.name), own = o === undefined ? spotIn(idea, p) : null; if (this.piece !== p) return null;
    if (o === null) { for (const v of list.reverse()) p.aside.unshift(itemOf([v])); this.did(`keeping ${idea.name} with it`); this.scratch.use(idea); this.pieces.say(`Kept with ${p.name}, at the top of Scratch`, 4000); return null; }
    if (own) { const r = playedOver(idea, own, p.meter, idea.name); list[0] = { ...r.version, ...(list[0].quant ? { quant: list[0].quant } : {}) }; o = { at: own.at, part: this.track, count: false }; }
    const r = this.put((at) => { let first = null; for (const [k, v] of list.entries()) { const i = itemOf([v]), x = place(p, i, at.at, k ? {} : at); if (!x && !k) return null; if (!x) p.aside.push(i); first ??= x; } return first; }, o, idea.name);
    if (r) this.scratch.use(idea); this.panel.update(); return r;
  }

  // ---- playing it -----------------------------------------------------------------------
  toggle(from) {
    const P = this.pieces; if (!this.piece) return; this.ideas.stop();
    if (!this.piece.placed.length) return P.say("Put an idea on a track first");
    if ((P.playing || P.waiting) && from === undefined) { this.at = P.beat; P.stop(); this.follow(); return; }
    if (from !== undefined) this.at = from;
    P.play(this.at);
  }
  start() { const p = this.piece; this.toggle(p.region?.on ? p.region.from : Math.min(0, this.pieces.plan?.from ?? 0)); }
  go(q) { q = Math.max(Math.min(0, this.pieces.plan?.from ?? 0), q); this.at = q; if (this.pieces.playing || this.pieces.waiting) this.pieces.play(q); this.follow(); this.panel.places(); }
  skip(d) { const m = this.piece.meter, now = this.pieces.playing ? this.pieces.beat : this.at; this.go((d > 0 ? Math.floor(now / m + 1.001) : Math.ceil(now / m - 1.15)) * m); }
  follow() { this.roll.setHead(this.at); this.roll.follow(this.at); }
  steady(on) { const P = this.pieces, p = this.piece; if (!p.conductor || !!p.steady === on) return; const was = P.playing && P.beat; p.steady = on; if (on) p.tempo ??= Math.round(p.conductor.bpm); P.store(p); P.renew(); if (was) this.at = was; this.refresh(); }
  round(on = !this.piece.region?.on) { const p = this.piece, m = p.meter, plan = this.pieces.plan; if (!p.region) { if (!p.placed.length) return; p.region = { from: Math.floor(plan.from / m + 0.03) * m, to: Math.max(Math.floor(plan.from / m + 0.03) * m + m, Math.ceil(plan.to / m - 0.03) * m), on }; } else p.region = { ...p.region, on }; this.did("the loop"); return on; }
  tick() { this.ideas.setClicking(!this.ideas.clicking); this.keepTime(); this.lit(); this.pieces.say(this.timing, 4000); this.ticked?.(); }
  frame(dt) {
    if (!this.piece) return;
    const slim = document.body.classList.contains("playing"); if (slim !== this.roll.slim) { this.roll.slim = slim; this.roll.dirty = true; }
    if (this.pieces.playing) { this.at = this.pieces.beat; this.follow(); this.panel.places(); }
    this.roll.frame(dt); this.panel.frame();
  }

  // ---- what floats over it -----------------------------------------------------------------
  float(kind = null, title = "", ...kids) {
    this.pop?.remove(); this.pop = this.about = null; this.floating = kind; if (!kind) return;
    this.pop = h("div", { className: "pop", role: "group", "aria-label": title }, h("div", { className: "setting" }, h("b", {}, title), btn({ className: "icon", "aria-label": "Close", onclick: () => this.float() }, "×")), ...kids);
    this.el.append(this.pop);
  }
  metro() { if (this.floating === "metronome") return this.float(); this.float("metronome", "Metronome", ...clickControls(this.click, this.piece.meter, (m) => { const p = this.piece; p.meter = m; if (!this.pieces.has(p)) { this.click.setMeter(m); store.set("clickMeter", m); } this.did("beats in a bar"); }, () => this.keepTime()), h("p", {}, "It goes at the piece's tempo, whether or not the piece is playing. It's never recorded.")); }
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
