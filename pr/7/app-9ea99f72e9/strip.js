// The notes of an idea, with what was played before it dimmed: as notes, or as
// light where there's only a line's height. The two amber
// bars are where it starts and ends: drag them, and they land on notes.
// Anywhere else a click moves the playhead, and dragging across chooses an area.
import { h, time } from "./dom.js";
import { snapStart, snapEnd, onsets } from "./phrases.js";

const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0;

export function notesOf(events) {
  const out = [], down = new Map();
  for (const [t, b] of events) {
    if (isOn(b)) { const n = { t, e: t + 0.1, n: b[1], v: b[2] }; out.push(n); down.set(b[1], n); }
    else if ((b[0] & 0xe0) === 0x80 && down.has(b[1])) { down.get(b[1]).e = t; down.delete(b[1]); }
  }
  return out;
}
// One more line of notes under (or over) the strip. It has no handles. A click
// moves the playhead; dragging across chooses an area of that track.
export class Lane {
  constructor(strip, events, muted) {
    this.strip = strip; this.notes = notesOf(events);
    this.canvas = h("canvas"); this.sel = h("i", { className: "sel" }); this.el = h("div", { className: `lane${muted ? " muted" : ""}` }, this.canvas, this.sel);
    strip.selecting(this, () => false);
  }
}

export class Strip {
  // seek(t): the playhead was moved. trimmed(): an end was moved.
  // chosen(lane, from, to): an area was dragged over, on this strip or one of its lanes.
  constructor(idea, { seek, trimming, trimmed, chosen }) {
    Object.assign(this, { idea, seek, trimming, trimmed, chosen, at: idea.from });
    this.area = null;         // { key, from, to }, key being the lane's
    this.sel = h("i", { className: "sel" });
    this.canvas = h("canvas");
    const grip = (end, label) => h("button", { type: "button", className: `grip ${end}`, role: "slider", "aria-label": label, onkeydown: (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); this.step(end, d); } } });
    this.a = grip("from", "Start"); this.b = grip("to", "End");
    this.p = h("button", { type: "button", className: "head", role: "slider", "aria-label": "Playhead", onkeydown: (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); this.step("at", d); } } });
    this.el = h("div", { className: "strip" }, this.canvas, this.sel, this.p, this.a, this.b);
    this.notes = notesOf(idea.events);
    this.beats = [];          // when each beat fell, if that's known
    this.rounds = [];         // where a piece starts again
    this.lanes = [];          // other tracks' lines, over the same stretch of time
    this.frame();
    this.el.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      e.preventDefault();
      this.drag = e.target === this.a ? "from" : e.target === this.b ? "to" : null;
      if (!this.drag) return;
      this.el.setPointerCapture(e.pointerId);
      ({ from: this.a, to: this.b })[this.drag].focus({ preventScroll: true, focusVisible: false });
    });
    this.el.addEventListener("pointermove", (e) => { if (this.drag && this.drag !== "at") this.move(this.time(e)); });
    this.selecting(this, (e) => e.target === this.a || e.target === this.b);
    const up = () => { const d = this.drag; this.drag = null; if (d && d !== "at") { this.frame(); this.draw(); this.trimmed(); } };
    this.el.addEventListener("pointerup", up); this.el.addEventListener("pointercancel", up);
    new ResizeObserver(() => this.draw()).observe(this.el);
  }
  // On the playhead it's dragged along. Elsewhere a click puts it there, and dragging chooses whole beats, or bars.
  selecting(lane, not) {
    let from = null, x = 0, how = null; const el = lane.el;
    el.addEventListener("pointerdown", (e) => { if (e.button || not(e)) return; e.preventDefault(); el.setPointerCapture(e.pointerId); x = e.clientX; from = this.time(e, el); how = Math.abs(x - el.getBoundingClientRect().left - this.x(this.at)) < 8 ? "head" : "click"; if (lane === this) this.p.focus({ preventScroll: true, focusVisible: false }); });
    el.addEventListener("pointermove", (e) => {
      if (from === null) return;
      if (how === "click" && Math.abs(e.clientX - x) > 5) how = this.chosen && this.beats.length ? "area" : "head";
      if (how === "head") { this.drag = "at"; this.go(this.time(e, el)); }
      if (how === "area") { const t = this.time(e, el), [a, b] = this.around(Math.min(from, t), Math.max(from, t)); this.area = { key: lane.key, from: a, to: b }; this.place(); }
    });
    el.addEventListener("pointerup", (e) => { if (from !== null && how === "click") this.go(this.time(e, el)); if (how === "area") this.chosen(lane.key, this.area.from, this.area.to); });
    el.addEventListener("lostpointercapture", () => { from = how = null; if (this.drag === "at") this.drag = null; });
  }
  // The beats around a stretch of time, or the bars or rounds where beats are too close to aim at.
  around(a, b) {
    const i = this.idea, bar = i.meter || 4, wide = (l) => l.length > 1 && this.x(l[1]) - this.x(l[0]) >= 9, bars = this.beats.filter((_, k) => k % bar === 0), l = [i.from, ...(wide(this.beats) ? this.beats : wide(bars) || !this.rounds.length ? bars : this.rounds), i.to].filter((t) => t >= i.from - 1e-6 && t <= i.to + 1e-6).sort((p, q) => p - q);
    const lo = l.filter((t) => t <= a + 1e-6).at(-1) ?? i.from;
    return [lo, l.find((t) => t >= b - 1e-6 && t > lo + 1e-3) ?? i.to];
  }
  // What's in view: all of the idea, some of what came before, and all that came after.
  frame() { const i = this.idea; this.lo = Math.max(0, i.from - Math.max(12, Math.min(75, (i.to - i.from) * 0.8))); }
  get span() { return Math.max(0.5, this.idea.length - this.lo); }
  time(e, el = this.el) { const b = el.getBoundingClientRect(); return Math.max(this.lo, Math.min(this.idea.length, this.lo + ((e.clientX - b.left - 14) / (b.width - 28)) * this.span)); }
  x(t) { return 14 + ((t - this.lo) / this.span) * (this.el.clientWidth - 28); }
  go(t) { this.at = t; this.seek(t); this.place(); }
  move(t) {
    const i = this.idea;
    if (this.drag === "at") { this.at = t; this.seek(t); }
    else { i[this.drag] = this.drag === "from" ? snapStart(i, t) : snapEnd(i, t); if (this.drag === "from") this.at = i.from; this.trimming(); }
    this.draw();
  }
  step(what, d) {
    const i = this.idea, all = what === "to" ? [...i.events.filter(([, b]) => (b[0] & 0xe0) === 0x80 && !isOn(b)).map(([t]) => t), i.length] : onsets(i), at = what === "at" ? this.at : i[what];
    const next = d < 0 ? all.filter((t) => t < at - 0.02).at(-1) : all.find((t) => t > at + 0.02);
    if (next === undefined || (what === "from" && next > i.to - 0.05) || (what === "to" && next < i.from + 0.05)) return;
    if (what === "at") { this.at = next; if (next < this.lo) this.lo = next; this.seek(next); }
    else { i[what] = next; if (what === "from") this.at = next; this.lo = Math.min(this.lo, i.from); this.trimming(); clearTimeout(this.t); this.t = setTimeout(() => this.trimmed(), 500); }
    this.draw();
  }
  head(t) { if (this.drag !== "at") { this.at = t; this.place(); } }
  // The handles and the playhead. The notes stay as they're drawn.
  place() {
    const i = this.idea;
    for (const l of [this, ...this.lanes]) { if (l !== this) l.el.style.setProperty("--at", `${this.x(this.at)}px`); const s = this.area?.key === l.key && this.area; l.sel.hidden = !s; if (s) { l.sel.style.left = `${this.x(s.from)}px`; l.sel.style.width = `${this.x(s.to) - this.x(s.from)}px`; } }
    for (const [el, t] of [[this.a, i.from], [this.b, i.to], [this.p, this.at]]) { el.style.left = `${this.x(t)}px`; el.setAttribute("aria-valuenow", t.toFixed(2)); el.setAttribute("aria-valuemin", "0"); el.setAttribute("aria-valuemax", i.length.toFixed(2)); el.setAttribute("aria-valuetext", time(t)); }
  }
  redraw() { this.frame(); this.draw(); }
  draw() { this.paint(this.el, this.canvas, this.notes); for (const l of this.lanes) this.paint(l.el, l.canvas, l.notes); this.place(); }
  paint(el, c, notes) {
    const w = el.clientWidth, hh = el.clientHeight, d = Math.min(2, devicePixelRatio || 1);
    if (!w || !hh) return;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(hh * d)) { c.width = Math.round(w * d); c.height = Math.round(hh * d); }
    const g = c.getContext("2d");
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, hh);
    if (hh < 40) this.light(g, w, hh, notes); else this.score(g, w, hh, notes);
  }
  // Too low for notes: light, the brighter the more is sounding. Silence stays clear.
  light(g, w, hh, notes) {
    const i = this.idea, n = Math.max(8, Math.round(w / 2)), v = new Float32Array(n), at = (t) => (this.x(t) / w) * n;
    for (const e of notes) { const a = Math.max(0, at(e.t)), b = Math.min(n, Math.max(at(e.t) + 1, at(e.e))); for (let k = Math.floor(a); k < b; k++) v[k] += (Math.min(k + 1, b) - Math.max(k, a)) * (0.35 + e.v / 180); }
    for (let k = 0; k < n; k++) {
      const x = ((v[k - 2] || 0) + 2 * (v[k - 1] || 0) + 3 * v[k] + 2 * (v[k + 1] || 0) + (v[k + 2] || 0)) / 9;
      if (x < 0.01) continue;
      const t = this.lo + (((k + 0.5) / n) * w - 14) / (w - 28) * this.span, inside = t >= i.from - 0.02 && t <= i.to + 0.02;
      g.fillStyle = `rgba(248,241,228,${((1 - Math.exp(-x * 0.5)) * (inside ? 0.86 : 0.22)).toFixed(3)})`; g.fillRect((k * w) / n, 0, w / n + 0.6, hh);
    }
  }
  score(g, w, hh, notes) {
    const i = this.idea;
    g.fillStyle = "#ffb45418"; g.fillRect(this.x(i.from), 0, this.x(i.to) - this.x(i.from), hh);
    // Beats, thinned out where they'd run together, and the first of each bar a little clearer.
    const room = this.beats.length > 1 ? (this.x(this.beats.at(-1)) - this.x(this.beats[0])) / (this.beats.length - 1) : 0, bar = i.meter || 4, every = room >= 5 ? 1 : room * bar >= 5 ? bar : 0;
    g.fillStyle = "#f8f1e4";
    if (every) for (let k = 0; k < this.beats.length; k += every) if (this.beats[k] >= i.from - 0.05 && this.beats[k] <= i.to + 0.05) { g.globalAlpha = every === 1 && k % bar === 0 ? 0.34 : 0.17; g.fillRect(this.x(this.beats[k]) - 0.5, 0, 1, hh); }
    g.globalAlpha = 0.4;
    if (this.rounds.length > 1 && this.x(this.rounds[1]) - this.x(this.rounds[0]) >= 7) for (const t of this.rounds.slice(1)) g.fillRect(this.x(t) - 0.5, 0, 1, hh);
    g.globalAlpha = 1;
    let lo = 55, hi = 67;
    for (const n of notes) { lo = Math.min(lo, n.n); hi = Math.max(hi, n.n); }
    for (const n of notes) {
      if (n.e < this.lo) continue;
      const inside = n.t >= i.from - 0.001 && n.t < i.to;
      g.fillStyle = inside ? "#ffd89a" : "#f8f1e4"; g.globalAlpha = inside ? 0.5 + n.v / 254 : 0.26;
      const x = Math.max(0, this.x(n.t));
      g.beginPath(); g.roundRect(x, hh - 9 - ((n.n - lo) / (hi - lo)) * (hh - 18) - 1.5, Math.max(3, this.x(n.e) - x), 3, 1.5); g.fill();
    }
    g.globalAlpha = 1;
  }
}
