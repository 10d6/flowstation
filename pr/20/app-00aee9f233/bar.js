// The playback window: one kept idea, the same in every world. Closed up it's
// a single line: play, the notes as light, the tempo. Opened out it has the
// notes themselves, how to hear it, and what the tempo reader made of it.
// Playing over it fades all but the line of notes; playing without it puts it away.
// An idea that's being worked on is different: it goes round, what's played
// over it is takes of a new track, and the window stays until Done.
import { h, store, time } from "./dom.js";
import { Compare } from "./compare.js";
import { clickControls } from "./click-panel.js";
import { quantizeControls } from "./quantize-panel.js";
import { areasOf, gridOf, inWords, played, quantAt, setQuant } from "./quantize.js";
import { slice, keyOf, tracksOf } from "./phrases.js";
import { Lane, Strip, notesOf } from "./strip.js";
import { changes } from "./tempo.js";
import { choose, dropTake, isPiece, loopOf, mergeInto, picked, piecesOf, settle, suggest, unroll, LONG } from "./loop.js";

const laid = new WeakMap(), cache = new WeakMap(), noted = (events) => { if (!cache.has(events)) cache.set(events, notesOf(events)); return cache.get(events); };

const icon = (d, size = 18) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); for (const [k, v] of Object.entries({ viewBox: "0 0 18 18", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v); const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); s.append(p); return s; };
const HEARD = [["mine", "My timing", "The first track conducts: the tempo bends as you played it, and the others follow"], ["steady", "Steady", "No conductor: drift taken out of all of it. Where you meant to slow down or speed up, it still does"], ["file", "The file", ""]];

export class Bar {
  constructor(el, ideas, click) {
    Object.assign(this, { el, ideas, click, idea: null, working: false, whole: false });
    // What floats above the window needs to know how tall it is.
    new ResizeObserver(() => document.body.style.setProperty("--bar", `${el.offsetHeight}px`)).observe(el);
     this.comparing = store.get("comparing", false);
    this.size = store.get("windowSize", {});
    el.addEventListener("click", (e) => { if (e.detail) e.target.closest?.("button")?.blur(); });   // so Space goes on meaning play
  }
  get open() { return this.working ? store.get("workOpen", true) : store.get("windowOpen", false); }
  facts() { if (this.whole && this.loop) { const n = piecesOf(this.idea).length, k = keyOf(this.idea); return [time(this.loop.times * this.loop.cycle), n > 1 && `${n} tracks`, k && `around ${k.name}`].filter(Boolean).join(" · "); } const s = slice(this.idea), k = keyOf(this.idea), n = tracksOf(this.idea).length; return [time(s.seconds), n > 1 ? `${n} tracks` : `${s.notes} ${s.notes === 1 ? "note" : "notes"}`, k && `around ${k.name}`].filter(Boolean).join(" · "); }
  // work: it's being worked on. whole: all of the piece is shown, rather than the idea it's made of.
  show(idea, { work = !!idea.piece, whole = work } = {}) {
    this.before?.();
    if (this.idea && (this.idea !== idea || this.whole !== whole)) this.ideas.stop();
    this.idea = idea; this.working = work; this.whole = whole; this.loop = null; this.looking = null; this.since = performance.now() / 1000; this.ideas.piece = whole ? idea : null; if (whole) idea.hearing = null;
    this.tempo = undefined; this.settings = this.floating = null;
    const I = this.ideas, btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);
    I.prepare(idea);
    this.text = h("span", { className: "facts" });
    this.play = btn({ className: "play", onclick: () => this.toggle() });
    this.save = btn({ className: "small main", title: idea.piece ? "The piece itself, to open here again. For audio or MIDI, use Export" : "The audio, the MIDI, and everything needed to open it here again", onclick: async () => {
      I.stop(); this.save.disabled = true;
      const ok = await I.save(idea);
      this.save.disabled = false;
      if (ok && this.idea === idea && !this.working) this.hide();
    } }, "Save");
    this.strip = new Strip(whole ? { from: 0, to: 1, length: 1, events: [], meter: 4 } : idea, {
      seek: (t) => { if (I.playing) I.play(idea, t); },
      trimming: () => { I.stop(); this.text.textContent = this.facts(); },
      trimmed: () => { I.touch(idea, "moving an end"); this.count(); },
      chosen: (key, from, to) => this.quantize(key, [from, to]),
    });
    this.bpm = h("span", { className: "bpm" });
    this.met = btn({ className: "icon met", "aria-label": "Metronome settings", title: "The metronome's sound, volume and beats in a bar", onclick: () => this.pop() }, icon("M6 2h6l3 14H3zM9 12l5-8M4 12h10"));
    this.ticks = btn({ className: "switch", role: "switch", "aria-label": "Metronome", title: "Metronome on or off (R)", onclick: () => this.tick() });
    this.out = btn({ className: "small", title: "Audio and MIDI, for use elsewhere", onclick: () => this.exporting() }, "Export"); this.out.hidden = !work;
    this.cmp = btn({ className: "small quiet", title: "What the tempo reader took for drift, and what for you", onclick: () => { this.comparing = !this.comparing; store.set("comparing", this.comparing); this.lay(); } }, "Compare");
    this.fold = btn({ className: "icon", onclick: () => this.expand(!this.open) });
    this.over = work ? h("div", { className: "levels which", role: "group", "aria-label": "Show" }, [[false, "Idea", "The first track by itself: where it starts and ends, and how it compares"], [true, "Piece", "All of it, going round"]].map(([w, name, title]) => h("button", { type: "button", title, "aria-pressed": String(w === whole), onclick: () => { if (w !== this.whole) this.show(idea, { work: true, whole: w }); } }, name)))
      : btn({ className: "small", title: "It goes round, and what you play over it becomes a new track", onclick: () => this.work() }, "Play over it");
    this.into = btn({ className: "small into", title: work ? "The same music as a piece on four tracks, where ideas can go anywhere. This one stays as it is" : "Start a piece with it, or keep it as one for later", onclick: () => (work ? this.onTimeline(idea) : this.piecing()) }, work ? "Tracks" : "Piece…");
    this.strip.el.classList.toggle("whole", whole);
    this.rounds = h("div", { className: "tempo rounds" }); this.takes = h("div", { className: "tempo takes" });
    this.beat = h("div", { className: "tempo beat" });
    this.panel = h("div", { className: "compare" });
    this.grip = btn({ className: "corner", "aria-label": "Resize", onpointerdown: (e) => this.resize(e) });
    this.el.replaceChildren(this.play, this.title = h("input", { className: "title", value: idea.name, "aria-label": "Name", maxLength: 60, spellcheck: false, onchange: (e) => { idea.name = e.target.value.trim() || idea.name; e.target.value = idea.name; I.touch(idea, "the name"); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } }), this.text,
      this.rows = h("div", { className: "tracks" }), this.bpm, this.over, this.into, this.cmp, h("div", { className: "metro" }, this.met, this.ticks), this.save, this.out, this.fold, work ? btn({ className: "small done", title: "Put it away. It stays under Ideas, with everything in it", onclick: () => this.hide() }, "Done") : btn({ className: "icon close", "aria-label": "Close", onclick: () => this.hide() }, "×"), this.takes, this.rounds, this.beat, this.panel, this.grip);
    this.text.textContent = this.facts();
    this.el.hidden = false; this.settings = null;
    this.tracks();
    this.lay();
    this.update();
    this.count();
  }
  // Keep going with it: it starts going round at once.
  work() { const idea = this.idea; if (!idea) return; this.ideas.stop(); this.show(idea, { work: true }); this.wanted = 0; this.begin(); }
  // Plays as soon as it's known how it goes round.
  async begin() {
    const idea = this.idea, at = this.wanted;
    if (at === undefined || !idea || !this.loop) return;
    // The second piano first: getting it ready stops the sound for a moment.
    await Promise.race([this.ideas.engine.making, new Promise((r) => setTimeout(r, 6000))]);
    if (this.wanted !== at || this.idea !== idea || !this.loop || this.ideas.playing) return;
    this.wanted = undefined; this.strip.head(at); this.ideas.play(idea, at);
  }
  expand(open) { store.set(this.working ? "workOpen" : "windowOpen", open); this.float(); this.tracks(); this.lay(); }
  // The tracks, a row each, with the one that's being played last. Closed up, all of them share the one line.
  tracks() {
    // Not while one's being named: it's done when that is.
    const a = document.activeElement; if (a?.tagName === "INPUT" && a.isConnected && this.rows.contains(a) && !this.named) return;
    const idea = this.idea, I = this.ideas, alone = this.working && !this.whole, all = this.whole && idea.loop ? piecesOf(idea) : tracksOf(idea).slice(0, alone ? 1 : undefined), many = this.working || all.length > 1, strip = this.strip;
    const btn = (label, d, onclick, on) => h("button", { type: "button", className: "tiny", "aria-label": label, title: label, "aria-pressed": on === undefined ? undefined : String(on), onclick }, icon(d, 15));
    this.measure();
    this.grid = this.tempo ? gridOf(idea, this.tempo) : null;
    if (this.looking !== null && !idea.layers?.[this.looking]?.takes) this.looking = null;
    this.all = all.map((t) => ({ ...t, key: t.own ? "own" : t.draft ? "draft" : `t${t.index}` }));
    const again = () => { this.tracks(); this.round(); if (I.playing?.piece) I.renew(); else if (I.playing) I.play(idea, I.time); };
    const holder = (t) => (t.own ? idea : t.draft ? idea.draft : idea.layers[t.index]);
    const mute = (t) => { const to = holder(t); if (t.muted) delete to.muted; else to.muted = true; I.touch(idea, t.muted ? `hearing ${t.name}` : `silencing ${t.name}`); again(); };
    const name = (t, to) => { this.named = true; setTimeout(() => { this.named = false; }); to = to.trim(); if (!to || to === t.name) return this.tracks(); holder(t)[t.own ? "track" : "name"] = to; I.touch(idea, "the name"); this.tracks(); this.round(); };
    const drop = (t) => { if (t.draft) { I.endTake(); delete idea.draft; } else if (t.own) idea.gone = true; else { idea.layers.splice(t.index, 1); this.looking = null; } this.float(); I.touch(idea, `deleting ${t.name}`); again(); this.say(`Deleted ${t.name}. Ctrl+Z brings it back`); };
    const who = (t) => h("div", { className: "who" }, h("div", { className: "called" }, t.draft ? h("i", { className: "dot", title: "What you play goes here" }) : null, h("input", { value: t.name, "aria-label": `Name of ${t.name}`, title: t.name, maxLength: 60, spellcheck: false, onchange: (e) => name(t, e.target.value), onblur: () => setTimeout(() => { if (this.idea) this.tracks(); }), onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } }), t.own && this.tempo && this.heard === "mine" && this.whole ? h("em", { title: "The other tracks, the metronome and quantizing all follow its timing" }, "Conductor") : null),
      h("div", { className: "tools" }, this.grid ? btn(`Quantize ${t.name}`, "M3 3v12M9 3v12M15 3v12M5 9h2M11 9h2", () => this.quantize(t.key), !!t.quant?.length) : null, this.whole && !t.draft && t.takes?.length > 1 ? btn(`Other takes of ${t.name}`, "M6 3h9v9M3 6h9v9H3z", () => { this.looking = this.looking === t.index ? null : t.index; this.tracks(); this.round(); }, this.looking === t.index) : null,
        t.draft ? null : btn(t.muted ? `Hear ${t.name}` : `Silence ${t.name}`, t.muted ? "M3 7h3l4-3v10l-4-3H3zM13 7l3 4M16 7l-3 4" : "M3 7h3l4-3v10l-4-3H3zM13 6a4 4 0 0 1 0 6", () => mute(t), !!t.muted), all.length > 1 && !alone ? btn(`Delete ${t.name}`, "M3 5h12M7 5V3h4v2M5 5l1 10h6l1-10M8 8v4M10 8v4", () => drop(t)) : null));
    const shown = this.all, [first, ...rest] = shown;
    strip.lanes = []; strip.key = first?.key; strip.el.classList.toggle("muted", !!first?.muted && this.open && many);
    strip.notes = (this.open ? shown.slice(0, 1) : shown.filter((t) => !t.muted)).flatMap((t) => this.notes(t));
    const row = (t) => { const lane = new Lane(strip, [], t.muted); lane.key = t.key; lane.notes = this.notes(t); strip.lanes.push(lane); return [who(t), h("div", { className: "line" }, lane.el)]; };
    // What's played next, or how to go on to another.
    const n = all.length + 1, d = this.whole && this.loop && picked(idea.draft), ready = !this.whole || !this.loop ? [] : d
      ? [h("button", { type: "button", className: "small another", title: "Enter, or the Keep button, does this too", onclick: () => { const t = this.newTrack(); if (t) this.say(`${t} is a track now. What you play next is track ${n}`); } }, "+ New track"), h("p", { className: "line" }, `Keeps ${d.name} as track ${n - 1}. What you play after that is track ${n}.`)]
      : [h("div", { className: "who next" }, h("div", { className: "called" }, h("i", { className: "dot" }), h("span", {}, `Track ${n}`))), h("p", { className: "line" }, `${I.playing ? "Play over it whenever you're ready" : "Press play, then play over it"}. ${this.loop.take < this.loop.times ? `A new take begins every ${time(this.loop.take * this.loop.cycle)}` : "A new take begins when the piece comes round"}, or when you stop.`)];
    this.rows.classList.toggle("many", many); this.many = many;
    this.rows.replaceChildren(...(many ? [...(first ? [who(first)] : []), strip.el, ...rest.flatMap(row), ...ready] : [strip.el]));
    this.text.textContent = this.facts();
    strip.redraw();
  }
  // A track's notes as they're shown: over the whole piece, that's every time round.
  notes(t) {
    if (!this.whole || !this.loop) return noted(played(t, this.grid).events);
    const l = this.loop, key = [l.zero, l.cycle, l.times, this.idea.from, this.idea.to, l.grid?.key, JSON.stringify(t.quant || 0)].join(), had = laid.get(t.events);
    if (had?.key === key) return had.notes;
    const notes = notesOf(unroll(t, this.idea, l).map(([k, s, b]) => [k * l.cycle + s, b])); laid.set(t.events, { key, notes });
    return notes;
  }
  // How long the piece is, and where its beats are.
  measure() {
    const idea = this.idea, s = this.strip;
    this.loop = this.whole && idea.loop && this.tempo !== undefined ? loopOf(idea, this.tempo) : null;
    if (!this.loop) return;
    const l = this.loop, all = l.times * l.cycle; Object.assign(s.idea, { to: all, length: all, meter: l.meter });
    s.rounds = Array.from({ length: l.times }, (_, k) => k * l.cycle); s.beats = l.beats.length ? s.rounds.flatMap((r) => l.beats.slice(0, -1).map((b) => r + b)) : [];
  }

  // ---- working on it --------------------------------------------------------------
  // How it goes round, and the takes of the track that's being played (or of one that's looked at again).
  round() {
    const idea = this.idea, I = this.ideas, l = this.loop, on = this.whole && !!l;
    this.rounds.hidden = this.takes.hidden = !on;
    if (!on) return;
    const btn = (props, text) => h("button", { type: "button", ...props }, text);
    const steps = (label, text, less, more) => h("div", { className: "steps", role: "group", "aria-label": label }, btn({ "aria-label": `${label}: less`, disabled: !less, onclick: less }, "−"), h("span", {}, text), btn({ "aria-label": `${label}: more`, onclick: more }, "+"));
    const set = (to) => { const at = I.playing ? I.time : null; I.stop(true); const { auto, ...was } = idea.loop; idea.loop = { ...was, ...to }; const n = loopOf(idea, this.tempo); if (!idea.loop.timed && n.cycle <= 40) idea.loop.times = Math.max(1, Math.round(LONG / n.cycle)); if (idea.loop.take >= idea.loop.times) delete idea.loop.take; I.touch(idea, "how it goes round"); this.tracks(); this.round(); if (at !== null) I.play(idea, at); else this.strip.head(Math.min(this.strip.at, this.strip.idea.length)); };
    const { bars, seconds } = idea.loop, times = l.times, jump = (n) => (n >= 8 ? 4 : 1), sizes = [1, 2, 4, 8, 16, 32].filter((n) => n < times);
    const pick = h("select", { "aria-label": "Each take lasts", onchange: (e) => { const n = Number(e.target.value); e.target.blur(); set({ take: n || undefined }); } }, h("option", { value: 0 }, "the whole piece"), sizes.map((n) => h("option", { value: n, selected: n === l.take }, `${n} ${n === 1 ? "loop" : "loops"} (${time(n * l.cycle)})`)));
    this.rounds.replaceChildren(h("span", {}, "Loop"), bars ? steps("Loop length", `${bars} ${bars === 1 ? "bar" : "bars"}`, bars > 1 && (() => set({ bars: bars - 1 })), () => set({ bars: bars + 1 })) : steps("Loop length", `${l.cycle.toFixed(1)} s`, l.cycle > 1 && (() => set({ seconds: Math.max(1, l.cycle - 0.5) })), () => set({ seconds: l.cycle + 0.5 })),
      h("span", {}, "times"), steps("Times round", String(times), times > 1 && (() => set({ times: Math.max(1, times - jump(times - 1)), timed: true })), () => set({ times: times + jump(times), timed: true })), h("span", {}, `= ${time(times * l.cycle)}`), h("span", { className: "gap" }), l.grid ? btn({ className: "small", title: "Quantize what you play next", onclick: () => this.asPlayed() }, `Input quantize: ${inWords(I.input)}`) : "", sizes.length ? h("label", {}, "Each take", pick) : "");
    // The takes.
    const draft = this.looking === null, d = draft ? idea.draft : idea.layers[this.looking], list = d?.takes || [];
    const hear = () => { if (I.playing) { I.playing.listening = true; I.renew(); } else { this.strip.head(0); I.play(idea, 0); } };
    const chose = (id) => { if (I.playing) I.endTake(); if (draft) d.pick = id; else choose(idea, this.looking, id); I.touch(idea, "choosing a take"); this.tracks(); this.round(); hear(); };
    const chip = (t) => btn({ "aria-pressed": String(t.id === d.pick), title: `${t.notes} ${t.notes === 1 ? "note" : "notes"}`, onclick: () => chose(t.id) }, t.name);
    const merge = btn({ className: "small", title: "One take from all of them. Where two struck nearly the same note together, the one closer to the beat stays. The takes are kept", onclick: () => { if (I.playing) I.endTake(); const m = mergeInto(d, l); if (m) chose(m.id); } }, "Merge takes");
    const gone = list.find((t) => t.id === d.pick), away = btn({ className: "small quiet", onclick: () => { if (!dropTake(d, d.pick, draft)) return; if (!draft) choose(idea, this.looking, d.pick); else if (!d.takes.length) delete idea.draft; I.touch(idea, `deleting ${gone.name}`); this.tracks(); this.round(); I.renew(); this.say(`Deleted ${gone.name}. Ctrl+Z brings it back`); } }, `Delete ${gone?.name || "take"}`);
    this.takes.hidden = !list.length;
    if (list.length) this.takes.replaceChildren(h("span", {}, `Takes of ${draft ? piecesOf(idea).at(-1).name : d.name}`), h("div", { className: "levels", role: "group", "aria-label": "Takes" }, list.map(chip)), list.filter((t) => !t.merged).length > 1 ? merge : "", draft || list.length > 1 ? away : "");
  }
  // The track being played is done: what's played next is another. Returns its name.
  newTrack() {
    const idea = this.idea, I = this.ideas;
    I.endTake();
    const t = settle(idea);
    if (!t) return null;
    this.looking = null; this.float(); I.touch(idea, `the new track, ${t.name}`); I.renew(); this.tracks(); this.round();
    return t.name;
  }
  // Is there a take that could become a track?
  get ready() { return this.whole && (!!picked(this.idea?.draft) || this.ideas.playing?.catcher?.notes > 2); }

  // Everything that depends on whether it's opened out, and how big it is.
  lay() {
    if (!this.idea) return;
    const s = this.size, open = this.open;
    this.el.classList.toggle("slim", !open);
    this.el.style.setProperty("--wide", s.w ? `${s.w}px` : "62rem"); this.el.style.setProperty("--lane", `${open ? (this.many ? s.many || 50 : s.open || 68) : s.slim || 20}px`);
    this.fold.replaceChildren(icon(open ? "M4 7l5 5 5-5" : "M4 11l5-5 5 5")); this.fold.setAttribute("aria-label", open ? "Close up to one line" : "Open out"); this.fold.setAttribute("aria-expanded", String(open));
    const can = !!this.tempo && !this.whole;
    this.cmp.hidden = !can; this.cmp.setAttribute("aria-pressed", String(this.comparing));
    const showing = open && can && this.comparing;
    this.panel.hidden = !showing;
    if (showing && this.view?.tempo !== this.tempo) { this.view = new Compare(this.idea, this.tempo); this.panel.replaceChildren(this.view.el); }
    this.strip.redraw(); if (showing) this.view.draw();
  }
  resize(e) {
    if (e.button) return;
    e.preventDefault(); const el = this.grip, x = e.clientX, y = e.clientY, w = this.el.offsetWidth, lane = this.strip.el.offsetHeight, key = this.open ? (this.many ? "many" : "open") : "slim";
    el.setPointerCapture(e.pointerId);
    const move = (m) => { this.size.w = Math.round(Math.max(300, w + m.clientX - x)); this.size[key] = Math.round(Math.max(this.open ? 44 : 20, Math.min(this.open ? 280 : 38, lane + y - m.clientY))); this.lay(); };
    const up = () => { el.removeEventListener("pointermove", move); store.set("windowSize", this.size); };
    el.addEventListener("pointermove", move); el.addEventListener("lostpointercapture", up, { once: true });
  }

  // ---- playing it ------------------------------------------------------------
  toggle(from) { const I = this.ideas, idea = this.idea; if (!idea) return; if (this.whole && !this.loop) { this.wanted = from ?? 0; return; } if (I.playing && from === undefined) { const at = I.time; I.stop(); this.strip.head(Math.min(this.strip.idea.length, at)); } else { if (from !== undefined) this.strip.head(from); I.play(idea, this.strip.at); } }
  // Another way of hearing it, without stopping.
  hear(how) {
    const idea = this.idea, I = this.ideas;
    if (!idea || !this.ways().includes(how)) return;
    const at = I.playing ? I.time : null;
    idea.hearing = how === "file" ? "file" : null;
    if (how !== "file" && idea.steady !== (how === "steady")) { idea.steady = how === "steady"; store.set("holdTempo", idea.steady); I.store(idea); }
    if (this.whole) this.tracks();
    if (at !== null) I.play(idea, at);
    this.row();
  }
  ways() { return HEARD.map(([k]) => k).filter((k) => k === "mine" || (k === "steady" ? !!this.tempo : !!this.idea?.file && !this.whole)); }
  get heard() { const i = this.idea; return i.hearing === "file" && i.file ? "file" : i.steady && this.tempo ? "steady" : "mine"; }
  next() { const w = this.ways(); if (w.length > 1) { this.hear(w[(w.indexOf(this.heard) + 1) % w.length]); return HEARD.find(([k]) => k === this.heard)[1]; } return null; }
  // A bar either way; two seconds where there's no beat.
  skip(d) {
    const i = this.strip.idea, at = this.strip.at;
    let to = at + d * 2;
    if (this.strip.beats.length) { const bars = this.strip.beats.filter((_, k) => k % (i.meter || 4) === 0); to = d < 0 ? bars.filter((b) => b < at - 0.25).at(-1) ?? i.from : bars.find((b) => b > at + 0.02) ?? i.to; }
    to = Math.max(0, Math.min(i.length, to));
    this.strip.head(to); if (this.ideas.playing) this.ideas.play(this.idea, to);
  }

  // ---- what floats over the window -------------------------------------------------
  // One at a time: the metronome's settings, quantizing, or exporting.
  float(kind = null, title = "", ...kids) {
    this.settings?.remove(); this.settings = null; this.floating = kind;
    if (kind !== "quantize" && this.strip?.area) { this.strip.area = null; this.strip.place(); }
    if (kind && this.idea) {
      this.settings = h("div", { className: "pop", role: "group", "aria-label": title }, h("div", { className: "setting" }, h("b", {}, title), h("button", { type: "button", className: "icon", "aria-label": "Close", onclick: () => this.float() }, "×")), ...kids);
      this.el.append(this.settings); this.fit();
    }
    this.met?.setAttribute("aria-expanded", String(this.floating === "metronome"));
  }
  // Over a tall window it comes down over the notes rather than off the top.
  fit() { const s = this.settings; if (!s) return; s.style.transform = ""; const top = s.getBoundingClientRect().top; if (top < 12) s.style.transform = `translateY(${12 - top}px)`; }
  pop(on = this.floating !== "metronome") {
    if (!on || !this.idea) return this.float();
    const I = this.ideas;
    this.float("metronome", "Metronome", ...clickControls(this.click, this.idea.meter || 4, (m) => { const i = this.idea, was = i.meter || 4; i.meter = m; if (i.loop?.bars) i.loop.bars = Math.max(1, Math.round((i.loop.bars * was) / m)); I.touch(i, "beats in a bar"); this.count(); }),
      h("p", {}, !this.tempo ? "There's no clear beat here for it to follow." : this.heard === "steady" ? "It's even, as everything is when it's held steady. It's never recorded or saved." : "It clicks on the conductor's beats: where the first track puts them. It's never recorded or saved."));
  }
  // There's one metronome, on or off, whether it's running by itself or going by an idea's beats.
  get clicks() { return this.click.running || (!!this.tempo && this.ideas.clicking); }
  tick() { const on = !this.clicks; this.ideas.setClicking(on); this.lit(); this.ticked?.(); return on; }
  lit() { this.ticks.disabled = !this.tempo && !this.click.running; this.ticks.setAttribute("aria-checked", String(this.clicks)); }

  // Quantizes a track, or an area of it. area: [from, to] as it's shown.
  quantize(key, area = null) {
    const t = this.all.find((x) => x.key === key), idea = this.idea, I = this.ideas;
    if (!t || !this.grid) return;
    if (this.floating === "quantize" && this.about === key && !area && !this.strip.area) return this.float();
    const holder = t.own ? idea : t.draft ? picked(idea.draft) : idea.layers[t.index], areas = !area ? null : this.loop ? areasOf(t, this.loop, ...area) : [area], mid = areas ? (areas[0][0] + areas[0][1]) / 2 : null;
    // Some of it may be quantized one way and some another: then it's the first way that's shown.
    const now = areas ? quantAt(holder.quant, mid) : holder.quant?.[0] || null, bar = this.strip.beats.filter((_, k) => k % (this.strip.idea.meter || 4) === 0), nth = (x) => bar.filter((b) => b <= x + 1e-3).length;
    const some = area && (() => { const a = Math.max(1, nth(area[0])), b = Math.max(a, nth(area[1] - 0.01)); const edge = (x) => bar.some((t) => Math.abs(t - x) < 0.01) || x >= this.strip.idea.to - 0.01, whole = edge(area[0]) && edge(area[1]); return `${whole ? "" : "part of "}${a === b ? `bar ${a}` : `bars ${a} to ${b}`}`; })();
    this.about = key; this.strip.area = area && { key, from: area[0], to: area[1] }; this.strip.place();
    this.float("quantize", `Quantize ${t.name}${area ? `, ${some}` : ""}`, quantizeControls(now, (q) => {
      const to = setQuant(holder.quant, areas, q); if (to) holder.quant = to; else delete holder.quant;
      if (!t.own && !t.draft) { const from = holder.takes?.find((x) => x.id === holder.pick); if (from) { if (to) from.quant = to; else delete from.quant; } }
      I.touch(idea, "quantizing", `q ${key} ${area}`); this.tracks(); this.fit();
      if (I.playing?.piece) I.renew(); else if (I.playing) { clearTimeout(this.soon); this.soon = setTimeout(() => { if (I.playing?.idea === idea && !I.playing.piece) I.play(idea, I.time); }, 200); }
    }), h("p", {}, area ? "Only the area you chose. The notes you played are kept, so you can change this at any time." : "All of this track. Drag across its notes to choose only some. The notes you played are kept, so you can change this at any time."));
  }
  // The same for what's played next.
  asPlayed() {
    if (this.floating === "input") return this.float();
    this.float("input", "Quantize what I play", quantizeControls(this.ideas.input, (q) => { this.ideas.setInput(q); this.round(); this.fit(); }), h("p", {}, "Each new take is drawn to the beat as it's caught. You hear yourself as you play; the take comes back quantized. It can be changed for any track afterwards."));
  }
  // Where it could go: a piece of its own, now or later, or one that's there already.
  piecing() {
    if (this.floating === "piece") return this.float();
    const idea = this.idea, go = (how, to) => { this.float(); this.toPiece(idea, how, to); }, some = this.piecesNow().slice(0, 6), one = (label, about, fn) => h("button", { type: "button", className: "small wide", onclick: fn }, h("span", {}, label), about ? h("em", {}, about) : null);
    this.float("piece", "Make a piece", one("Start a piece with it", "Opens its tracks", () => go("start")), one("Save as a piece", "For later. You go on as you were", () => go("save")), ...(some.length ? [h("p", {}, "Or keep it with a piece you have, to place when you know where:"), ...some.map((p) => one(p.name, "", () => go("add", p)))] : []));
  }
  exporting() {
    if (this.floating === "export") return this.float();
    const what = { mix: true, tracks: false, midi: false, ...store.get("export", {}) }, idea = this.idea, I = this.ideas, go = h("button", { type: "button", className: "small main" }, "Export");
    const box = (key, name, about) => h("label", { className: "setting" }, h("div", {}, h("div", {}, name), h("span", {}, about)), h("input", { type: "checkbox", checked: what[key], onchange: (e) => { what[key] = e.target.checked; store.set("export", what); go.disabled = !what.mix && !what.tracks && !what.midi; } }));
    go.disabled = !what.mix && !what.tracks && !what.midi;
    go.addEventListener("click", async () => { I.stop(); this.float(); this.out.disabled = true; await I.export(idea, what); this.out.disabled = false; });
    this.float("export", "Export", box("mix", "The whole piece", "One WAV, as you hear it"), box("tracks", "Each track", "A WAV for each"), box("midi", "MIDI", "A file for each track"), h("p", {}, "It goes in the piece's folder. A few minutes of music can take a while."), go);
  }

  // ---- the tempo -----------------------------------------------------------------
  async count() {
    const idea = this.idea, I = this.ideas, el = this.beat, key = I.tempoKey(idea);
    if (!this.loop) this.rounds.hidden = this.takes.hidden = true;
    if (!el.firstChild) el.textContent = "Listening for the beat…";
    const t = await I.tempo(idea);
    if (this.idea !== idea || this.beat !== el || key !== I.tempoKey(idea)) return;
    this.tempo = t;
    if (this.working && (!idea.loop || !isPiece(idea))) { idea.loop = { ...suggest(idea, t), auto: true }; I.history.settle(idea); }
    if (this.whole) { this.tracks(); this.round(); this.begin(); } else { this.strip.beats = t ? t.beats.map((b) => b + idea.from) : []; this.tracks(); }
    this.row(); this.lay();
    if (this.floating === "metronome") this.pop(true);
    if (this.idea === idea && I.playing?.piece) I.renew();
  }
  row() {
    const idea = this.idea, I = this.ideas, t = this.tempo, name = t && `${t.sure ? "" : "Maybe "}${t.bpm} BPM`, heard = this.heard;
    this.bpm.textContent = name || ""; this.lit();
    const pick = h("div", { className: "levels", role: "group", "aria-label": "Hear" }, HEARD.filter(([k]) => this.ways().includes(k)).map(([k, label, title]) => h("button", { type: "button", title: k === "file" ? `${idea.file.file}, as it is in the file` : title, "aria-pressed": String(k === heard), onclick: () => this.hear(k) }, label)));
    if (!t) { this.beat.replaceChildren(h("span", { className: "facts" }, "No clear beat, so it's saved just as you played it"), idea.file ? pick : ""); return; }
    const times = (by, label, title) => h("button", { type: "button", className: "times", title, "aria-label": title, disabled: (idea.times || 1) * by > 2 || (idea.times || 1) * by < 0.5, onclick: () => { const on = I.playing, at = this.strip.at; I.stop(); idea.times = (idea.times || 1) * by; if (idea.loop?.bars) idea.loop.bars = Math.max(1, Math.round(idea.loop.bars * by)); I.touch(idea, "the tempo"); this.count().then(() => { if (on && this.idea === idea) I.play(idea, at); }); } }, label);
    this.beat.replaceChildren(h("b", {}, name), times(0.5, "½", "Count it half as fast"), times(2, "×2", "Count it twice as fast"), h("span", { className: "facts" }, changes(t, (b) => time(b)).join(" · ")), pick);
  }
  // Something about the idea changed elsewhere (a phrase earlier, it stopped).
  update() {
    if (this.idea) this.lit();
    if (!this.idea) return;
    const p = this.ideas.playing, on = p?.idea === this.idea;
    if (this.wasOn && !on && this.ideas.ended) this.strip.head(this.started ?? this.idea.from);
    if (on && !this.wasOn) this.started = p.from;
    this.wasOn = on;
    this.el.classList.toggle("going", on);
    this.play.textContent = on ? "❚❚" : "▶"; this.play.setAttribute("aria-label", on ? "Pause" : "Play");
    if (this.whole && this.loop) { const d = this.idea.draft, key = [d?.count, d?.pick, d?.takes.length, on].join(); if (key !== this.seen) { this.seen = key; this.tracks(); this.round(); } }
    if (this.title.value !== this.idea.name && document.activeElement !== this.title) this.title.value = this.idea.name;
    this.save.title = this.idea.piece ? "The piece itself, to open here again. For audio or MIDI, use Export" : "The audio, the MIDI, and everything needed to open it here again";
    this.text.textContent = this.facts(); this.strip.redraw();
  }
  // Something was undone, or done again.
  async refresh() { const i = this.idea; if (!i) return; this.float(); this.tracks(); this.update(); await this.count(); if (this.idea === i && this.ideas.playing && !this.ideas.playing.piece) this.ideas.play(i, this.ideas.time); }
  say(text) { this.ideas.say(text, 5000); }
  frame() { if (this.idea && this.ideas.playing?.idea === this.idea) { const t = Math.min(this.strip.idea.length, this.ideas.time); this.strip.head(t); if (this.view && !this.panel.hidden) this.view.head(t - this.idea.from, this.heard === "steady"); } }
  hide() {
    if (!this.idea) return;
    this.ideas.stop();
    this.idea.hearing = null;
    this.idea = null; this.ideas.piece = null; this.working = this.whole = false; this.loop = null; this.seen = this.wanted = undefined; this.wasOn = false; this.view = null; this.settings = null;
    this.el.hidden = true; this.gone?.();
  }
}
