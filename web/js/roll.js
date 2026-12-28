// The timeline: every part's notes in one roll, told apart by colour, with an
// outline round each idea to choose it and drag it by. It scrolls both ways,
// and bars are the same width whatever the conductor does with the tempo.
import { h } from "./dom.js";
import { barName, conducts, heard, notesIn } from "./timeline.js";

// They differ in lightness as well as hue. More than four only come from older pieces.
export const COLORS = ["#ffc069", "#6f9df0", "#c9f0d8", "#d9708f", "#b9a3f5", "#9aa7b8"];
export const colorOf = (piece, part) => COLORS[Math.max(0, piece.parts.findIndex((p) => p.id === part)) % COLORS.length];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const TOP = 26, LEFT = 10;

export class Roll {
  // seek(beat), choose(id or null), moved(id, beat), stretch(from, to): bars dragged over, or null
  constructor({ seek, choose, moved, stretch }) {
    Object.assign(this, { seek, choose, moved, stretch, piece: null, shown: new Map(), chosen: null, at: 0, dirty: true, slim: false });
    this.view = { left: -4, ppb: 28, lo: 48, hi: 84 }; this.to = { ...this.view };
    this.canvas = h("canvas"); this.blocks = h("div", { className: "ideas" });
    this.head = h("i", { className: "at" }); this.drop = h("i", { className: "drop", hidden: true });
    this.el = h("div", { className: "roll", role: "group", "aria-label": "Timeline" }, this.canvas, this.blocks, this.drop, this.head);
    new ResizeObserver(() => { this.dirty = true; if (this.fresh && this.el.clientWidth) this.fit(true); this.draw(); }).observe(this.el);
    this.el.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) return this.zoom(Math.exp(-e.deltaY / 300), this.beat(e));
      this.to.left += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / this.to.ppb; this.view.left = this.to.left; this.dirty = true;
    }, { passive: false });
    this.pointing();
  }
  // Another piece, or the same one changed.
  show(piece, { fresh = false } = {}) {
    if (this.piece !== piece || fresh) { this.shown.clear(); this.blocks.replaceChildren(); this.chosen = null; this.fresh = fresh = true; }
    this.piece = piece; const gone = new Set(this.shown.keys());
    for (const i of piece.placed) {
      const notes = notesIn(i, piece), v = heard(i), s = this.shown.get(i.id) || this.block(i); gone.delete(i.id);
      Object.assign(s, { item: i, notes, to: i.at, color: colorOf(piece, i.part), q: Math.min(0, ...notes.map((n) => n.q)), e: Math.max(0.5, ...notes.map((n) => n.e)), lo: Math.min(...notes.map((n) => n.n)), hi: Math.max(...notes.map((n) => n.n)), part: piece.parts.find((p) => p.id === i.part) });
      if (notes.length) s.q = Math.min(...notes.map((n) => n.q));
      const lead = conducts(piece, i), many = i.versions.length > 1 ? `, ${i.versions.indexOf(v) + 1} of ${i.versions.length}` : "";
      s.label.textContent = `${v.name}${many}${lead ? " · conducts" : ""}`; s.el.setAttribute("aria-label", `${v.name}${many}, ${s.part?.name || "part"}${lead ? ", conducts" : ""}`); s.el.style.setProperty("--part", s.color);
    }
    for (const id of gone) { this.shown.get(id).el.remove(); this.shown.delete(id); if (this.chosen === id) this.chosen = null; }
    const all = [...this.shown.values()].filter((s) => s.notes.length); let lo = Math.min(...all.map((s) => s.lo)), hi = Math.max(...all.map((s) => s.hi)); if (!all.length) { lo = 52; hi = 76; }
    const more = Math.max(0, 24 - (hi - lo)) / 2; this.to.lo = lo - more - 1; this.to.hi = hi + more + 1;
    if (fresh) { this.fit(true); if (this.el.clientWidth) this.fresh = !all.length; }
    this.mark(); this.dirty = true;
  }
  block(item) {
    const label = h("span"), el = h("button", { type: "button", className: "idea" }, label), s = { el, label, at: item.at };
    el.addEventListener("focus", () => { if (el.matches(":focus-visible")) this.pick(item.id); });
    this.blocks.append(el); this.shown.set(item.id, s); s.id = item.id; return s;
  }
  pick(id) { if (this.chosen === id) return; this.chosen = id; this.mark(); this.choose(id); }
  mark() { for (const [id, s] of this.shown) s.el.setAttribute("aria-pressed", String(id === this.chosen)); this.dirty = true; }

  // ---- where things are ----------------------------------------------------------
  x(q) { return LEFT + (q - this.view.left) * this.view.ppb; }
  beat(e) { const b = this.el.getBoundingClientRect(); return this.view.left + (e.clientX - b.left - LEFT) / this.view.ppb; }
  get wide() { return Math.max(50, this.el.clientWidth - 2 * LEFT); }
  y(n) { const hh = this.el.clientHeight - TOP - 8; return TOP + 4 + ((this.view.hi - n + 0.5) / (this.view.hi - this.view.lo + 1)) * hh; }
  get row() { return (this.el.clientHeight - TOP - 8) / (this.view.hi - this.view.lo + 1); }
  zoom(by, q = this.view.left + this.wide / this.view.ppb / 2) { const p = Math.max(1.5, Math.min(120, this.to.ppb * by)), x = (q - this.to.left) * this.to.ppb; this.to.ppb = p; this.to.left = q - x / p; this.dirty = true; }
  // All of it, with a bar's room on either side.
  fit(now = false) {
    const m = this.piece?.meter || 4, all = [...this.shown.values()], a = Math.min(0, ...all.map((s) => s.to + s.q)), b = Math.max(m * 4, ...all.map((s) => s.to + s.e)), from = Math.floor(a / m - 1) * m, to = Math.ceil(b / m + 1) * m;
    this.to.ppb = Math.max(1.5, Math.min(60, this.wide / (to - from))); this.to.left = from; if (now) Object.assign(this.view, this.to); this.dirty = true;
  }
  // Keeps the playhead in sight while it moves.
  follow(q) { const l = this.to.left, w = this.wide / this.to.ppb; if (!this.busy && (q > l + w * 0.92 || q < l)) { this.to.left = q - w * 0.12; this.dirty = true; } }
  setHead(q) { this.at = q; this.head.style.transform = `translateX(${this.x(q)}px)`; }
  // Where something dragged in would go, or null.
  aim(e) { const b = this.el.getBoundingClientRect(), on = !!e && e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom, q = on ? Math.round(this.beat(e)) : null; this.drop.hidden = !on; if (on) this.drop.style.transform = `translateX(${this.x(q)}px)`; this.hold = on ? { e, fn: () => this.aim(e) } : null; return q; }

  pointing() {
    let what = null, x = 0, from = 0, s = null, was = 0;
    this.el.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      const id = [...this.shown.values()].find((o) => o.el === e.target.closest?.(".idea"))?.id; x = e.clientX; from = this.beat(e); was = this.view.left; s = id ? this.shown.get(id) : null;
      what = s ? "idea" : e.clientY - this.el.getBoundingClientRect().top < TOP ? "ruler" : "back";
      if (s) { this.pick(id); s.el.focus({ preventScroll: true, focusVisible: false }); } e.preventDefault(); this.el.setPointerCapture(e.pointerId);
    });
    this.el.addEventListener("pointermove", (e) => {
      if (!what || (!this.busy && Math.abs(e.clientX - x) < 5)) return;
      this.busy = true;
      if (what === "idea") { const to = () => { if (s) s.to = s.item.at + Math.round(this.beat(e) - from); this.dirty = true; }; to(); this.hold = { e, fn: to }; }
      if (what === "back") { this.view.left = this.to.left = was - (e.clientX - x) / this.view.ppb; this.dirty = true; }
      if (what === "ruler") { this.sweep = this.bars(from, this.beat(e)); this.dirty = true; }
    });
    const up = (ok) => (e) => {
      if (!what) return;
      if (ok && !this.busy) { if (what !== "idea") { if (what === "back") this.pick(null); this.seek(what === "ruler" ? Math.round(this.beat(e)) : this.beat(e)); } }
      else if (ok && what === "idea" && s.to !== s.item.at) this.moved(s.item.id, s.to); else if (ok && what === "ruler") this.stretch(...this.sweep); else if (s) s.to = s.item.at;
      what = null; this.sweep = this.hold = null; this.busy = false; this.dirty = true;
    };
    this.el.addEventListener("pointerup", up(true)); this.el.addEventListener("pointercancel", up(false));
  }
  bars(a, b) { const m = this.piece.meter; if (b < a) [a, b] = [b, a]; const l = Math.floor(a / m) * m; return [l, Math.max(l + m, Math.ceil(b / m) * m)]; }

  // ---- drawing -------------------------------------------------------------------
  // Everything eases to where it's going. dt: seconds.
  frame(dt) {
    if (!this.piece || !this.el.clientWidth) return;
    const f = still() ? 1 : 1 - Math.exp(-dt * 14), go = (o, k, to, near) => { const d = to - o[k]; if (!d) return false; o[k] = Math.abs(d) < near ? to : o[k] + d * f; return true; };
    // Held near an edge, there's more that way.
    if (this.hold) { const b = this.el.getBoundingClientRect(), x = this.hold.e.clientX, way = x < b.left + 36 ? -1 : x > b.right - 36 ? 1 : 0; if (way) { this.to.left += (way * dt * 260) / this.view.ppb; this.view.left = this.to.left; this.dirty = true; this.hold.fn(); } }
    let moving = this.dirty; const v = this.view, t = this.to;
    for (const k of ["left", "ppb", "lo", "hi"]) moving = go(v, k, t[k], 0.004) || moving;
    for (const s of this.shown.values()) moving = go(s, "at", s.to, 0.01) || moving;
    if (moving) { this.dirty = false; this.draw(); this.setHead(this.at); }
  }
  draw() {
    const c = this.canvas, w = this.el.clientWidth, hh = this.el.clientHeight, d = Math.min(2, devicePixelRatio || 1), p = this.piece; if (!w || !hh || !p) return;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(hh * d)) { c.width = Math.round(w * d); c.height = Math.round(hh * d); }
    const g = c.getContext("2d"), v = this.view, m = p.meter; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, hh);
    if (!this.slim) {
      const r = this.sweep ? { from: this.sweep[0], to: this.sweep[1], on: true } : p.region; if (r) { g.fillStyle = "#ffb454"; const a = this.x(r.from), b = this.x(r.to); g.globalAlpha = r.on ? 0.09 : 0.03; g.fillRect(a, 0, b - a, hh); g.globalAlpha = r.on ? 0.95 : 0.35; g.fillRect(a, 0, b - a, 3); }
      // Bars, and beats where there's room. Numbers thin out so they never run together.
      const each = v.ppb * m, by = [1, 2, 4, 8, 16, 32, 64].find((n) => each * n >= 34) || 128; g.fillStyle = "#f8f1e4"; g.font = "12px Palatino, Georgia, serif"; g.textBaseline = "middle";
      for (let q = Math.floor(v.left / m) * m; this.x(q) < w; q++) { const bar = q % m === 0, x = Math.round(this.x(q)); if (!bar && v.ppb < 11) continue; if (bar && each < 7 && (q / m) % by) continue; g.globalAlpha = bar ? (q === 0 ? 0.5 : 0.24) : 0.08; g.fillRect(x, TOP - (bar ? 6 : 0), 1, hh); if (bar && (q / m) % by === 0) { g.globalAlpha = 0.72; g.fillText(barName(q / m), x + 4, 13); } }
      g.globalAlpha = 0.16; g.fillRect(0, TOP, w, 1);
    }
    const tall = this.slim ? 2 : Math.max(2.5, Math.min(9, this.row * 0.78)), solo = p.parts.some((x) => x.solo);
    for (const s of this.shown.values()) {
      const off = s.part?.muted || (solo && !s.part?.solo); g.fillStyle = s.color;
      for (const n of s.notes) { const x = this.x(s.at + n.q), e = this.x(s.at + n.e); if (e < 0 || x > w) continue; g.globalAlpha = (off ? 0.22 : 0.6 + n.v / 320) * (this.slim && off ? 0 : 1); g.beginPath(); g.roundRect(x, this.y(n.n) - tall / 2, Math.max(2.5, e - x - 0.5), tall, tall / 2); g.fill(); }
      const a = this.x(s.at + s.q), b = this.x(s.at + s.e), top = this.y(s.hi) - tall / 2 - 5, low = this.y(s.lo) + tall / 2 + 5; Object.assign(s.el.style, { transform: `translate(${a - 4}px, ${top}px)`, width: `${Math.max(18, b - a + 8)}px`, height: `${low - top}px` }); s.el.classList.toggle("near", top < TOP + 18);
    }
    g.globalAlpha = 1;
  }
}
// An idea's notes, small.
export function sketch(notes, color, w = 84, hh = 26) {
  const d = Math.min(2, devicePixelRatio || 1), c = h("canvas", { width: w * d, height: hh * d, "aria-hidden": "true" }); c.style.width = `${w}px`; c.style.height = `${hh}px`;
  if (!notes.length) return c;
  const g = c.getContext("2d"), a = Math.min(...notes.map((n) => n.q)), b = Math.max(...notes.map((n) => n.e)), lo = Math.min(...notes.map((n) => n.n)), hi = Math.max(...notes.map((n) => n.n)); g.scale(d, d); g.fillStyle = color;
  for (const n of notes) { const x = 2 + ((n.q - a) / (b - a)) * (w - 4); g.fillRect(x, 3 + ((hi - n.n) / Math.max(1, hi - lo)) * (hh - 8), Math.max(1.5, ((n.e - n.q) / (b - a)) * (w - 4) - 0.5), 2); }
  return c;
}
