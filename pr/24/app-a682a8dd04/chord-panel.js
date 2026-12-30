// Chords in a piece's window: their lane above the tracks, and the map for finding them. What a chord is, and how
// well one fits, is in chords.js; this shows it, and does what's asked. work: the window it's in (workspace.js).
import { h, store } from "./dom.js";
import { copyChord, twice } from "./copying.js";
import { EVERY, SCALES, RANGES, ROWS, SHORT, arps, chordAt, chordMap, chordName, chordsEnd, dropChord, fit, guesses, half, holds, homeName, inScale, keyName, moveChord, numeral, putChord, shortlist, sizeChord, swapChord } from "./chords.js";
import { audible, barName, bpmOf, notesIn, spanOf } from "./timeline.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids), same = (a, b) => !!a && !!b && a.root === b.root && a.notes.join() === b.notes.join(), still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export class Chords {
  // open: the map is showing. chosen: a chord on the lane. spot: where the next goes, { at, length }, which
  // only moves when it's moved, or a chord has been placed or taken away. long: how long the next is. tried: one from the map.
  constructor(work) {
    Object.assign(this, { work, open: false, chosen: null, spot: null, tried: null, shown: new Map(), cells: [], range: store.get("chordRange", "key") });
    this.canvas = h("canvas"); this.head = h("i", { className: "at" }); this.sel = { id: null, el: btn({ className: "sel", hidden: true, title: "Where the next chord goes. Drag it, or its edges" }, h("i", { className: "end from" }), h("i", { className: "end to" })), at: 0, long: 4, to: [0, 4] }; this.drop = h("i", { className: "spot drop2", hidden: true });
    this.lane = h("div", { className: "lane", role: "group", "aria-label": "Chords", title: "Click where you want a chord, or drag across a stretch" }, this.canvas, this.sel.el, this.drop, this.head);
    this.side = h("div", { className: "chordside" });
    this.menu = h("select", { "aria-label": "Which chords the map shows", onchange: (e) => { this.range = e.target.value; store.set("chordRange", this.range); e.target.blur(); this.refresh(); } });
    this.every = h("select", { "aria-label": "How often the chords sound", title: "How often each chord sounds while it lasts", onchange: (e) => { const x = this.piece.chordTrack, v = e.target.value; if (v) x.every = v; else delete x.every; e.target.blur(); if (this.trying) this.work.pieces.stop(); this.work.did("how often the chords sound"); } }, Object.entries(EVERY).map(([id, name]) => h("option", { value: id }, name)));
    this.about = h("p", { role: "status" }); this.puts = btn({ className: "small main", onclick: () => this.place() });
    this.best = h("div", { className: "best" }); this.map = h("div", { className: "map", role: "group", "aria-label": "Chord map" });
    this.finder = h("div", { className: "finder", role: "group", "aria-label": "Finding chords", hidden: true }, h("div", { className: "bar" }, this.menu, this.every, this.about, h("span", { className: "gap" }), this.puts, btn({ className: "icon", "aria-label": "Close the chord map", onclick: () => this.show(false) }, "×")), h("div", { className: "find" }, this.best, this.map));
    this.lane.addEventListener("wheel", (e) => { e.preventDefault(); work.roll.el.dispatchEvent(new WheelEvent("wheel", e)); }, { passive: false });
    new ResizeObserver(() => this.layout()).observe(this.lane); this.pointing();
  }
  get piece() { return this.work.piece; }
  // Another piece.
  fresh() { this.shown.forEach((s) => s.el.remove()); this.shown.clear(); this.chosen = this.spot = this.long = this.tried = this.run = null; this.before = undefined; this.open = false; this.finder.hidden = true; }
  show(on) {
    this.open = on; this.finder.hidden = !on; if (on) { if (!this.spot || this.work.chosen) this.spot = this.start(); this.work.desk.scrollTop = 0; } else { this.tried = null; if (this.trying) this.work.pieces.stop(); }
    this.refresh(); this.work.tools();
  }

  // ---- the key -------------------------------------------------------------------
  // Guessed from the notes alone: a chord that's put in never moves the map it came from.
  get key() { const p = this.piece; return p.key?.none ? null : p.key || this.guess; }
  notes() { const p = this.piece; return p.placed.flatMap((i) => notesIn(i, p).map((n) => ({ q: i.at + n.q, e: i.at + n.e, n: n.n, i }))); }
  setKey(key) { this.piece.key = key; this.work.did("the key"); this.keys(true); }
  keys(again = false) {
    const w = this.work, p = this.piece; if (w.floating === "key" && !again) return w.float();
    const now = this.key, could = guesses(this.all, p.chords), is = (k) => !!p.key && p.key.home === k.home && p.key.scale === k.scale, scale = now?.scale || "major";
    const home = h("select", { "aria-label": "Home note", onchange: (e) => this.setKey({ home: Number(e.target.value), scale }) }, now ? "" : h("option", { value: "", selected: true }, "Home"), Array.from({ length: 12 }, (_, k) => h("option", { value: k, selected: now?.home === k }, homeName(k, scale))));
    const scales = h("select", { "aria-label": "Scale", onchange: (e) => this.setKey({ home: now?.home ?? 0, scale: e.target.value }) }, Object.entries(SCALES).map(([id, [name]]) => h("option", { value: id, selected: scale === id }, name)));
    w.float("key", "Key", could.length ? h("p", {}, "From the notes it could be:") : "", h("div", { className: "levels" }, could.map((k) => btn({ "aria-pressed": String(is(k)), onclick: () => this.setKey(k) }, keyName(k)))), h("div", { className: "setting" }, home, scales),
      h("div", { className: "levels" }, btn({ "aria-pressed": String(!p.key), onclick: () => this.setKey(null) }, "Guess from the notes"), btn({ "aria-pressed": String(!!p.key?.none), onclick: () => this.setKey({ none: true }) }, "Not decided")), h("p", {}, "It never changes a note. It's for naming chords, and for which are offered."));
  }

  // ---- where the next one goes ------------------------------------------------------
  // The chord that's chosen, or else the spot.
  get target() { const c = this.piece.chords.find((x) => x.id === this.chosen); if (c) return { at: c.at, length: c.length, kind: "chord", c }; return { ...(this.spot ||= this.start()), kind: "spot" }; }
  // Where it is to begin with: under the idea that's chosen, at the first bar that's open (all of it, for a short one), or else after the last chord.
  start() {
    const p = this.piece, i = this.work.chosen; this.long ||= p.meter;
    if (i) { const [a, b] = spanOf(i, p), at = Math.max(0, half(a)), length = Math.max(SHORT, half(b) - at); if (length <= p.meter * 1.25 && !chordAt(p, at)) { this.long = length; return { at, length }; } for (let q = at; q < b - 0.5; q += 0.5) { const g = this.gap(q); if (g) return g; } }
    return { at: chordsEnd(p), length: this.long };
  }
  under(t) { return this.all.filter((n) => audible(this.piece, this.piece.parts.find((x) => x.id === n.i.part)) && n.e > t.at + 0.06 && n.q < t.at + t.length - 0.06).map((n) => ({ q: Math.max(n.q, t.at), e: Math.min(n.e, t.at + t.length), n: n.n })); }
  words(t) { const m = this.piece.meter, a = Math.floor(t.at / m), beat = t.at - a * m, to = Math.ceil((t.at + t.length) / m - 0.001) - 1; return to > a ? `bars ${barName(a)} to ${barName(to)}` : `bar ${barName(a)}${beat ? `, beat ${beat + 1}` : ""}`; }
  // The open place a click means: as long as the next is to be, at a bar, or a division of one if that's shorter.
  gap(q) {
    const p = this.piece, m = p.meter, long = this.long || m, step = long < m && m % long === 0 ? long : m; if (chordAt(p, q)) return null;
    let at = Math.floor(q / step) * step, to = Infinity; for (const c of p.chords) { if (c.at + c.length <= q) at = Math.max(at, c.at + c.length); if (c.at > q) to = Math.min(to, c.at); } return { at, length: Math.min(long, to - at) };
  }
  // The first open place from a beat on.
  next(q) { const p = this.piece; for (let c; (c = chordAt(p, q)); ) q = c.at + c.length; return { at: q, length: Math.min(this.long || p.meter, ...p.chords.filter((c) => c.at > q).map((c) => c.at - q)) }; }
  choose(id) { this.chosen = id; this.tried = this.run = null; if (id) this.work.roll.pick(null); this.refresh(); this.work.tools(); }
  aimAt(spot) { this.chosen = null; this.spot = spot; if (this.trying) this.work.pieces.stop(); this.work.roll.pick(null); if (!this.open) return this.show(true); this.refresh(); this.work.tools(); }
  // Something else was chosen, or nothing. Returns whether there was a chord to let go of.
  clear() { const had = !!this.chosen; this.chosen = this.run = null; if (this.piece) { this.refresh(); if (had) this.work.tools(); } return had; }

  // ---- trying and placing --------------------------------------------------------------
  get trying() { const P = this.work.pieces; return (P.playing || P.waiting)?.chord || null; }
  ready() { const t = this.piece.chordTrack; t.sound ||= this.work.plain(); }
  // It's heard with what's there, from two beats before, so the change into it is heard.
  hear(chord) {
    const w = this.work, P = w.pieces, on = same(this.trying, chord); if (w.rec) return P.say("Stop recording first", 3000);
    if (on) return P.stop();
    const t = this.target; this.tried = chord; this.ready(); this.before ??= w.at;
    if (!P.play(Math.max(Math.min(0, P.plan.from), t.at - 2), { until: t.at + t.length, chord: { ...chord, at: t.at, length: t.length } })) P.say("The piano isn't ready yet");
    this.refresh();
  }
  // Playing changed. After one was tried, the playhead goes back to where it was.
  update() { const w = this.work, P = w.pieces; if (this.before !== undefined && !this.trying) { const at = this.before; this.before = undefined; if (!P.playing && !P.waiting) { w.at = at; w.follow(); } } this.lights(); this.marks(); }
  place(chord = this.tried, o = null) {
    const p = this.piece, w = this.work, t = o || this.target; if (!chord) return; if (this.trying) w.pieces.stop();
    // Chords go at a steady tempo, so from here on there is one.
    this.ready(); if (!p.tempo && !p.conductor) p.tempo = Math.round(bpmOf(p) * 10) / 10;
    const name = chordName(chord, this.key); if (t.kind === "chord") swapChord(p, t.c.id, chord); else putChord(p, chord, t.at, t.length);
    // On to the next open place. One that was dragged in only moves it if it's in the way.
    if (t.kind === "spot" || (t.kind === "drop" && this.spot && chordAt(p, this.spot.at))) this.spot = this.next(t.at + t.length);
    this.tried = null; w.did(t.kind === "chord" ? `changing a chord to ${name}` : `placing ${name}`); w.tools();
  }
  remove() { const p = this.piece, c = p.chords.find((x) => x.id === this.chosen); if (!c) return false; const name = chordName(c, this.key); dropChord(p, c.id); this.chosen = null; this.spot = { at: c.at, length: c.length }; this.work.did(`deleting ${name}`); this.work.pieces.say(`${name} deleted. Ctrl Z brings it back`, 4000); return true; }
  // By the arrows. What it passes over on the way is as it was once it's past.
  nudge(d) {
    const p = this.piece, c = p.chords.find((x) => x.id === this.chosen); if (!c && this.open && document.activeElement === this.sel.el) { this.aimAt({ ...this.spot, at: Math.max(0, this.spot.at + d) }); return true; } if (!c) return false;
    if (this.run?.id !== c.id || this.run.now !== p.chords) this.run = { id: c.id, chords: p.chords };
    p.chords = this.run.chords.map((x) => (x.id === c.id ? { ...x, at: c.at, length: c.length } : x)); moveChord(p, c.id, c.at + d); this.run.now = p.chords; this.work.did(`moving ${chordName(c, this.key)}`, `c ${c.id}`); return true;
  }

  // ---- showing it ------------------------------------------------------------------------
  refresh() {
    const p = this.piece; if (!p) return; this.all = this.notes(); this.guess = guesses(this.all)[0] || null; if (this.chosen && !p.chords.some((c) => c.id === this.chosen)) this.chosen = null;
    const key = this.key, b = this.work.keyed; b.textContent = p.key?.none ? "Key not decided" : key ? `${keyName(key)}${p.key ? "" : "?"}` : "Key"; b.title = p.key ? "The key" : key ? "The key, as a guess from the notes. Click to change it" : "The key. There's not enough here yet to guess it from";
    const gone = new Set(this.shown.keys());
    for (const c of p.chords) {
      let s = this.shown.get(c.id); gone.delete(c.id);
      if (!s) { const name = h("b"), num = h("span"), el = btn({ className: "chord" }, name, num, h("i", { className: "end from" }), h("i", { className: "end to" })); s = { id: c.id, el, name, num, at: c.at, long: c.length }; el.addEventListener("focus", () => { if (el.matches(":focus-visible") && this.chosen !== c.id) this.choose(c.id); }); el.addEventListener("dblclick", () => this.show(true)); this.lane.insertBefore(el, this.head); this.shown.set(c.id, s); }
      Object.assign(s, { c, to: [c.at, c.length] }); s.name.textContent = chordName(c, key); s.num.textContent = numeral(c, key); s.el.setAttribute("aria-label", `${s.name.textContent}, ${this.words({ at: c.at, length: c.length })}`); s.el.setAttribute("aria-pressed", String(c.id === this.chosen));
    }
    if (this.spot) { const o = this.sel, { at, length } = this.spot; o.to = [at, length]; if (o.el.hidden) { o.at = at; o.long = length; } o.el.setAttribute("aria-label", `Where the next chord goes, ${this.words(this.spot)}`); }
    for (const id of gone) { this.shown.get(id).el.remove(); this.shown.delete(id); }
    this.lane.classList.toggle("off", !audible(p, p.chordTrack)); this.header(); if (this.open) this.find(); this.lights(); this.layout();
  }
  header() {
    const p = this.piece, x = p.chordTrack, S = this.side, a = document.activeElement, had = S.contains(a) ? a.getAttribute("aria-label") : null; if (had && a.matches("input, select")) return;
    const flip = (k, what) => { if (x[k]) delete x[k]; else x[k] = true; this.work.did(what); }, inst = h("select", { "aria-label": "Instrument of the chords", title: "What the chords are played on" }, this.work.sounds().map((s, k) => (!arps(s) || s.name === x.sound?.name ? h("option", { value: k, selected: s.name === (x.sound || this.work.plain())?.name }, s.name) : "")));
    inst.addEventListener("change", () => { x.sound = this.work.sounds()[Number(inst.value)]; inst.blur(); this.work.did("the instrument of the chords"); });
    S.replaceChildren(btn({ className: "fold", "aria-expanded": String(this.open), "aria-label": "Chords, and the map for finding them", title: "Find chords (H)", onclick: () => this.show(!this.open) }, h("i"), h("span", {}, "Chords")), ...(p.chords.length ? [inst, btn({ className: "ms", "aria-pressed": String(!!x.muted), "aria-label": "Mute the chords", title: "Mute", onclick: () => flip("muted", x.muted ? "hearing the chords" : "muting the chords") }, "M"), btn({ className: "ms", "aria-pressed": String(!!x.solo), "aria-label": "Solo the chords", title: "Solo", onclick: () => flip("solo", "solo for the chords") }, "S"),
      h("input", { type: "range", min: 0, max: 1, step: 0.01, value: x.volume ?? 0.8, "aria-label": "Volume of the chords", title: "Volume", oninput: (e) => { x.volume = Number(e.target.value); this.work.pieces.touch(p, "the volume of the chords", "v chords"); }, onchange: (e) => e.target.blur() })] : []));
    if (had) [...S.querySelectorAll("button")].find((e) => e.getAttribute("aria-label") === had)?.focus({ preventScroll: true });
  }
  find() {
    const p = this.piece, key = this.key, t = this.target, notes = this.under(t), range = key ? this.range : this.range === "minor" ? "minor" : "major", sign = JSON.stringify([key, range]);
    // The map is only made again when what's on it changes; what fits only moves its lines.
    if (this.sign !== sign) {
      this.sign = sign; const cols = (this.cols = chordMap(key, range)); this.cells = [];
      this.menu.replaceChildren(...Object.entries(RANGES).filter(([id]) => key || id === "major" || id === "minor").map(([id, name]) => h("option", { value: id, selected: id === range }, name)));
      this.map.style.setProperty("--n", cols.length); this.map.replaceChildren(h("i"), ...cols.map((c) => h("span", { className: `num${c.borrowed ? " borrowed" : ""}` }, numeral(c.rows[2], key) || "")), ...ROWS.flatMap((row, k) => [h("span", { className: "deg" }, row), ...cols.map((c) => (c.rows[k] ? this.cell(c.rows[k], c.borrowed) : h("i")))]));
    }
    for (const x of this.cells) { const f = notes.length ? fit(x.chord, notes) : 0; x.el.style.setProperty("--fit", f.toFixed(3)); x.el.classList.toggle("good", f > 0.85); x.el.title = notes.length ? `${x.name} holds ${notes.filter((n) => holds(x.chord, n.n)).length} of ${notes.length} notes` : x.name; }
    const l = shortlist(this.cols, notes, key), s = JSON.stringify([l, key]);
    if (this.listed !== s) { this.listed = s; this.cards = []; this.best.replaceChildren(h("span", { className: "num" }, notes.length ? "Fit best" : l.length ? "In the key" : ""), ...(l.length ? l.map(({ chord, why }) => { const el = btn({ className: "card" }, h("b", {}, chordName(chord, key)), h("em", {}, numeral(chord, key)), h("small", {}, why)); this.liftable(el, chord); this.cards.push({ el, chord }); return el; }) : [h("p", {}, "Choose a key, or put something on a track, and what fits is here.")])); }
    this.every.value = p.chordTrack.every || "";
    const w = this.words(t), n = notes.length ? `${notes.length} note${notes.length > 1 ? "s" : ""}` : "nothing on the tracks";
    this.about.textContent = t.kind === "chord" ? `${chordName(t.c, key)} is chosen, ${w}. Tap another to hear it there` : `${w[0].toUpperCase()}${w.slice(1)}: ${n}. Tap a chord to hear it there`;
    this.puts.hidden = !this.tried; if (this.tried) this.puts.textContent = t.kind === "chord" ? `Change to ${chordName(this.tried, key)}` : `Place ${chordName(this.tried, key)} at ${w}`;
    this.marks();
  }
  marks() { const on = this.trying; for (const x of [...this.cells, ...(this.cards || [])]) { x.el.setAttribute("aria-pressed", String(same(x.chord, this.tried))); x.el.classList.toggle("heard", same(x.chord, on)); } }
  cell(chord, borrowed) { const name = chordName(chord, this.key), el = btn({ className: `cell${borrowed ? " borrowed" : ""}` }, name); this.cells.push({ el, chord, name }); this.liftable(el, chord); return el; }
  // Each chord's notes, lit in every track for as long as it lasts, and the scale while chords are being found.
  lights() {
    const p = this.piece; if (!p) return; const c = this.trying, key = this.key;
    this.work.roll.lights = { chords: c ? [...p.chords.filter((x) => x.at >= c.at + c.length || x.at + x.length <= c.at), { ...c, bright: true }] : p.chords.map((x) => (x.id === this.chosen ? { ...x, bright: true } : x)), scale: this.open && key ? (n) => inScale(key, n) : null }; this.work.roll.dirty = true;
  }

  // ---- the lane -----------------------------------------------------------------------------
  // It goes by the tracks' view, and everything on it eases to where it's going.
  shift(by) { for (const s of this.shown.values()) { s.at += by; s.to = [s.to[0] + by, s.to[1]]; } if (this.spot) { this.spot = { ...this.spot, at: this.spot.at + by }; this.sel.at += by; this.sel.to = [this.sel.to[0] + by, this.sel.to[1]]; } }
  frame(dt) {
    const f = still() ? 1 : 1 - Math.exp(-dt * 14); let moving = false;
    for (const s of [this.sel, ...this.shown.values()]) { const [a, l] = s.held || s.to; for (const [k, to] of [["at", a], ["long", l]]) { const d = to - s[k]; if (d) { s[k] = Math.abs(d) < 0.01 ? to : s[k] + d * f; moving = true; } } }
    if (moving) this.layout();
  }
  layout() {
    const w = this.lane.clientWidth, hh = this.lane.clientHeight, p = this.piece, r = this.work.roll; if (!p || !w || !r.piece) return;
    const g = r.paper(this.canvas, w, hh), m = p.meter, v = r.view, put = (el, at, long) => { const a = r.x(at); el.style.transform = `translateX(${a}px)`; el.style.width = `${Math.max(6, long * v.ppb - 2)}px`; };
    g.fillStyle = "#f8f1e4"; for (let q = Math.max(0, Math.floor(v.left / m) * m); r.x(q) < w; q++) { const bar = q % m === 0; if ((!bar && v.ppb < 11) || (bar && v.ppb * m < 7)) continue; g.globalAlpha = bar ? 0.2 : 0.07; g.fillRect(Math.round(r.x(q)), 0, 1, hh); }
    if (r.x(0) > 0) { g.fillStyle = "#050914"; g.globalAlpha = 0.45; g.fillRect(0, 0, r.x(0), hh); }
    for (const s of this.shown.values()) put(s.el, s.at, s.long);
    const o = this.sel; o.el.hidden = !o.held && (!this.open || !!this.chosen); put(o.el, o.at, o.long); this.head.style.transform = `translateX(${r.x(r.at)}px)`;
  }
  // Where one that's dragged from the map would go: { at, length }, or null. On the spot it fills it, and elsewhere it's as long.
  aim(e) {
    const b = this.lane.getBoundingClientRect(), on = !!e && e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top - 14 && e.clientY <= b.bottom + 14; this.drop.hidden = !on; if (!on) return null;
    const q = this.work.roll.beat(e), o = !this.sel.el.hidden && this.spot && q >= this.spot.at && q < this.spot.at + this.spot.length ? this.spot : null, at = o ? o.at : Math.max(0, half(q)), length = o ? o.length : this.spot?.length || this.long || this.piece.meter, r = this.work.roll; this.drop.style.transform = `translateX(${r.x(at)}px)`; this.drop.style.width = `${length * r.view.ppb - 2}px`; return { at, length, kind: o ? "spot" : "drop" };
  }
  // A tap hears it, a second places it, and it can be dragged to the lane. A drag isn't also a tap.
  liftable(el, chord) {
    let x = 0, y = 0, on = false, ghost = null, dragged = false; const end = () => { on = false; ghost?.remove(); ghost = null; this.aim(null); };
    el.addEventListener("pointerdown", (e) => { if (e.button) return; x = e.clientX; y = e.clientY; on = true; dragged = false; el.setPointerCapture(e.pointerId); });
    el.addEventListener("pointermove", (e) => { if (!on || (!ghost && Math.hypot(e.clientX - x, e.clientY - y) < 6)) return; if (!ghost) { ghost = h("div", { className: "ghost" }, h("b", {}, chordName(chord, this.key))); document.body.append(ghost); dragged = true; } ghost.style.transform = `translate(${e.clientX + 8}px, ${e.clientY - 20}px)`; this.aim(e); });
    el.addEventListener("pointerup", (e) => { const at = ghost ? this.aim(e) : null; end(); if (at) this.place(chord, at); }); el.addEventListener("pointercancel", end);
    el.addEventListener("click", () => { if (dragged) { dragged = false; return; } this.hear(chord); }); el.addEventListener("dblclick", () => { if (!dragged) this.place(chord); });
  }
  // Chords, and the spot for the next one, are moved and stretched alike.
  pointing() {
    const L = this.lane, o = this.sel; let s = null, sweep = false, x = 0, from = 0, end = null, busy = false, twin = null; const at = (e) => this.work.roll.beat(e), was = () => (s === o ? this.spot : s.c);
    L.addEventListener("pointerdown", (e) => {
      if (e.button) return; const el = e.target.closest?.(".chord, .sel"), k = e.target.classList; s = el === o.el ? o : [...this.shown.values()].find((c) => c.el === el) || null; end = s && k.contains("end") ? (k.contains("to") ? "to" : "from") : null;
      sweep = !s; if (sweep) s = o; x = e.clientX; from = at(e); busy = false; if (!sweep) { if (s !== o && this.chosen !== s.id) this.choose(s.id); s.el.focus({ preventScroll: true, focusVisible: false }); } e.preventDefault(); L.setPointerCapture(e.pointerId);
    });
    L.addEventListener("mousedown", (e) => e.preventDefault());   // or the focus just given would go again
    L.addEventListener("pointermove", (e) => {
      if (!s || (!busy && Math.abs(e.clientX - x) < 5)) return; const q = at(e);
      if (sweep) { const a = Math.max(0, Math.floor(Math.min(from, q) * 2) / 2), b = Math.ceil(Math.max(from, q) * 2) / 2; if (b <= a) return; if (!busy) { o.at = a; o.long = b - a; } busy = true; o.held = [a, b - a]; return this.layout(); }
      const c = was(), to = c.at + c.length; busy = true; twin = s !== o && !end && e.altKey ? Math.max(0, half(c.at + q - from)) : null; this.drop.hidden = twin === null; if (twin !== null) { s.held = null; s.el.classList.remove("held"); this.drop.style.transform = `translateX(${this.work.roll.x(twin)}px)`; this.drop.style.width = `${c.length * this.work.roll.view.ppb - 2}px`; return this.layout(); }
      s.el.classList.add("held"); s.held = !end ? [Math.max(0, half(c.at + q - from)), c.length] : end === "to" ? [c.at, Math.max(SHORT, half(q) - c.at)] : ((a) => [a, to - a])(Math.max(0, Math.min(to - SHORT, half(q))));
    });
    const up = (ok) => (e) => {
      if (!s) return; const i = s, h1 = i.held, c = was(), to = twin; s = null; twin = null; this.drop.hidden = true; i.held = null; i.el.classList.remove("held"); if (!ok) return this.layout();
      if (i === o) {
        if (h1) { if (sweep || end) this.long = h1[1]; return this.aimAt({ at: h1[0], length: h1[1] }); }
        // A click: on what's open it goes there, and on a chord it's lying over, that's chosen.
        const q = at(e), under = q >= 0 && chordAt(this.piece, q), g = q >= 0 && !under && this.gap(q); if (sweep && g) this.aimAt(g); else if (under) this.choose(under.id); return;
      }
      if (to !== null) { if (to !== c.at) this.work.landed(twice(this.piece, { ...copyChord(this.piece, i.id), from: to - c.length }), `copying ${chordName(c, this.key)}`); return; }
      if (!h1 || (h1[0] === c.at && h1[1] === c.length)) return; const p = this.piece, name = chordName(c, this.key); if (end) sizeChord(p, i.id, end, end === "to" ? h1[0] + h1[1] : h1[0]); else moveChord(p, i.id, h1[0]); this.work.did(end ? `how long ${name} is` : `moving ${name}`);
    };
    L.addEventListener("pointerup", up(true)); L.addEventListener("pointercancel", up(false));
  }
}
