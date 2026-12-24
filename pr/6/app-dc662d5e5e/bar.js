// The playback window: one kept idea, the same in every world. Closed up it's
// a single line: play, the notes as light, the tempo. Opened out it has the
// notes themselves, how to hear it, and what the tempo reader made of it.
// Playing over it fades all but the line of notes; playing without it puts it away.
// An idea that's being worked on is different: it goes round, what's played
// over it is takes of a new track, and the window stays until Done.
import { h, store, time } from "./dom.js";
import { Compare } from "./compare.js";
import { clickControls } from "./click-panel.js";
import { slice, keyOf, tracksOf } from "./phrases.js";
import { Lane, Strip, notesOf } from "./strip.js";
import { changes } from "./tempo.js";
import { choose, dropTake, isPiece, loopOf, mergeInto, picked, piecesOf, settle, suggest, unroll, LONG } from "./loop.js";

const laid = new WeakMap(), cache = new WeakMap(), noted = (events) => { if (!cache.has(events)) cache.set(events, notesOf(events)); return cache.get(events); };

const icon = (d, size = 18) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); for (const [k, v] of Object.entries({ viewBox: "0 0 18 18", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v); const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); s.append(p); return s; };
const HEARD = [["mine", "My timing", "Just as you played it. The tempo bends to follow you"], ["steady", "Steady", "Drift taken out. Where you meant to slow down or speed up, it still does"], ["file", "The file", ""]];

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
  show(idea, { work = false, whole = work } = {}) {
    if (this.idea && (this.idea !== idea || this.whole !== whole)) this.ideas.stop();
    this.idea = idea; this.working = work; this.whole = whole; this.loop = null; this.looking = null; this.since = performance.now() / 1000; this.ideas.piece = whole ? idea : null; if (whole) idea.hearing = null;
    this.tempo = undefined; this.apart = new Set();   // tracks with a display of their own
    const I = this.ideas, btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);
    I.prepare(idea);
    this.text = h("span", { className: "facts" });
    this.play = btn({ className: "play", onclick: () => this.toggle() });
    this.save = btn({ className: "small main", title: "The audio, the MIDI, and everything needed to open it here again", onclick: async () => {
      I.stop(); this.save.disabled = true;
      const ok = await I.save(idea);
      this.save.disabled = false;
      if (ok && this.idea === idea && !this.working) this.hide();
    } }, "Save");
    this.strip = new Strip(whole ? { from: 0, to: 1, length: 1, events: [], meter: 4 } : idea, {
      seek: (t) => { if (I.playing) I.play(idea, t); },
      trimming: () => { I.stop(); this.text.textContent = this.facts(); },
      trimmed: () => { I.touch(idea); this.count(); },
    });
    this.bpm = h("span", { className: "bpm" });
    this.met = btn({ className: "icon met", "aria-label": "Metronome", title: "Metronome (R turns it on and off)", onclick: () => this.pop() }, icon("M6 2h6l3 14H3zM9 12l5-8M4 12h10"));
    this.cmp = btn({ className: "small quiet", title: "What the tempo reader took for drift, and what for you", onclick: () => { this.comparing = !this.comparing; store.set("comparing", this.comparing); this.lay(); } }, "Compare");
    this.fold = btn({ className: "icon", onclick: () => this.expand(!this.open) });
    this.over = work ? h("div", { className: "levels which", role: "group", "aria-label": "Show" }, [[false, "Idea", "The first track by itself: where it starts and ends, and how it compares"], [true, "Piece", "All of it, going round"]].map(([w, name, title]) => h("button", { type: "button", title, "aria-pressed": String(w === whole), onclick: () => { if (w !== this.whole) this.show(idea, { work: true, whole: w }); } }, name)))
      : btn({ className: "small", title: "It goes round, and what you play over it becomes a new track", onclick: () => this.work() }, "Play over it");
    this.strip.el.classList.toggle("whole", whole);
    this.rounds = h("div", { className: "tempo rounds" }); this.takes = h("div", { className: "tempo takes" });
    this.beat = h("div", { className: "tempo beat" });
    this.panel = h("div", { className: "compare" });
    this.grip = btn({ className: "corner", "aria-label": "Resize", onpointerdown: (e) => this.resize(e) });
    this.el.replaceChildren(this.play, h("input", { className: "title", value: idea.name, "aria-label": "Name", maxLength: 60, spellcheck: false, onchange: (e) => { idea.name = e.target.value.trim() || idea.name; e.target.value = idea.name; I.touch(idea); }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } }), this.text,
      this.rows = h("div", { className: "tracks" }), this.bpm, this.over, this.cmp, this.met, this.save, this.fold, work ? btn({ className: "small done", title: "Put it away. It stays under Ideas", onclick: () => this.hide() }, "Done") : btn({ className: "icon close", "aria-label": "Close", onclick: () => this.hide() }, "×"), this.takes, this.rounds, this.beat, this.panel, this.grip);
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
  expand(open) { store.set(this.working ? "workOpen" : "windowOpen", open); this.pop(false); this.lay(); }
  // The tracks. Together they're one display, over which the ends are set. Any
  // can be given its own; opened out, the rest have a line each as well.
  tracks() {
    const idea = this.idea, I = this.ideas, all = this.whole && idea.loop ? piecesOf(idea) : tracksOf(idea), many = all.length > 1, strip = this.strip, btn = (label, d, onclick, on) => h("button", { type: "button", className: "tiny", "aria-label": label, title: label, "aria-pressed": on === undefined ? undefined : String(on), onclick }, icon(d, 15));
    this.measure();
    this.apart = new Set([...this.apart].filter((i) => i < all.length && many));
    const rest = all.map((t, i) => ({ ...t, i })).filter((t) => !this.apart.has(t.i)), own = all.map((t, i) => ({ ...t, i })).filter((t) => this.apart.has(t.i));
    const mute = (t) => { const on = I.playing, to = t.i ? idea.layers[t.i - 1] : idea; if (t.muted) delete to.muted; else to.muted = true; I.touch(idea); this.tracks(); if (on?.piece) I.renew(); else if (on) I.play(idea, I.time); };
    const other = (t) => btn(`Other takes of ${t.name}`, "M6 3h9v9M3 6h9v9H3z", () => { this.looking = this.looking === t.i - 1 ? null : t.i - 1; this.tracks(); this.round(); }, this.looking === t.i - 1);
    const who = (t, tall) => {
      const away = t.own || t.draft ? null : btn(`Let go of ${t.name}`, "M5 5l8 8M13 5l-8 8", () => { if (away.dataset.sure) { I.stop(); idea.layers.splice(t.i - 1, 1); this.apart.clear(); this.looking = null; I.touch(idea); this.tracks(); } else { away.dataset.sure = 1; away.classList.add("sure"); away.setAttribute("aria-label", "Really let go?"); away.title = "Press again to let go of it for good"; } });
      return h("div", { className: "who" }, h("span", { title: t.name }, t.draft ? "New track" : t.name), btn(tall ? `Put ${t.name} back with the rest` : `Give ${t.name} its own display`, tall ? "M15 9H4M8 5L4 9l4 4" : "M10 3h5v5M15 3l-6 6M7 4H3v11h11v-4", () => { if (tall) this.apart.delete(t.i); else this.apart.add(t.i); this.tracks(); }, tall), this.whole && t.takes?.length > 1 ? other(t) : null, t.draft ? null : btn(t.muted ? `Hear ${t.name}` : `Silence ${t.name}`, t.muted ? "M3 7h3l4-3v10l-4-3H3zM13 7l3 4M16 7l-3 4" : "M3 7h3l4-3v10l-4-3H3zM13 6a4 4 0 0 1 0 6", () => mute(t), !!t.muted), away);
    };
    const row = (t, tall) => { const lane = new Lane(strip, this.whole ? [] : t.events, t.muted); if (this.whole) lane.notes = this.notes(t); strip.lanes.push(lane); return [who(t, tall), h("div", { className: tall ? "own" : "line" }, lane.el)]; };
    const one = rest.length === 1 && rest[0], label = one ? who(one, false) : h("div", { className: "who" }, h("span", {}, !rest.length ? "Start and end" : own.length ? "The rest" : "Together"));
    strip.lanes = []; strip.notes = rest.length ? rest.filter((t) => !t.muted).flatMap((t) => this.notes(t)) : [];
    this.rows.classList.toggle("many", many);
    this.rows.replaceChildren(...(many ? [...own.flatMap((t) => row(t, true)), label, strip.el, ...(one ? [] : rest.flatMap((t) => row(t, false)))] : [strip.el]));
    this.text.textContent = this.facts();
    strip.redraw();
  }
  // A track's notes as they're shown: over the whole piece, that's every time round.
  notes(t) {
    if (!this.whole || !this.loop) return noted(t.events);
    const l = this.loop, key = [l.zero, l.cycle, l.times, this.idea.from, this.idea.to].join(), had = laid.get(t.events);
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
    const set = (to) => { const at = I.playing ? I.time : null; I.stop(true); const { auto, ...was } = idea.loop; idea.loop = { ...was, ...to }; const n = loopOf(idea, this.tempo); if (!idea.loop.timed && n.cycle <= 40) idea.loop.times = Math.max(1, Math.round(LONG / n.cycle)); if (idea.loop.take >= idea.loop.times) delete idea.loop.take; I.touch(idea); this.tracks(); this.round(); if (at !== null) I.play(idea, at); else this.strip.head(Math.min(this.strip.at, this.strip.idea.length)); };
    const { bars, seconds } = idea.loop, times = l.times, jump = (n) => (n >= 8 ? 4 : 1), sizes = [1, 2, 4, 8, 16, 32].filter((n) => n < times);
    const pick = h("select", { "aria-label": "Each take lasts", onchange: (e) => { const n = Number(e.target.value); e.target.blur(); set({ take: n || undefined }); } }, h("option", { value: 0 }, "the whole piece"), sizes.map((n) => h("option", { value: n, selected: n === l.take }, `${n} ${n === 1 ? "loop" : "loops"} (${time(n * l.cycle)})`)));
    this.rounds.replaceChildren(h("span", {}, "Loop"), bars ? steps("Loop length", `${bars} ${bars === 1 ? "bar" : "bars"}`, bars > 1 && (() => set({ bars: bars - 1 })), () => set({ bars: bars + 1 })) : steps("Loop length", `${l.cycle.toFixed(1)} s`, l.cycle > 1 && (() => set({ seconds: Math.max(1, l.cycle - 0.5) })), () => set({ seconds: l.cycle + 0.5 })),
      h("span", {}, "times"), steps("Times round", String(times), times > 1 && (() => set({ times: Math.max(1, times - jump(times - 1)), timed: true })), () => set({ times: times + jump(times), timed: true })), h("span", {}, `= ${time(times * l.cycle)}`), sizes.length ? h("label", {}, "Each take", pick) : "");
    // The takes.
    const draft = this.looking === null, d = draft ? idea.draft : idea.layers[this.looking], list = d?.takes || [];
    const hear = () => { if (I.playing) { I.playing.listening = true; I.renew(); } else { this.strip.head(0); I.play(idea, 0); } };
    const chose = (id) => { if (I.playing) I.endTake(); if (draft) d.pick = id; else choose(idea, this.looking, id); I.touch(idea); this.tracks(); this.round(); hear(); };
    const chip = (t) => btn({ "aria-pressed": String(t.id === d.pick), title: `${t.notes} ${t.notes === 1 ? "note" : "notes"}`, onclick: () => chose(t.id) }, t.name);
    const merge = btn({ className: "small", title: "One take from all of them. Where two struck nearly the same note together, the one closer to the beat stays. The takes are kept", onclick: () => { if (I.playing) I.endTake(); const m = mergeInto(d, l); if (m) chose(m.id); } }, "Merge takes");
    const away = btn({ className: "small quiet", onclick: () => { if (!away.dataset.sure) { away.dataset.sure = 1; away.textContent = "Really?"; return; } if (dropTake(d, d.pick, draft)) { if (!draft) choose(idea, this.looking, d.pick); I.touch(idea); this.tracks(); this.round(); I.renew(); } } }, "Let go");
    this.takes.replaceChildren(h("span", {}, draft ? "New track" : d.name), ...(list.length ? [h("div", { className: "levels", role: "group", "aria-label": "Takes" }, list.map(chip)), list.filter((t) => !t.merged).length > 1 ? merge : "", draft || list.length > 1 ? away : ""] : [h("span", { className: "facts" }, `${I.playing ? "Play over it whenever you're ready" : "Press play, then play over it"}. ${l.take < times ? `A new take begins every ${time(l.take * l.cycle)}` : "A new take begins when the piece comes round"}, or when you stop.`)]));
  }
  // The track being played is done: what's played next is another. Returns its name.
  newTrack() {
    const idea = this.idea, I = this.ideas;
    I.endTake();
    const t = settle(idea);
    if (!t) return null;
    this.looking = null; I.touch(idea); I.renew(); this.tracks(); this.round();
    return t.name;
  }
  // Is there a take that could become a track?
  get ready() { return this.whole && (!!picked(this.idea?.draft) || this.ideas.playing?.catcher?.notes > 2); }

  // Everything that depends on whether it's opened out, and how big it is.
  lay() {
    if (!this.idea) return;
    const s = this.size, open = this.open;
    this.el.classList.toggle("slim", !open);
    this.el.style.setProperty("--wide", s.w ? `${s.w}px` : "62rem"); this.el.style.setProperty("--lane", `${open ? s.open || 68 : s.slim || 20}px`);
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
    e.preventDefault(); const el = this.grip, x = e.clientX, y = e.clientY, w = this.el.offsetWidth, lane = this.strip.el.offsetHeight, key = this.open ? "open" : "slim";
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
    if (how !== "file" && idea.steady !== (how === "steady")) { idea.steady = how === "steady"; store.set("holdTempo", idea.steady); I.touch(idea); }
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

  // ---- the metronome -----------------------------------------------------------
  pop(on = !this.settings) {
    this.settings?.remove(); this.settings = null;
    if (on && this.idea) {
      const I = this.ideas;
      this.settings = h("div", { className: "pop", role: "group", "aria-label": "Metronome" }, h("div", { className: "setting" }, h("b", {}, "Metronome"), h("button", { type: "button", className: "small", "aria-pressed": String(I.clicking), disabled: !this.tempo, onclick: () => { this.tick(); this.pop(true); } }, I.clicking ? "On" : "Off")),
        ...clickControls(this.click, this.idea.meter || 4, (m) => { const i = this.idea, was = i.meter || 4; i.meter = m; if (i.loop?.bars) i.loop.bars = Math.max(1, Math.round((i.loop.bars * was) / m)); I.touch(i); if (this.whole) { const at = I.playing && I.time; I.stop(); this.tracks(); this.round(); if (at !== null && at !== false) I.play(i, at); } }),
        h("p", {}, this.tempo ? "With My timing it clicks where it takes your beats to be, so you can hear whether it's right. With Steady it's even. It's never recorded or saved." : "There's no clear beat here for it to follow."));
      this.el.append(this.settings);
      const top = this.settings.getBoundingClientRect().top;
      if (top < 12) this.settings.style.transform = `translateY(${12 - top}px)`;   // a low window: over the notes rather than off the top
    }
    this.met?.setAttribute("aria-expanded", String(!!this.settings));
  }
  tick() { const I = this.ideas; I.clicking = !I.clicking; store.set("clicking", I.clicking); this.met.setAttribute("aria-pressed", String(I.clicking)); if (this.settings) this.pop(true); return I.clicking; }

  // ---- the tempo -----------------------------------------------------------------
  async count() {
    const idea = this.idea, I = this.ideas, el = this.beat, key = I.tempoKey(idea);
    if (!this.loop) this.rounds.hidden = this.takes.hidden = true;
    if (!el.firstChild) el.textContent = "Listening for the beat…";
    const t = await I.tempo(idea);
    if (this.idea !== idea || this.beat !== el || key !== I.tempoKey(idea)) return;
    this.tempo = t;
    if (this.working && (!idea.loop || !isPiece(idea))) idea.loop = { ...suggest(idea, t), auto: true };
    if (this.whole) { this.tracks(); this.round(); this.begin(); } else this.strip.beats = t ? t.beats.map((b) => b + idea.from) : [];
    this.row(); this.lay();
    if (this.settings) this.pop(true);
  }
  row() {
    const idea = this.idea, I = this.ideas, t = this.tempo, name = t && `${t.sure ? "" : "Maybe "}${t.bpm} BPM`, heard = this.heard;
    this.bpm.textContent = name || ""; this.met.setAttribute("aria-pressed", String(I.clicking));
    const pick = h("div", { className: "levels", role: "group", "aria-label": "Hear" }, HEARD.filter(([k]) => this.ways().includes(k)).map(([k, label, title]) => h("button", { type: "button", title: k === "file" ? `${idea.file.file}, as it is in the file` : title, "aria-pressed": String(k === heard), onclick: () => this.hear(k) }, label)));
    if (!t) { this.beat.replaceChildren(h("span", { className: "facts" }, "No clear beat, so it's saved just as you played it"), idea.file ? pick : ""); return; }
    const times = (by, label, title) => h("button", { type: "button", className: "times", title, "aria-label": title, disabled: (idea.times || 1) * by > 2 || (idea.times || 1) * by < 0.5, onclick: () => { const on = I.playing, at = this.strip.at; I.stop(); idea.times = (idea.times || 1) * by; if (idea.loop?.bars) idea.loop.bars = Math.max(1, Math.round(idea.loop.bars * by)); I.touch(idea); this.count().then(() => { if (on && this.idea === idea) I.play(idea, at); }); } }, label);
    this.beat.replaceChildren(h("b", {}, name), times(0.5, "½", "Count it half as fast"), times(2, "×2", "Count it twice as fast"), h("span", { className: "facts" }, changes(t, (b) => time(b)).join(" · ")), pick);
  }
  // Something about the idea changed elsewhere (a phrase earlier, it stopped).
  update() {
    if (!this.idea) return;
    const p = this.ideas.playing, on = p?.idea === this.idea;
    if (this.wasOn && !on && this.ideas.ended) this.strip.head(this.started ?? this.idea.from);
    if (on && !this.wasOn) this.started = p.from;
    this.wasOn = on;
    this.el.classList.toggle("going", on);
    this.play.textContent = on ? "❚❚" : "▶"; this.play.setAttribute("aria-label", on ? "Pause" : "Play");
    if (this.whole && this.loop) { const d = this.idea.draft, key = [d?.count, d?.pick, d?.takes.length, on].join(); if (key !== this.seen) { this.seen = key; this.tracks(); this.round(); } }
    this.text.textContent = this.facts(); this.strip.redraw();
  }
  frame() { if (this.idea && this.ideas.playing?.idea === this.idea) { const t = Math.min(this.strip.idea.length, this.ideas.time); this.strip.head(t); if (this.view && !this.panel.hidden) this.view.head(t - this.idea.from, this.heard === "steady"); } }
  hide() {
    if (!this.idea) return;
    this.ideas.stop();
    this.idea.hearing = null;
    this.idea = null; this.ideas.piece = null; this.working = this.whole = false; this.loop = null; this.seen = this.wanted = undefined; this.wasOn = false; this.view = null; this.settings = null;
    this.el.hidden = true;
  }
}
