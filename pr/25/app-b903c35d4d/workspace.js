// The window for a piece (timeline.js): its four tracks, what can be done to the
// idea that's chosen, and the ideas that could go in, put away until they're wanted.
// It records as any DAW does: arm a track, press Record. Nothing else that's played here is kept.
import { h, store } from "./dom.js";
import { clickControls } from "./click-panel.js";
import { quantizeControls } from "./quantize-panel.js";
import { MOST, SNAPS, inKey, semitones, stepsFor, tidy } from "./change.js";
import { Roll, colorOf } from "./roll.js";
import { copyBars, copyChord, copyIdea, paste, twice } from "./copying.js";
import { Chords } from "./chord-panel.js";
import { chordName, keyName, numeral } from "./chords.js";
import { ScratchPanel } from "./scratch-panel.js";
import { audible, bends, bpmOf, bringBack, conducts, emptyTrack, fromLooped, heard, itemOf, labelOf, layer, lead, leader, letGo, line, move, nameOf, notesIn, onTrack, pick, place, playedOver, recount, setSound, setTempo, soundOf, spanOf, takeAway, trim, versionOf, versionsOf } from "./timeline.js";
import { ideaFrom } from "./phrases.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);

export class Workspace {
  constructor(el, pieces, click, ideas, scratch) {
    Object.assign(this, { el, pieces, click, ideas, scratch, kepts: new WeakMap(), piece: null, at: 0, track: null, armed: null, rec: null, sounds: () => [] });
    pieces.begun = (p) => this.begun(p); pieces.recorded = (p) => this.ended(p);
    new ResizeObserver(() => { if (this.piece) document.body.style.setProperty("--bar", `${el.offsetHeight}px`); }).observe(el);
    el.addEventListener("click", (e) => { const a = document.activeElement; if (e.detail && el.contains(a) && a.matches("button:not(.idea, .take, .chord, .sel)")) a.blur(); });   // so Space goes on meaning play
    this.roll = new Roll({
      seek: (q) => this.go(q),
      choose: (id) => { if (id) { this.panel.choose(null); this.chords.clear(); } else this.chords.refresh(); this.tools(); },
      track: (id) => this.choose(id),
      moved: (id, at, part) => { const name = heard(this.item(id)).name, r = move(this.piece, id, at, { part }); this.did(`moving ${name}`); this.roll.pick(r.item.id); this.switched(r); if (r.merged) this.pieces.say("They're one idea now, with the notes of both. Ctrl Z parts them", 5000); },
      copied: (id, at, part) => { const c = copyIdea(this.piece, id), r = twice(this.piece, c, { at, part }); this.landed(r, `copying ${c.name}`); },
      trimmed: (id, end, q) => { const name = heard(this.item(id)).name; if (trim(this.piece, id, end, q)) this.did(`where ${name} ${end === "from" ? "starts" : "ends"}`); else this.refresh(); },
      stretch: (from, to) => { this.piece.region = { from, to, on: true }; this.from = null; this.did("the loop"); const w = this.chords.words({ at: from, length: to - from }); this.pieces.say(`${w[0].toUpperCase()}${w.slice(1)} ${w.startsWith("bars") ? "go" : "goes"} round. Loop turns that off`, 4000); },
      sized: (l) => this.sizes(l),
    });
    this.roll.tall = store.get("trackHeight", 72); this.chords = new Chords(this); this.roll.also = this.chords.head; this.roll.drawn = () => this.chords.layout();
    this.panel = new ScratchPanel({
      scratch, ideas, say: (t) => pieces.say(t, 4000), piece: () => this.piece, pieceName: (p) => pieces.list.find((x) => x.id === p.id)?.name, stopPiece: () => { if (pieces.playing || pieces.waiting) this.toggle(); },
      where: (i) => this.where(i), put: (i, o) => this.bring(i, o || undefined), onTrack: (i) => this.isOn(i), aim: (e) => this.roll.aim(e), picked: () => { this.roll.pick(null); },
      kept: () => this.kept(), putKept: (i, o) => this.put((at) => bringBack(this.piece, i.item, at.at, at), o || this.spot(), i.name), dropKept: (i) => { letGo(this.piece, i.item); this.did(`letting go of ${i.name}`); },
    });
  }
  item(id = this.roll.chosen) { return this.piece?.placed.find((i) => i.id === id) || null; }
  get chosen() { return this.item(); }

  show(piece) {
    if (this.piece === piece) return;
    this.hide(); this.at = 0; this.from = this.next = null; this.choose(null); this.chords.fresh();
    this.keyed = btn({ className: "small keyed", onclick: () => this.chords.keys() });
    this.play = btn({ className: "play", onclick: () => this.toggle() });
    this.title = h("input", { className: "title", value: piece.name, "aria-label": "Name of the piece", maxLength: 60, spellcheck: false, onchange: (e) => { piece.name = e.target.value.trim() || piece.name; e.target.value = piece.name; this.did("the name"); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } });
    this.bpm = h("input", { type: "number", min: 20, max: 300, step: 1, "aria-label": "Tempo in BPM", onchange: (e) => { const was = bpmOf(piece); if (Number(e.target.value) !== was && setTempo(piece, Number(e.target.value))) this.did("the tempo"); else this.update(); e.target.blur(); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } });
    this.red = btn({ className: "record", onclick: () => this.record() }, h("i"));
    this.ways = btn({ className: "small ways", title: "The tempo bends as this track was played. Click for one steady tempo (Q)", onclick: () => this.steady(true) });
    this.loop = btn({ className: "small", title: "Play a stretch over and over. Drag along the bar numbers to choose it", onclick: () => this.round() }, "Loop");
    this.met = btn({ className: "small", title: "The metronome's sound, volume and beats in a bar", onclick: () => this.metro() }, "Metronome"); this.ticks = btn({ className: "switch", role: "switch", "aria-label": "Metronome", title: "Metronome on or off (R)", onclick: () => this.tick() });
    this.side = btn({ className: "small side", title: "Your ideas, to hear and drag onto a track", onclick: () => this.aim(!this.wide) }, "Ideas");
    this.head = h("div", { className: "top" }, this.play, this.red, this.title, h("label", { className: "tempo" }, this.bpm, "BPM"), this.keyed, this.ways, h("span", { className: "gap" }), this.loop, h("div", { className: "two met" }, this.met, this.ticks),
      this.files = h("div", { className: "two" }, btn({ className: "small", title: "The piece as a file, to open here again", onclick: () => this.pieces.save(piece) }, "Save"), btn({ className: "small", title: "Audio and MIDI, for use elsewhere", onclick: () => this.exporting() }, "Export"), btn({ className: "small done", title: "Close it, and go back to playing", onclick: () => { this.hide(); if (this.pieces.has(piece)) this.pieces.say(`${piece.name} is under Pieces`, 4000); } }, "Done")), this.side);
    const sight = this.sight = h("div", { className: "sight" }, h("label", { className: "tallness", title: "How tall the tracks are" }, "Height", h("input", { type: "range", min: 48, max: 240, step: 4, value: this.roll.tall, "aria-label": "Height of the tracks", oninput: (e) => { this.roll.size(Number(e.target.value)); store.set("trackHeight", this.roll.tall); } })),
      h("div", { className: "steps", role: "group", "aria-label": "Zoom" }, btn({ "aria-label": "Zoom out", onclick: () => this.roll.zoom(1 / 1.5) }, "−"), btn({ className: "fit", title: "Show all of it", onclick: () => this.roll.fit() }, "Fit"), btn({ "aria-label": "Zoom in", onclick: () => this.roll.zoom(1.5) }, "+")));
    this.parts = h("div", { className: "parts" }); this.bench = h("div", { className: "bench" }); this.panel.key = null;
    this.el.replaceChildren(h("div", { className: "main" }, this.head, this.desk = h("div", { className: "desk" }, h("i", { className: "corner" }), this.roll.ruler, this.chords.side, this.chords.lane, this.chords.finder, this.parts, this.roll.el), h("div", { className: "foot" }, this.bench, sight)), this.panel.el); this.desk.addEventListener("scroll", () => this.desk.classList.toggle("scrolled", this.desk.scrollTop > 0), { passive: true });
    this.piece = piece; this.pieces.open(piece); this.el.hidden = false; this.aim(false); this.shown(); this.refresh(true); this.follow();
  }
  hide() { if (!this.piece) return; this.float(); this.pieces.close(); this.arm(null); const was = this.piece; this.piece = null; this.click.stop(); this.panel.chosen.clear(); this.el.hidden = true; this.closed?.(was); }
  // The ideas, beside the tracks or put away.
  aim(on) { this.wide = on; this.el.classList.toggle("wide", on); this.side.setAttribute("aria-pressed", String(on)); if (!on && this.panel.chosen.size) { this.ideas.stop(); this.panel.choose(null); } }
  // Something was done to the piece.
  did(what, join) {
    const by = this.pieces.touch(this.piece, what, join);
    if (by) { this.at += by; if (this.from !== null) this.from += by; if (this.next) this.next = this.next.map((q) => q + by); if (this.clip?.piece === this.piece.id) this.clip.from += by; this.roll.shift(by); this.chords.shift(by); const n = by / this.piece.meter; this.pieces.say(`That's bar 1 now. The rest moved along ${n === 1 ? "a bar" : `${n} bars`}`, 4000); }
    this.refresh();
  }
  sizes(l = this.roll.talls) { for (const [k, el] of [...(this.parts?.children || [])].entries()) if (l[k]) el.style.height = `${l[k]}px`; }
  // ---- copying ------------------------------------------------------------------------
  // The chord or the idea that's chosen, or else the bars that loop, on every track and with their chords.
  taken() { const p = this.piece, r = p.region; return this.chords.chosen ? copyChord(p, this.chords.chosen) : this.chosen ? copyIdea(p, this.chosen.id) : r?.on ? copyBars(p, r.from, r.to) : undefined; }
  called(c) { return c.what === "bars" ? this.chords.words({ at: c.from, length: c.length }) : c.what === "chord" ? chordName(c.chords[0], this.chords.key) : c.name; }
  lift() {
    const c = this.taken(); if (!c) { this.pieces.say(c === null ? "There's nothing in those bars" : "Choose an idea or a chord to copy, or drag across the bar numbers for everything in them", 5000); return null; }
    this.clip = c; this.clipTo = this.next = null; this.tools(); return c;
  }
  copy() { const c = this.lift(); if (c) this.pieces.say(`Copied ${this.called(c)}. Ctrl V puts another after it, or where you click along the bars`, 5000); }
  cut() { if (this.taken()?.what === "bars") return this.pieces.say("Cut takes an idea or a chord. Copy works on bars", 4000); const c = this.lift(); if (c) { this.next = [c.from + (c.long ? 0 : c.begins)]; this.remove(); this.pieces.say(`Cut ${this.called(c)}. Ctrl V puts it back, or where you click along the bars`, 5000); } }
  // Where the playhead's been put by hand; or else after the last one pasted, or what it's a copy of. The playhead then goes
  // back to where playing begins. An idea goes on the track it's from, or one that's been chosen since.
  paste() {
    const c = this.clip, p = this.piece; if (!c) return this.pieces.say("Nothing's been copied yet", 3000); if (this.rec) return this.pieces.say("Stop recording first", 3000);
    const to = this.from ?? this.next?.at(-1) ?? (c.piece === p.id ? c.from + c.length + (c.long ? 0 : c.begins) : 0), at = Math.max(0, c.what === "chord" ? Math.round(to * 2) / 2 : Math.round(to)), r = paste(p, c, at, { part: this.clipTo }); this.next = [at, at + c.length]; this.from = null;
    this.landed(r, `pasting ${this.called(c)}`);
  }
  // Another right after it. It's chosen, or its bars are, so doing it again adds one more.
  duplicate() {
    const c = this.taken(), p = this.piece; if (this.rec) return this.pieces.say("Stop recording first", 3000); if (!c) return this.lift();
    const r = twice(p, c); if (c.what === "bars") { p.region = { ...p.region, from: c.from + c.length, to: c.from + 2 * c.length }; this.from = null; } this.landed(r, `duplicating ${this.called(c)}`);
    if (c.what === "bars" && !r.merged) this.pieces.say(`Another of ${this.called(c)}, and the loop's on it. Again adds one more`, 4000);
  }
  landed(r, what) {
    this.did(what); const p = this.piece, spans = [...r.items.map((i) => spanOf(i, p)), ...r.chords.map((c) => [c.at, c.at + c.length])]; if (r.items.length === 1 && !r.chords.length) { this.roll.pick(r.items[0].id); this.switched({ item: r.items[0], sound: r.sound }); } else if (r.chords.length === 1 && !r.items.length) this.chords.choose(r.chords[0].id);
    if (spans.length) this.roll.reach(Math.min(...spans.map((s) => s[0])), Math.max(...spans.map((s) => s[1]))); this.pieces.say(r.merged ? "It's one with what was there now. Ctrl Z parts them" : `${what.replace(/^(past|duplicat|copy)ing/, (_, w) => ({ past: "Pasted", duplicat: "Duplicated", copy: "Copied" })[w])}. Ctrl Z takes it back`, 4000);
  }
  // The track that Add uses. Choosing it again lets go of it.
  choose(id) { this.track = this.roll.track2 = id && id !== this.track ? id : null; this.clipTo = this.track; this.roll.dirty = true; if (this.piece) { this.sides(); this.panel.update(); } }
  // Something was undone, or done again.
  undone() { const again = this.floating === "change" && this.chosen; if (this.next?.length > 1) this.next = [this.next[0]]; this.pieces.store(this.piece); this.pieces.renew(); this.float(); this.refresh(); if (again) { const i = this.item(again.id); if (i) this.changing(i, true); } }
  refresh(fresh = false) {
    if (!this.piece) return;
    if (document.activeElement !== this.title) this.title.value = this.piece.name;
    this.roll.show(this.piece, { fresh }); this.chords.refresh(); this.sides(); this.tools(); this.update();
  }
  // What may change by itself: playing, getting ready, the shelf.
  update() {
    const p = this.piece, P = this.pieces; if (!p) return this.keepTime();
    const on = !!P.playing, wait = !!P.waiting; this.chords.update(); if (!on && !wait && this.at !== this.begins) { this.at = this.begins; this.roll.setHead(this.at); this.panel.places(); }
    this.play.textContent = on ? "■" : wait ? "…" : "▶"; this.play.setAttribute("aria-label", on ? "Stop" : wait ? "Getting ready" : "Play"); this.voice();
    const led = leader(p), clear = p.tempo || p.conductor; if (document.activeElement !== this.bpm) this.bpm.value = String(Math.round(bpmOf(p) * 10) / 10);
    this.bpm.parentElement.title = !p.steady && p.conductor ? "It bends as an idea was played. Type a number for one steady tempo" : clear || !p.placed.length ? "The tempo. Type another to change it" : "No idea here has a clear beat, so this is the metronome's tempo";
    this.ways.hidden = p.steady || !p.conductor; this.ways.setAttribute("aria-pressed", "true"); this.ways.textContent = led ? `Following ${nameOf(p, p.parts.find((x) => x.id === led))}` : "Following your timing";
    this.loop.setAttribute("aria-pressed", String(!!p.region?.on)); this.loop.hidden = this.sight.hidden = !p.placed.length && !p.chords.length; for (const b of this.files.children) b.hidden = !P.has(p) && !b.matches(".done"); this.keepTime(); this.lit(); this.panel.update();
  }
  // In a piece the metronome goes only with the tracks, played or recorded to. Outside one it goes by itself: at once,
  // from the first note that's played, or once it has found the tempo by listening.
  keepTime() {
    const c = this.click, p = this.piece; if (!p && !this.loose?.()) return;
    if (p && !p.tempo && !p.placed.length && !this.pieces.has(p)) { p.bpm = c.bpm; p.meter = c.meter; }
    if (p || !this.ideas.clicking || this.ideas.playing) { if (c.running || c.armed) c.stop(); return; }
    const listen = c.mode !== "set", wait = c.starts === "play", own = { bpm: c.bpm, meter: c.meter };
    if (listen ? c.ears : !c.ears && (wait ? c.armed : c.free && !c.armed)) { if (!listen) c.retime(own.bpm, own.meter); return; }
    c.stop(); c.start(performance.now() / 1000, { ...own, listen, wait });
  }
  // What it's doing, in words. It can be on and silent, and that should never look like a fault.
  get timing() { const c = this.click; return !this.ideas.clicking ? "Metronome off" : this.pieces.playing || this.ideas.playing ? "Metronome on" : this.piece ? "Metronome on. It plays with the tracks" : c.ears ? "Metronome on. Play, and it joins in when it's sure of your tempo" : c.armed ? `Metronome on. It starts when you play, at ${Math.round(c.armed.bpm)} BPM` : `Metronome on, at ${Math.round(c.bpm)} BPM`; }
  lit() { if (this.piece) this.ticks.setAttribute("aria-checked", String(this.ideas.clicking)); }

  // ---- the tracks -----------------------------------------------------------------
  sides() {
    const p = this.piece, a = document.activeElement, had = this.parts.contains(a) ? a.getAttribute("aria-label") : null; if (had && a.matches("input, select")) return;
    const flip = (x, key, what) => { if (x[key]) delete x[key]; else x[key] = true; this.did(what); };
    this.parts.replaceChildren(...p.parts.map((x, k) => {
      const name = nameOf(p, x), sound = soundOf(p, x), empty = !onTrack(p, x.id).length, on = this.track === x.id;
      const one = h("div", { className: "part", onclick: (e) => { if (!e.target.closest("button, input, select")) this.choose(x.id); } }, h("div", { className: "named" },
        btn({ className: "dot", "aria-pressed": String(on), "aria-label": `Choose ${name}`, title: on ? "Ideas are added here" : "Choose it, and ideas are added here", onclick: () => this.choose(x.id) }),
        h("input", { value: x.name || "", placeholder: name, title: "Its name", "aria-label": `Name of ${name}`, maxLength: 40, spellcheck: false, onchange: (e) => { const to = e.target.value.trim(); if (to) x.name = to; else delete x.name; e.target.blur(); this.did("the name of a track"); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } }), btn({ className: "ms arm", "aria-pressed": String(this.armed === x.id), "aria-label": `Arm ${name}`, title: this.armed === x.id ? "Armed: Record goes here" : "Arm it, to record on it. That chooses it too", onclick: () => this.arm(this.armed === x.id ? null : x.id) }, h("i")), btn({ className: "ms", "aria-pressed": String(!!x.muted), "aria-label": `Mute ${name}`, title: "Mute", onclick: () => flip(x, "muted", x.muted ? `hearing ${name}` : `muting ${name}`) }, "M"), btn({ className: "ms", "aria-pressed": String(!!x.solo), "aria-label": `Solo ${name}`, title: "Solo", onclick: () => flip(x, "solo", `solo for ${name}`) }, "S")),
        h("div", { className: "level" }, this.instrument(x, name, empty && !x.picked ? null : sound), btn({ className: "ms lead", "aria-pressed": String(leader(p) === x.id), "aria-label": `${name} conducts`, title: leader(p) === x.id ? "The tempo bends as this track was played. Click for one steady tempo" : "Conductor: the tempo bends as this track was played, and the others go along", onclick: () => this.conductor(leader(p) === x.id ? null : x.id) }, "C"), h("input", { type: "range", min: 0, max: 1, step: 0.01, value: x.volume ?? 0.8, "aria-label": `Volume of ${name}`, title: "Volume. Double-click for as it was played", oninput: (e) => { x.volume = Number(e.target.value); this.pieces.touch(p, `the volume of ${name}`, `v ${x.id}`); }, onchange: (e) => e.target.blur(), ondblclick: (e) => { x.volume = e.target.value = 0.8; this.pieces.touch(p, `the volume of ${name}`); } })));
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
    const p = this.piece, i = this.chosen, B = this.bench; if (!p || !B) return; if (this.about && this.about !== i?.id) this.float(); const twin = btn({ className: "small", title: "Another right after it (Ctrl D). Or drag it with Alt held", onclick: () => this.duplicate() }, "Duplicate"), c = p.chords.find((x) => x.id === this.chords.chosen); if (c) { B.replaceChildren(h("b", {}, chordName(c, this.chords.key)), h("span", { className: "facts" }, numeral(c, this.chords.key)), this.chords.open ? "" : btn({ className: "small", onclick: () => this.chords.show(true) }, "Change"), twin, h("p", {}, "Drag it to move it, or its edges to change how long it is. Delete removes it.")); return; }
    const pastes = this.clip ? btn({ className: "small", title: "After what was copied, or where you've clicked along the bars (Ctrl V)", onclick: () => this.paste() }, "Paste") : "", r = p.region;
    if (!i && r?.on) { const w = this.chords.words({ at: r.from, length: r.to - r.from }); twin.title = "All of it again, right after (Ctrl D)"; B.replaceChildren(h("b", {}, w[0].toUpperCase() + w.slice(1)), btn({ className: "small", title: "Every track, and the chords (Ctrl C)", onclick: () => this.copy() }, "Copy"), twin, pastes, h("p", {}, "Every track, and the chords.")); return; }
    if (!i) { B.replaceChildren(pastes, h("p", {}, p.placed.length ? "Click an idea to choose it. Drag it to move it, or its edge to trim it. Delete removes it." : "Press Record and play. Or open Ideas, and drag one onto a track.")); return; }
    const v = heard(i), n = i.versions.length, leads = !p.steady && conducts(p, i), own = v.beats && Math.round(v.beats.bpm * (v.times || 1));
    const times = (x, label, title) => btn({ className: "small", title, "aria-label": title, disabled: (v.times || 1) * x > 2 || (v.times || 1) * x < 0.5, onclick: () => { recount(p, i.id, x); this.did("how it's counted"); } }, label);
    B.replaceChildren(h("b", { title: v.merged ? `${v.name}, and ${v.merged.join(", ")}` : v.name }, labelOf(v)),
      n > 1 ? h("div", { className: "steps", role: "group", "aria-label": "Version" }, btn({ "aria-label": "Version before", onclick: () => { pick(p, i.id, -1); this.did("choosing a version"); } }, "‹"), h("span", {}, `${i.versions.indexOf(v) + 1} of ${n}`), btn({ "aria-label": "Next version", onclick: () => { pick(p, i.id, 1); this.did("choosing a version"); } }, "›")) : "",
      n > 1 ? btn({ className: "small", title: "Hear it together with the others, on a track of its own", onclick: () => { const o = layer(p, i.id); if (!o) return this.pieces.say("There's no empty track to put it on"); this.did("layering them"); this.roll.pick(o.id); } }, "Layer") : "",
      h("span", { className: "facts", title: leads ? "" : "What it was played at. Here it goes at the piece's tempo, and keeps how it leans between beats" }, leads ? "Conducts" : own ? `${own} BPM` : "No clear beat"), times(0.5, "½", "Count it half as fast"), times(2, "×2", "Count it twice as fast"),
      btn({ className: "small", "aria-pressed": String(!!v.quant?.length), onclick: () => this.quantize(i) }, "Quantize"), btn({ className: "small", "aria-pressed": String(!!v.change), title: "Up or down, and to the chords (Shift with ↑ or ↓ is a step)", onclick: () => this.changing(i) }, "Change"), twin);
  }
  nudge(d) { if (this.chords.nudge(d)) return true; const i = this.chosen; if (!i) return false; move(this.piece, i.id, i.at + d, { join: false }); this.did(`moving ${heard(i).name}`, `m ${i.id}`); return true; }
  // To the track above or below.
  climb(d) { if (this.chords.chosen) return true; const i = this.chosen, p = this.piece, to = i && p.parts[p.parts.findIndex((x) => x.id === i.part) + d]; if (!i) return false; if (to) { move(p, i.id, i.at, { part: to.id, join: false }); this.did(`moving ${heard(i).name}`, `m ${i.id}`); } return true; }
  remove() { if (this.chords.remove()) return true; const i = this.chosen; if (!i) return false; takeAway(this.piece, i.id); this.did(`deleting ${heard(i).name}`); this.pieces.say(`${heard(i).name} deleted. Ctrl Z brings it back`, 4000); return true; }
  // ---- changing its notes ---------------------------------------------------------------
  // What was played stays as it was: this is beside it, and As played takes it off.
  change(i, more, join = null) {
    const v = heard(i), key = this.keyFor(i), was = v.change || {}, now = { ...was, ...more };
    // It's in the key there is when it's asked for, and that's kept with it.
    if ("steps" in more || "exact" in more) { if (key && !now.exact) now.key = key; else delete now.key; if (!key) now.exact = true; }
    const c = tidy(now); if (c) v.change = c; else delete v.change; this.did(`changing ${v.name}`, join && `${join} ${i.id}`); if (this.floating === "change") this.changing(i, true);
  }
  // The piece's key. While that's only a guess, it's the one the idea was first moved in: moving it can change the guess.
  keyFor(i) { const p = this.piece; return p.key ? this.chords.key : heard(i).change?.key || this.chords.key; }
  // By one step of the key, or a semitone.
  step(d) {
    const i = this.chosen; if (!i) return false; const c = heard(i).change || {}, exact = c.exact || !this.keyFor(i), to = (c.steps || 0) + d; if (Math.abs(to) <= (exact ? MOST.exact : MOST.steps)) this.change(i, { steps: to }, "steps");
    this.pieces.say(this.told(heard(i).change), 3000); return true;
  }
  told(c) { const n = c?.steps || 0, s = Math.abs(n) === 1 ? "" : "s"; return !n ? "Not transposed" : `${n > 0 ? "Up" : "Down"} ${Math.abs(n)} ${inKey(c) ? `step${s} in ${keyName(c.key)}` : `semitone${s}`}`; }
  changing(i, again = false) {
    if (this.floating === "change" && !again) return this.float();
    const p = this.piece, v = heard(i), c = v.change || {}, key = this.keyFor(i), exact = !key || !!c.exact, steps = c.steps || 0, most = exact ? MOST.exact : MOST.steps, had = again && this.pop?.contains(document.activeElement) ? document.activeElement.getAttribute("aria-label") || document.activeElement.textContent : null;
    const dial = (name, now, max, set, unit) => h("div", { className: "setting dial" }, h("span", {}, name), h("div", { className: "steps", role: "group", "aria-label": name }, btn({ "aria-label": `${name} down`, disabled: now <= -max, onclick: () => set(now - 1) }, "−"), h("output", { "aria-live": "polite" }, now ? `${now > 0 ? "+" : "−"}${Math.abs(now)}${unit}` : "0"), btn({ "aria-label": `${name} up`, disabled: now >= max, onclick: () => set(now + 1) }, "+")));
    const pick = (label, list) => h("div", { className: "levels", role: "group", "aria-label": label }, list.map(([name, on, fn, off]) => btn({ "aria-pressed": String(on), disabled: !!off, onclick: fn }, name)));
    const notes = notesIn(i, p), moved = notes.filter((n) => n.was !== undefined).length;
    this.float("change", `Change ${v.name}`, dial("Transpose", steps, most, (k) => this.change(i, { steps: k }, "steps"), ""),
      pick("Transpose by", [["In the key", !exact, () => this.change(i, { exact: false, steps: stepsFor(steps, key) }), !key], ["Exactly", exact, () => this.change(i, { exact: true, steps: key && !c.exact ? semitones(steps, key) : steps })]]),
      h("p", {}, steps ? `${this.told(c)}.` : exact ? "By semitones: every distance between notes stays the same." : `By steps of ${keyName(key)}${p.key ? "" : ", a guess"}: distances can change, and it stays in the key.`),
      dial("Octave", c.octave || 0, MOST.octave, (k) => this.change(i, { octave: k }, "octave"), ""),
      h("div", { className: "setting" }, h("span", {}, "Snap to chords")), pick("Snap to chords", Object.entries(SNAPS).map(([k, name]) => [name, (c.snap || "") === k, () => this.change(i, { snap: k || undefined })])),
      h("p", { role: "status" }, !c.snap ? "Notes that aren't in the chord above them go to the nearest that is. Long is a beat or more." : !p.chords.length ? "There are no chords yet. When there are, its notes go to them." : `${moved ? `${moved} of ${notes.length} notes ${moved === 1 ? "is" : "are"} moved, with a dashed line where ${moved === 1 ? "it was" : "they were"}` : "They're all in the chords already"}. If a chord changes, the melody follows.`),
      h("div", { className: "levels" }, btn({ disabled: !v.change, onclick: () => { delete v.change; this.did(`putting ${v.name} back as it was played`); this.changing(i, true); } }, "As played")));
    this.about = i.id; if (had) [...this.pop.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent) === had && !b.disabled)?.focus({ preventScroll: true });
  }
  quantize(i) {
    if (this.about === i.id && this.floating === "quantize") return this.float();
    const v = heard(i); this.float("quantize", `Quantize ${v.name}`, quantizeControls(v.quant?.[0] || null, (q) => { if (q) v.quant = [q]; else delete v.quant; this.did("quantizing", `q ${i.id}`); }), h("p", {}, "The notes you played are kept, so you can change this at any time.")); this.about = i.id;
  }

  // ---- what could go in ---------------------------------------------------------------
  // What's in the piece but on no track, as ideas that can be heard. Nothing's put there by hand any more: it's from before,
  // or takes that had no track to go on.
  kept() { return this.piece.aside.map((x) => { const v = heard(x); let i = this.kepts.get(v); if (!i) this.kepts.set(v, (i = { ...v, id: x.id, item: x.id, layers: undefined, starts: [v.from], given: undefined })); i.from = v.from; i.to = v.to; return i; }); }
  // The track an idea in scratch is on, or another piece's sign that it was used.
  isOn(i) { const p = this.piece, on = p.placed.find((x) => x.versions.some((v) => v.source && v.source === i.id)); return on ? nameOf(p, p.parts.find((x) => x.id === on.part)) : !p.aside.some((x) => x.versions.some((v) => v.source === i.id)) && this.pieces.list.some((q) => q !== p && [...q.placed, ...q.aside].some((x) => x.versions.some((v) => v.source === i.id))) ? "another piece" : null; }
  spot() { return { at: Math.max(0, Math.round(this.at)), part: this.track }; }
  where(i) {
    const p = this.piece, { at } = this.spot(), m = p.meter, to = p.parts.find((x) => x.id === this.track) || emptyTrack(p), beat = ((at % m) + m) % m;
    return { text: `Add${to ? ` to ${nameOf(p, to)}` : ""} at bar ${Math.floor(at / m) + 1}${beat ? `, beat ${beat + 1}` : ""}`, title: "Where the playhead is" };
  }
  // Puts something on a track, and says what became of it. fn is given { at, part, drop }.
  put(fn, o = this.spot(), name = "it") {
    const p = this.piece, r = fn(o); if (!r) { this.refresh(); this.pieces.say(this.track ? "There's something there already, and no track is empty. Drag it to where you want it" : "No track is empty. Choose one that has room, or drag it to where you want it", 6000); return null; }
    this.did(`adding ${name}`); this.roll.pick(r.item.id); this.tools(); this.switched(r); this.added?.();
    const v = heard(r.item), bpm = v.beats && Math.round(v.beats.bpm * (v.times || 1)), home = Math.round(bpmOf(p)), on = nameOf(p, r.part);
    this.pieces.say(r.led ? `On ${on}. The tempo follows how you played it. C on the track turns that off` : r.merged ? "They're one idea now, with the notes of both. Ctrl Z parts them" : r.first ? `On ${on}. It sets the tempo: ${home} BPM` : !bpm && p.placed.length === 1 && !p.tempo ? `On ${on}. Its beat isn't clear, so this is the metronome's tempo, ${home} BPM` : r.times !== 1 ? `On ${on}, counted ${r.times === 2 ? "twice" : "half"} as fast to fit` : bpm && Math.abs(bpm - home) > 3 ? `On ${on}. Played at ${bpm} BPM, it goes at ${home} here` : `On ${on}`, 5000);
    return r;
  }
  // Said on the idea itself, for a moment: it's heard on another instrument here.
  switched(r) { if (r.sound) this.roll.tell(r.item.id, `Switching to this track's instrument: ${r.sound.name}`); }
  // From scratch: a copy, with all its tracks if it has some. o: { at, part, drop }; without it, it goes to the playhead.
  async bring(idea, o) {
    const p = this.piece, tempo = await this.ideas.tempo(idea), list = versionsOf(idea, tempo, idea.name); if (this.piece !== p) return null;
    const r = this.put((at) => { let first = null; for (const [k, v] of list.entries()) { const i = itemOf([v]), x = place(p, i, at.at, k ? {} : { lead: !!idea.followed, ...at }); if (!x && !k) return null; if (!x) p.aside.push(i); first ??= x; } return first; }, o, idea.name);
    this.panel.update(); return r;
  }

  // ---- playing it -----------------------------------------------------------------------
  toggle(from) {
    const P = this.pieces; if (!this.piece) return; this.ideas.stop();
    if ((P.playing || P.waiting) && from === undefined) return P.stop();
    if (from !== undefined) this.at = from;
    P.play(this.at); if (!this.piece.placed.length && !this.piece.chords.length && !this.ideas.clicking) P.say("There's nothing on the tracks yet, and the metronome's off. R turns it on", 4000);
  }
  // Where playing and recording begin, and the playhead goes back to: bar 1, or the start of the loop, unless it's been put somewhere by hand.
  get home() { const r = this.piece.region; return r?.on ? r.from : Math.min(0, this.pieces.plan?.from ?? 0); }
  get begins() { return this.from ?? this.home; }
  start() { this.from = null; this.toggle(this.home); }
  back() { this.from = null; this.at = this.home; if (this.pieces.playing || this.pieces.waiting) this.pieces.play(this.at); this.follow(); this.panel.places(); }
  go(q) { q = Math.max(Math.min(0, this.pieces.plan?.from ?? 0), q); this.at = this.from = q; if (this.pieces.playing || this.pieces.waiting) this.pieces.play(q); this.follow(); this.panel.places(); }
  skip(d) { const m = this.piece.meter, now = this.pieces.playing ? this.pieces.beat : this.at; this.go((d > 0 ? Math.floor(now / m + 1.001) : Math.ceil(now / m - 1.15)) * m); }
  follow() { this.roll.setHead(this.at); this.roll.follow(this.at); }
  // One steady tempo, or the timing of the track that's chosen, or of the first that has any.
  steady(on) { const p = this.piece; if (on) return this.conductor(null); const l = [this.track, this.chosen?.part, this.last, ...p.parts.map((x) => x.id)].filter((id) => id && onTrack(p, id).some((i) => heard(i).beats)); return this.conductor(l[0]); }
  // This track sets the tempo now, whichever did before; or none does.
  conductor(id) {
    const p = this.piece, part = p.parts.find((x) => x.id === id), name = part && nameOf(p, part); if (id === null && p.steady) return;
    if (id === undefined || !lead(p, id)) return this.pieces.say(part && onTrack(p, id).length ? `${name} has no clear beat to follow` : "There's no timing to follow yet", 4000);
    if (id) this.last = id; this.did(id ? `following ${name}` : "one steady tempo");
    this.pieces.say(!id ? `One steady tempo: ${Math.round(bpmOf(p))} BPM` : onTrack(p, id).some((i) => bends(heard(i))) ? `${name} conducts. The other tracks follow it` : `${name} conducts. It was played to an even beat, so nothing bends yet`, 4000);
  }

  // ---- recording ------------------------------------------------------------------------
  // One track at a time: there's one player.
  arm(id) { if (this.rec) this.pieces.stop(); this.armed = id; if (id) { this.track = this.roll.track2 = id; this.roll.dirty = true; } if (this.piece) { this.sides(); this.update(); } }
  // An empty piece is ready to record: its first track has the instrument that's being played, and is chosen and armed.
  prepare(sound) { const p = this.piece, x = p.parts[0]; if (p.placed.length) return; setSound(x, sound); this.arm(x.id); this.refresh(); }
  // With a track armed, what's played is heard on its instrument.
  voice() { const p = this.piece, part = p?.parts.find((x) => x.id === this.armed); this.sounding?.(part ? soundOf(p, part) : null); }
  record() {
    const p = this.piece, P = this.pieces, part = p.parts.find((x) => x.id === this.armed); if (this.rec) return P.stop();
    if (!part) return P.say("Arm a track first, with the red dot beside its name", 4000);
    this.ideas.stop(); this.voice(); this.rec = { part: part.id, on: false };
    if (P.playing) { P.playing.record = true; return this.begun(P.playing, P.beat); }
    // On an empty piece with the metronome off there's nothing to come in on: it begins at once, in the player's own time.
    if (P.waiting) P.stop();
    const free = !p.placed.length && !p.chords.length && !p.tempo && !this.ideas.clicking; if (!P.play(this.at, { count: free || !store.get("countIn", true) ? 0 : p.meter })) { this.rec = null; P.say("The piano isn't ready yet"); } this.shown();
  }
  begun(play, at = play.started) { const r = this.rec; if (!r) return; Object.assign(r, { play, at, t: at === play.started ? this.pieces.timeOf(at) : performance.now() / 1000 }); this.taking?.(true); r.on = true; this.shown(); this.update(); }
  // Stopped, however that came about. What was played is on the track, and the playhead's back where it began.
  ended(play) {
    const r = this.rec; if (!r) return; this.ending = r; this.rec = null; this.roll.live = null; if (play && r.on) this.taking?.(false); this.ending = null; if (play && !r.any) this.pieces.say("Nothing was played", 3000);
    if (this.piece) this.refresh(); this.shown();
  }
  shown() { const r = this.rec, n = r ? this.pieces.counting : 0, text = n ? String(n) : ""; if (!this.red) return; this.red.classList.toggle("on", !!r); this.red.classList.toggle("counting", !!n); if (this.red.dataset.n !== text) this.red.dataset.n = text; this.red.setAttribute("aria-label", r ? "Stop recording" : "Record"); this.red.title = r ? "Stop (Enter or Space)" : "Record on the track that's armed (Enter)"; }
  // What was played from Record to Stop, or once round a loop: one idea, on the track, where it was heard.
  async take(phrase) {
    const r = this.rec || this.ending, p = this.piece, P = this.pieces, isOn = ([, b]) => (b[0] & 0xf0) === 0x90 && b[2] > 0, early = Math.min(0.3, 20 / bpmOf(p)), first = phrase.events.find((e) => isOn(e) && e[0] >= r.t - early); if (!first) return; r.any = true;
    const idea = ideaFrom([phrase], phrase), zero = phrase.start, ends = idea.events.filter(([, b]) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2])).map((e) => e[0]), part = p.parts.find((x) => x.id === r.part);
    delete idea.given; delete idea.onBar; delete idea.followed; idea.meter = p.meter; idea.from = Math.round((first[0] - zero) * 1e4) / 1e4; idea.to = Math.max(idea.from + 0.05, ...ends) + 0.001;
    const k = Math.max(0, ...[...p.placed, ...p.aside].flatMap((i) => i.versions.map((v) => Number(v.name.match(/^Take (\d+)$/)?.[1] || 0)))), name = `Take ${k + 1}`, was = P.beatsDuring(r.play, first[0], phrase.end), over = playedOver(idea, { at: was.at, beats: was.beats.map((t) => Math.round((t - zero) * 1e4) / 1e4) }, p.meter, name);
    // Played on the track that conducts, or before there's any tempo, with nothing to keep to: its own timing counts.
    let { at, version } = over, own = null; const blank = !p.placed.length && !p.tempo, span = spanOf(itemOf([version], at, part.id), p), others = p.placed.some((i) => { const s = spanOf(i, p); return Math.min(s[1], span[1]) - Math.max(s[0], span[0]) > 0.25; }) || (audible(p, p.chordTrack) && p.chords.some((c) => Math.min(c.at + c.length, span[1]) - Math.max(c.at, span[0]) > 0.25));
    if (!this.ideas.clicking && !others && (blank || leader(p) === part.id)) {
      own = await this.ideas.tempo(idea).catch(() => null);
      if (own?.beats.length > 1) { version = versionOf(idea, idea, own, name); const l = line(was.beats, bpmOf(p)); at = blank ? Math.round(r.at) : Math.round(was.at + l.index(version.beats.zero + zero)); } else own = null;
    }
    if (!own && !p.tempo) p.tempo = Math.round(bpmOf(p) * 10) / 10;
    if (this.ideas.input && !own) version.quant = [{ ...this.ideas.input }];
    const placed = place(p, itemOf([version]), at, { part: part.id, drop: true, count: !!own && !blank }), what = `recording on ${nameOf(p, part)}`;
    if (this.piece !== p) { P.touch(p, what); return; }
    this.did(what); this.added?.(); if (this.rec) return; this.roll.pick(placed.item.id); this.tools();
    P.say(placed.merged ? "Added to what was there. Ctrl Z takes it out" : own && leader(p) === part.id ? "Recorded, and the tempo follows it" : own && blank ? `Recorded. It sets the tempo: ${p.tempo} BPM. C on the track bends the tempo as you played it` : "Recorded. Ctrl Z takes it out", own && blank ? 6000 : 4000);
  }
  // What's being recorded, as it's played.
  live() {
    const r = this.rec, c = this.current?.(); if (!r?.on || !this.pieces.playing) return; if (r.phrase !== c) { r.phrase = c; r.seen = 0; r.notes = []; }
    for (const e = c?.events || []; r.seen < e.length; r.seen++) { const [t, b] = e[r.seen], q = this.pieces.beatAt(t), on = (b[0] & 0xf0) === 0x90 && b[2] > 0; if (on) r.notes.push({ q, e: null, n: b[1], v: b[2] }); else if ((b[0] & 0xe0) === 0x80) { const n = r.notes.findLast((x) => x.n === b[1] && x.e === null); if (n) n.e = q; } }
    this.roll.live = { part: r.part, from: this.pieces.playing.passes[0].from === this.pieces.playing.started ? r.at : this.pieces.playing.passes[0].from, notes: r.notes }; this.roll.dirty = true;
  }
  round(on = !this.piece.region?.on) { const p = this.piece, m = p.meter, plan = this.pieces.plan; if (!p.region) { if (!p.placed.length && !p.chords.length) return; p.region = { from: Math.floor(plan.from / m + 0.03) * m, to: Math.max(Math.floor(plan.from / m + 0.03) * m + m, Math.ceil(plan.to / m - 0.03) * m), on }; } else p.region = { ...p.region, on }; this.from = null; this.did("the loop"); return on; }
  tick() { this.ideas.setClicking(!this.ideas.clicking); this.keepTime(); this.lit(); this.pieces.say(this.timing, 4000); this.ticked?.(); }
  frame(dt) {
    if (!this.piece) return;
    if (this.rec) { this.shown(); this.live(); }
    if (this.pieces.playing) { this.at = this.pieces.beat; this.follow(); this.panel.places(); }
    this.roll.frame(dt); this.chords.frame(dt); this.panel.frame();
  }

  // ---- what floats over it -----------------------------------------------------------------
  float(kind = null, title = "", ...kids) {
    this.pop?.remove(); this.pop = this.about = null; this.floating = kind; if (!kind) return;
    this.pop = h("div", { className: "pop", role: "group", "aria-label": title }, h("div", { className: "setting" }, h("b", {}, title), btn({ className: "icon", "aria-label": "Close", onclick: () => this.float() }, "×")), ...kids);
    this.el.append(this.pop);
  }
  metro() { if (this.floating === "metronome") return this.float(); this.float("metronome", "Metronome", ...clickControls(this.click, this.piece.meter, (m) => { const p = this.piece; p.meter = m; if (!this.pieces.has(p)) { this.click.setMeter(m); store.set("clickMeter", m); } this.did("beats in a bar"); }), h("label", { className: "setting" }, h("span", {}, "Count a bar in before recording"), h("input", { type: "checkbox", checked: store.get("countIn", true), onchange: (e) => store.set("countIn", e.target.checked) })), h("p", {}, "It goes with the tracks, at their tempo, when you play or record. It's never recorded itself.")); }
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
