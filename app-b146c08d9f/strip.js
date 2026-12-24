// The notes of an idea, with what was played before it dimmed. The two amber
// bars are where it starts and ends: drag them, and they land on notes.
// Anywhere else moves the playhead.
import { h, time } from "./dom.js";
import { snapStart, snapEnd, onsets } from "./phrases.js";

const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0;

export class Strip {
  // seek(t): the playhead was moved. trimmed(): an end was moved.
  constructor(idea, { seek, trimming, trimmed }) {
    Object.assign(this, { idea, seek, trimming, trimmed, at: idea.from });
    this.canvas = h("canvas");
    const grip = (end, label) => h("button", { type: "button", className: `grip ${end}`, role: "slider", "aria-label": label, onkeydown: (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); this.step(end, d); } } });
    this.a = grip("from", "Start"); this.b = grip("to", "End");
    this.p = h("button", { type: "button", className: "head", role: "slider", "aria-label": "Playhead", onkeydown: (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); this.step("at", d); } } });
    this.el = h("div", { className: "strip" }, this.canvas, this.p, this.a, this.b);
    this.notes = [];
    this.beats = [];          // when each beat fell, if that's known
    const down = [];
    for (const [t, b] of idea.events) {
      if (isOn(b)) { const n = { t, e: t + 0.1, n: b[1], v: b[2] }; this.notes.push(n); down.push(n); }
      else if ((b[0] & 0xe0) === 0x80) { const i = down.findIndex((n) => n.n === b[1]); if (i >= 0) down.splice(i, 1)[0].e = t; }
    }
    this.frame();
    this.el.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      e.preventDefault();
      this.drag = e.target === this.a ? "from" : e.target === this.b ? "to" : "at";
      this.el.setPointerCapture(e.pointerId);
      ({ from: this.a, to: this.b, at: this.p })[this.drag].focus({ preventScroll: true, focusVisible: false });
      if (this.drag === "at") this.move(this.time(e));
    });
    this.el.addEventListener("pointermove", (e) => { if (this.drag) this.move(this.time(e)); });
    const up = () => { const d = this.drag; this.drag = null; if (d && d !== "at") { this.frame(); this.draw(); this.trimmed(); } };
    this.el.addEventListener("pointerup", up); this.el.addEventListener("pointercancel", up);
    new ResizeObserver(() => this.draw()).observe(this.el);
  }
  // What's in view: all of the idea, some of what came before, and all that came after.
  frame() { const i = this.idea; this.lo = Math.max(0, i.from - Math.max(12, Math.min(75, (i.to - i.from) * 0.8))); }
  get span() { return Math.max(0.5, this.idea.length - this.lo); }
  time(e) { const b = this.el.getBoundingClientRect(); return Math.max(this.lo, Math.min(this.idea.length, this.lo + ((e.clientX - b.left - 14) / (b.width - 28)) * this.span)); }
  x(t) { return 14 + ((t - this.lo) / this.span) * (this.el.clientWidth - 28); }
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
  head(t) { if (this.drag !== "at") { this.at = t; this.draw(); } }
  draw() {
    const w = this.el.clientWidth, hh = this.el.clientHeight, d = Math.min(2, devicePixelRatio || 1), c = this.canvas, i = this.idea;
    if (!w) return;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(hh * d)) { c.width = Math.round(w * d); c.height = Math.round(hh * d); }
    const g = c.getContext("2d");
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, hh);
    g.fillStyle = "#ffb45424"; g.fillRect(this.x(i.from), 0, this.x(i.to) - this.x(i.from), hh);
    // Beats, thinned out where they'd run together.
    const room = this.beats.length > 1 ? (this.x(this.beats.at(-1)) - this.x(this.beats[0])) / (this.beats.length - 1) : 0, every = room >= 5 ? 1 : room * 4 >= 5 ? 4 : 0;
    g.fillStyle = "#f8f1e4"; g.globalAlpha = 0.2;
    if (every) for (let k = 0; k < this.beats.length; k += every) if (this.beats[k] >= i.from - 0.05 && this.beats[k] <= i.to + 0.05) g.fillRect(this.x(this.beats[k]) - 0.5, 0, 1, hh);
    g.globalAlpha = 1;
    let lo = 55, hi = 67;
    for (const n of this.notes) { lo = Math.min(lo, n.n); hi = Math.max(hi, n.n); }
    for (const n of this.notes) {
      if (n.e < this.lo) continue;
      const inside = n.t >= i.from - 0.001 && n.t < i.to;
      g.fillStyle = inside ? "#ffd89a" : "#f8f1e4"; g.globalAlpha = inside ? 0.5 + n.v / 254 : 0.26;
      const x = Math.max(0, this.x(n.t));
      g.beginPath(); g.roundRect(x, hh - 9 - ((n.n - lo) / (hi - lo)) * (hh - 18) - 1.5, Math.max(3, this.x(n.e) - x), 3, 1.5); g.fill();
    }
    g.globalAlpha = 1;
    for (const [el, t] of [[this.a, i.from], [this.b, i.to], [this.p, this.at]]) { el.style.left = `${this.x(t)}px`; el.setAttribute("aria-valuenow", t.toFixed(2)); el.setAttribute("aria-valuemin", "0"); el.setAttribute("aria-valuemax", i.length.toFixed(2)); el.setAttribute("aria-valuetext", time(t)); }
  }
}
