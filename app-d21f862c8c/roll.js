// The tracks: a piano roll for each, one above another on one timeline, with an
// outline round each idea to choose it and drag it by, along its track or to
// another. The bar numbers are above them. Heights are the same for all.
import { h } from "./dom.js";
import { audible, barName, colorNumber, conducts, heard, labelOf, nameOf, notesIn, onTrack } from "./timeline.js";
import { holds } from "./chords.js";
import { noteName } from "./phrases.js";

// They differ in lightness as well as hue. More than four only come from older pieces.
const COLORS = ["#ffc069", "#6f9df0", "#c9f0d8", "#d9708f", "#b9a3f5", "#9aa7b8"];
export const colorOf = (piece, part) => COLORS[colorNumber(piece, part) % COLORS.length];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const LEFT = 10, HEAD = 15, LEAST = 14, INK = "#f8f1e4", LIT = "#a99af0";   // HEAD: for an idea's name, LEAST: rows there's room for, however few are used
const GAP = 4, RULER = 22, SMALL = 26, BARE = 52;   // SMALL: what a lane needs before there's room for more. BARE: how tall a track with nothing on it is: its controls

export class Roll {
  // seek(beat), choose(id or null), track(id): an empty bit of one was clicked, moved(id, beat, track), copied(the same): with Alt,
  // trimmed(id, "from" or "to", beat), stretch(from, to): bars dragged over,
  // sized(heights): the tracks are this tall now
  constructor({ seek, choose, track, moved, copied, trimmed, stretch, sized }) {
    Object.assign(this, { seek, choose, track, moved, copied, trimmed, stretch, sized, talls: [], piece: null, shown: new Map(), chosen: null, at: 0, dirty: true, live: null, tall: 72 });
    this.view = { left: -2, ppb: 28 }; this.to = { ...this.view }; this.ranges = new Map();
    this.canvas = h("canvas"); this.blocks = h("div", { className: "ideas" }); this.head = h("i", { className: "at" }); this.drop = h("i", { className: "drop", hidden: true });
    this.numbers = h("canvas"); this.mark2 = h("i", { className: "at" }); this.ruler = h("div", { className: "ruler", title: "Click to play from there, or drag across to loop a stretch" }, this.numbers, this.mark2);
    this.el = h("div", { className: "roll", role: "group", "aria-label": "Tracks" }, this.canvas, this.blocks, this.drop, this.head);
    new ResizeObserver(() => { if (this.fresh && this.el.clientWidth) this.fit(true); this.draw(); }).observe(this.el);
    for (const el of [this.el, this.ruler]) el.addEventListener("wheel", (e) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); return this.zoom(Math.exp(-e.deltaY / 300), this.beat(e)); }
      // Up and down is for the tracks, if they don't all fit; sideways with Shift, or a sideways wheel.
      const desk = this.el.parentElement; if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX) && desk.scrollHeight > desk.clientHeight + 2) return;
      e.preventDefault(); this.to.left += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / this.to.ppb; this.view.left = this.to.left; this.dirty = true;
    }, { passive: false });
    this.pointing();
  }
  // Another piece, or the same one changed.
  show(piece, { fresh = false } = {}) {
    if (this.piece !== piece || fresh) { this.shown.clear(); this.blocks.replaceChildren(); this.chosen = null; this.fresh = fresh = true; }
    this.piece = piece; const gone = new Set(this.shown.keys());
    for (const i of piece.placed) {
      const notes = notesIn(i, piece), v = heard(i), was = this.shown.get(i.id), s = was || this.block(i), lane = Math.max(0, piece.parts.findIndex((p) => p.id === i.part)), part = piece.parts[lane]; gone.delete(i.id);
      Object.assign(s, { item: i, notes, to: i.at, lane, part, color: colorOf(piece, i.part), q: notes.length ? Math.min(...notes.map((n) => n.q)) : 0, e: Math.max(0.5, ...notes.map((n) => n.e)) }); if (!was) s.y = lane;
      const lead = !piece.steady && conducts(piece, i), many = i.versions.length > 1 ? `, ${i.versions.indexOf(v) + 1} of ${i.versions.length}` : "";
      s.label.textContent = `${labelOf(v).replace(`${v.sound?.name} `, "")}${many}`; s.el.setAttribute("aria-label", `${labelOf(v)}${many}, on ${nameOf(piece, part)}${lead ? ", conducting" : ""}`); s.el.style.setProperty("--part", s.color);
    }
    for (const id of gone) { this.shown.get(id).el.remove(); this.shown.delete(id); if (this.chosen === id) this.chosen = null; }
    // Each track shows the notes that are on it, and a few to spare.
    const all = [...this.shown.values()];
    this.used = piece.parts.map((p) => {
      const n = all.filter((s) => s.part === p).flatMap((s) => s.notes.map((x) => x.n)); if (!n.length) return new Set();
      const l = [...n, ...all.filter((s) => s.part === p).flatMap((s) => s.notes.map((x) => x.was ?? x.n))], lo = Math.min(...l), hi = Math.max(...l), more = Math.max(0, LEAST - (hi - lo + 1)) / 2; this.ranges.set(p.id, [lo - more, hi + more]); return new Set(n);
    });
    for (const s of all) { const r = this.ranges.get(s.part.id); s.goal = r || [54, 68]; if (s.lo === undefined) [s.lo, s.hi] = s.goal; }
    if (fresh || this.talls.length !== piece.parts.length) this.talls = this.goals; this.lay();
    // From its first idea on, how it's seen is the person's to change, not the window's.
    if (fresh) { this.fit(true); if (this.el.clientWidth) this.fresh = !all.length; } else if (all.length) this.fresh = false;
    this.mark();
  }
  block(item) {
    const label = h("span"), el = h("button", { type: "button", className: "idea" }, label, h("i", { className: "end from", title: "Drag to change where it starts" }), h("i", { className: "end to", title: "Drag to change where it ends" })), s = { id: item.id, el, label, at: item.at };
    el.addEventListener("focus", () => { if (el.matches(":focus-visible")) this.pick(item.id); });
    this.blocks.append(el); this.shown.set(item.id, s); return s;
  }
  pick(id) { if (this.chosen === id) return; this.chosen = id; this.mark(); this.choose(id); }
  mark() { for (const [id, s] of this.shown) s.el.setAttribute("aria-pressed", String(id === this.chosen)); this.dirty = true; }
  // A few words on an idea, for a moment.
  tell(id, text) { this.tip?.el.remove(); const el = h("em", { className: "told", role: "status" }, text), tip = (this.tip = { id, el }); this.el.append(el); this.dirty = true; setTimeout(() => { el.remove(); if (this.tip === tip) this.tip = null; }, 5000); }
  size(tall) { this.tall = tall; if (this.piece) { this.talls = this.goals; this.lay(); } }
  // One with nothing on it is only a line, until something is.
  get goals() { return this.piece.parts.map((p) => (onTrack(this.piece, p.id).length || p.id === this.live?.part ? this.tall : BARE)); }
  lay() { this.el.style.height = `${this.height}px`; this.sized?.(this.talls); this.dirty = true; }
  // Everything moved along by some beats: so does what's in view, and nothing seems to move but the numbers.
  shift(by) { this.view.left += by; this.to.left += by; for (const s of this.shown.values()) { s.at += by; s.to += by; } this.dirty = true; }

  // ---- where things are ----------------------------------------------------------
  get height() { return this.talls.reduce((a, t) => a + t + GAP, -GAP); }
  x(q) { return LEFT + (q - this.view.left) * this.view.ppb; }
  beat(e) { const b = this.el.getBoundingClientRect(); return this.view.left + (e.clientX - b.left - LEFT) / this.view.ppb; }
  lane(e) { const b = this.el.getBoundingClientRect(); return this.under(e.clientY - b.top); }
  under(y) { let k = 0; while (k < this.talls.length - 1 && y >= this.top(k + 1)) k++; return k; }
  // lane: part of the way between two, while an idea moves from one to the other.
  top(lane) { const k = Math.floor(lane); let y = (lane - k) * ((this.talls[k] ?? 0) + GAP); for (let i = 0; i < k; i++) y += this.talls[i] + GAP; return y; }
  high(lane) { const k = Math.floor(lane), a = this.talls[k] ?? SMALL; return a + (lane - k) * ((this.talls[k + 1] ?? a) - a); }
  get wide() { return Math.max(50, this.el.clientWidth - 2 * LEFT); }
  // Within a track: how tall a row is, and where a note's middle is.
  over(tall) { return Math.max(2, Math.min(HEAD, (tall - SMALL) * 0.6)); }
  room(tall) { return Math.max(6, tall - this.over(tall) - 7); }
  row(lo, hi, tall) { return Math.min(14, this.room(tall) / (hi - lo + 1)); }
  y(n, lo, hi, tall) { const r = this.row(lo, hi, tall), room = this.room(tall); return this.over(tall) + 2 + (room - r * (hi - lo + 1)) / 2 + (hi - n + 0.5) * r; }
  zoom(by, q = this.view.left + this.wide / this.view.ppb / 2) { const p = Math.max(1.5, Math.min(120, this.to.ppb * by)), x = (q - this.to.left) * this.to.ppb; this.to.ppb = p; this.to.left = q - x / p; this.dirty = true; }
  // All of it, with a little room before bar 1 to put something there.
  fit(now = false) {
    const m = this.piece?.meter || 4, b = Math.max(m * 6, ...(this.piece?.chords || []).map((c) => c.at + c.length), ...[...this.shown.values()].map((s) => s.to + s.e)), from = -m / 2, to = Math.ceil(b / m + 0.6) * m;
    this.to.ppb = Math.max(1.5, Math.min(60, this.wide / (to - from))); this.to.left = from; if (now) Object.assign(this.view, this.to); this.dirty = true;
  }
  // Zooms out, if it takes that for a stretch to be in sight to its end. What's at the left stays there, unless it begins before that.
  reach(from, to) {
    const m = this.piece.meter / 2, left = from < this.to.left ? from - m : this.to.left, need = to + m - left; if (left === this.to.left && to <= left + this.wide / this.to.ppb) return;
    this.to.ppb = Math.max(1.5, Math.min(this.to.ppb, this.wide / need)); this.to.left = Math.max(left, Math.min(from - m, to + m - this.wide / this.to.ppb)); this.dirty = true;
  }
  // Keeps the playhead in sight while it moves.
  follow(q) { const l = this.to.left, w = this.wide / this.to.ppb; if (!this.busy && (q > l + w * 0.92 || q < l)) { this.to.left = q - w * 0.12; this.dirty = true; } }
  setHead(q) { this.at = q; const t = `translateX(${this.x(q)}px)`; for (const el of [this.head, this.mark2, this.also]) if (el) el.style.transform = t; }
  // Where something dragged in would go: { at, part }, or null.
  aim(e) {
    const b = this.el.getBoundingClientRect(), on = !!e && e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; this.drop.hidden = !on; if (!on) { this.hold = null; this.deep = false; return null; }
    // Coming in over an edge isn't being held at it.
    this.deep ||= e.clientX > b.left + 60 && e.clientX < b.right - 60;
    const at = Math.round(this.beat(e)), lane = this.lane(e); this.drop.style.transform = `translate(${this.x(at)}px, ${this.top(lane)}px)`; this.drop.style.height = `${this.talls[lane]}px`; this.drop.style.setProperty("--part", colorOf(this.piece, this.piece.parts[lane].id)); this.hold = this.deep ? { e, fn: () => this.aim(e) } : null;
    return { at, part: this.piece.parts[lane].id };
  }

  pointing() {
    let what = null, x = 0, y = 0, from = 0, s = null, was = 0, end = null;
    const down = (e) => {
      if (e.button) return;
      const id = [...this.shown.values()].find((o) => o.el === e.target.closest?.(".idea"))?.id; x = e.clientX; y = e.clientY; from = this.beat(e); was = this.view.left; s = id ? this.shown.get(id) : null;
      end = s && e.target.classList.contains("end") ? (e.target.classList.contains("to") ? "to" : "from") : null; what = end ? "end" : s ? "idea" : e.currentTarget === this.ruler ? "ruler" : "back";
      if (s) { this.pick(id); s.el.focus({ preventScroll: true, focusVisible: false }); } e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    };
    const go = (e) => {
      if (!what || (!this.busy && Math.hypot(e.clientX - x, what === "idea" ? e.clientY - y : 0) < 5)) return;
      this.busy = true; this.dirty = true;
      if (what === "idea") { const to = () => { if (s) { const at = s.item.at + Math.round(this.beat(e) - from), lane = this.lane(e), own = this.piece.parts.indexOf(s.part); this.twin = e.altKey ? { s, at, lane } : null; s.to = e.altKey ? s.item.at : at; s.lane = e.altKey ? own : lane; s.el.classList.toggle("held", !e.altKey); this.el.classList.toggle("copying", !!e.altKey); } this.dirty = true; }; to(); this.hold = { e, fn: to }; }
      if (what === "end") s.cut = { end, q: this.beat(e) };
      if (what === "back") this.view.left = this.to.left = was - (e.clientX - x) / this.view.ppb;
      if (what === "ruler") this.sweep = this.bars(from, this.beat(e));
    };
    const up = (ok) => (e) => {
      if (!what) return;
      const w = what, o = s, busy = this.busy, swept = this.sweep, cut = o?.cut, twin = this.twin; this.twin = null; this.el.classList.remove("copying"); if (o) o.cut = null; what = null; s = null; this.sweep = this.hold = null; this.busy = false; this.dirty = true; o?.el.classList.remove("held");
      if (!busy) { if (ok && w === "ruler") this.seek(Math.max(0, Math.round(this.beat(e)))); if (ok && w === "back") { this.pick(null); this.track(this.piece.parts[this.lane(e)].id); } return; }
      if (w === "end") { if (ok && cut) this.trimmed(o.item.id, cut.end, cut.q); return; }
      if (twin) { if (ok && (twin.at !== o.item.at || twin.lane !== o.lane)) this.copied(o.item.id, twin.at, this.piece.parts[twin.lane].id); return; }
      const part = o && this.piece.parts[o.lane]?.id;
      if (ok && o && (o.to !== o.item.at || part !== o.item.part)) this.moved(o.item.id, o.to, part); else if (o) { o.to = o.item.at; o.lane = this.piece.parts.indexOf(o.part); }
      if (ok && w === "ruler") this.stretch(...swept);
    };
    for (const el of [this.el, this.ruler]) { el.addEventListener("pointerdown", down); el.addEventListener("pointermove", go); el.addEventListener("pointerup", up(true)); el.addEventListener("pointercancel", up(false)); }
  }
  bars(a, b) { const m = this.piece.meter; if (b < a) [a, b] = [b, a]; const l = Math.max(0, Math.floor(a / m)) * m; return [l, Math.max(l + m, Math.ceil(b / m) * m)]; }

  // ---- drawing -------------------------------------------------------------------
  // Everything eases to where it's going. dt: seconds.
  frame(dt) {
    if (!this.piece || !this.el.clientWidth) return;
    const f = still() ? 1 : 1 - Math.exp(-dt * 14), go = (o, k, to, near) => { const d = to - o[k]; if (!d) return false; o[k] = Math.abs(d) < near ? to : o[k] + d * f; return true; };
    // Held at the edge for a moment, there's more that way. Not at once: what's by the edge can be aimed at too.
    if (this.hold) {
      const b = this.el.getBoundingClientRect(), x = this.hold.e.clientX, way = x < b.left + 24 ? -1 : x > b.right - 24 ? 1 : 0; this.edged = way ? (this.edged || 0) + dt : 0;
      if (this.edged > 0.45) { this.to.left += (way * dt * 320 * Math.min(1, (this.edged - 0.45) * 1.5)) / this.view.ppb; this.view.left = this.to.left; this.dirty = true; this.hold.fn(); }
    } else this.edged = 0;
    let moving = this.dirty;
    for (const k of ["left", "ppb"]) moving = go(this.view, k, this.to[k], 0.004) || moving;
    for (const s of this.shown.values()) { moving = go(s, "at", s.to, 0.01) || moving; moving = go(s, "y", s.lane, 0.005) || moving; moving = go(s, "lo", s.goal[0], 0.02) || moving; moving = go(s, "hi", s.goal[1], 0.02) || moving; }
    const goals = this.goals; let grew = false; for (const k of goals.keys()) grew = go(this.talls, k, goals[k], 0.4) || grew; if (grew) this.lay();
    if (moving || grew) this.draw();
  }
  paper(c, w, hh) { const d = Math.min(2, devicePixelRatio || 1), W = Math.round(w * d), H = Math.round(hh * d); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const g = c.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, hh); return g; }
  draw() {
    const w = this.el.clientWidth, hh = this.el.clientHeight, p = this.piece; if (!w || !hh || !p) return;
    this.dirty = false;
    const g = this.paper(this.canvas, w, hh), v = this.view, m = p.meter, each = v.ppb * m, by = [1, 2, 4, 8, 16, 32, 64].find((n) => each * n >= 34) || 128, r = this.sweep ? { from: this.sweep[0], to: this.sweep[1], on: true } : p.region, font = (n) => `${n}px Palatino, Georgia, serif`;
    {
      p.parts.forEach((part, k) => {
        const top = this.top(k), high = this.talls[k]; g.save(); g.beginPath(); g.roundRect(0, top, w, high, 7); g.clip(); g.fillStyle = "#0d1426"; g.globalAlpha = this.track2 === part.id ? 0.86 : 0.7; g.fillRect(0, top, w, high);
        if (r) { g.fillStyle = "#ffb454"; g.globalAlpha = r.on ? 0.09 : 0.03; g.fillRect(this.x(r.from), top, this.x(r.to) - this.x(r.from), high); }
        g.fillStyle = INK; for (let q = Math.max(0, Math.floor(v.left / m) * m); this.x(q) < w; q++) { const bar = q % m === 0; if ((!bar && v.ppb < 11) || (bar && each < 7 && (q / m) % by)) continue; g.globalAlpha = bar ? 0.2 : 0.07; g.fillRect(Math.round(this.x(q)), top, 1, high); }
        // The scale's rows a little lighter, and each chord's notes for as long as it lasts.
        const l = this.lights, [lo, hi] = this.used[k]?.size ? this.ranges.get(part.id) : [1, 0], tall = this.row(lo, hi, high);
        if (l && (l.scale || l.chords.length)) for (let n = Math.ceil(lo); n <= hi; n++) {
          const y = top + this.y(n, lo, hi, high) - tall / 2; if (l.scale?.(n)) { g.fillStyle = INK; g.globalAlpha = 0.045; g.fillRect(this.x(0), y, w, tall); }
          for (const c of l.chords) if (holds(c, n)) { g.fillStyle = LIT; g.globalAlpha = c.bright ? 0.34 : 0.17; g.fillRect(this.x(c.at), y, c.length * v.ppb - 1, tall); }
        }
        // Before bar 1 there's room, but nothing yet.
        if (this.x(0) > 0) { g.fillStyle = "#050914"; g.globalAlpha = 0.45; g.fillRect(0, top, this.x(0), high); }
        g.restore();
      });
      const n = this.paper(this.numbers, w, RULER); n.font = font(11); n.textBaseline = "middle";
      if (r) { const a = this.x(r.from), b = this.x(r.to); n.fillStyle = "#ffb454"; n.globalAlpha = r.on ? 0.2 : 0.07; n.fillRect(a, 0, b - a, RULER); n.globalAlpha = r.on ? 0.95 : 0.35; n.fillRect(a, 0, b - a, 3); }
      n.fillStyle = INK; for (let q = Math.max(0, Math.floor(v.left / m) * m); this.x(q) < w; q += m) { if ((q / m) % by) continue; const x = Math.round(this.x(q)); n.globalAlpha = 0.35; n.fillRect(x, RULER - 6, 1, 6); n.globalAlpha = 0.8; n.fillText(barName(q / m), x + 4, 10); }
    }
    for (const s of this.shown.values()) {
      const top = this.top(s.y), high = this.high(s.y), row = this.row(s.lo, s.hi, high), tall = Math.max(2.5, Math.min(11, row * 0.8)), off = !audible(p, s.part); g.fillStyle = s.color;
      for (const n of s.notes) { const x = this.x(s.at + n.q), e = this.x(s.at + n.e); if (e < 0 || x > w) continue; const out = s.cut && (s.cut.end === "from" ? s.at + n.q < s.cut.q - 0.12 : s.at + n.q > s.cut.q); g.globalAlpha = (off || out ? 0.22 : 0.6 + n.v / 320); g.beginPath(); g.roundRect(x, top + this.y(n.n, s.lo, s.hi, high) - tall / 2, Math.max(2.5, e - x - 0.5), tall, tall / 2); g.fill();
        // Where it was, before a chord moved it.
        if (n.was !== undefined) { g.globalAlpha = off ? 0.2 : 0.6; g.strokeStyle = s.color; g.lineWidth = 1; g.setLineDash([3, 2]); g.beginPath(); g.roundRect(x + 0.5, top + this.y(n.was, s.lo, s.hi, high) - tall / 2, Math.max(2.5, e - x - 1.5), tall, tall / 2); g.stroke(); g.setLineDash([]); }
      }
      let a = this.x(s.at + s.q), b = this.x(s.at + s.e); if (s.cut?.end === "from") a = Math.min(b - 12, this.x(s.cut.q)); if (s.cut?.end === "to") b = Math.max(a + 12, this.x(s.cut.q)); Object.assign(s.el.style, { transform: `translate(${a - 3}px, ${top + 2}px)`, width: `${Math.max(16, b - a + 6)}px`, height: `${high - 4}px` });
    }
    // A copy that's being dragged out of one.
    if (this.twin) {
      const { s, at, lane } = this.twin, top = this.top(lane), high = this.talls[lane], row = this.row(s.lo, s.hi, high), tall = Math.max(2, Math.min(11, row * 0.8)); g.fillStyle = colorOf(p, p.parts[lane].id); g.strokeStyle = INK; g.globalAlpha = 0.16; g.beginPath(); g.roundRect(this.x(at + s.q) - 3, top + 2, (s.e - s.q) * v.ppb + 6, high - 4, 8); g.fill(); g.globalAlpha = 0.9; g.stroke();
      for (const n of s.notes) { g.beginPath(); g.roundRect(this.x(at + n.q), top + this.y(n.n, s.lo, s.hi, high) - tall / 2, Math.max(2.5, (n.e - n.q) * v.ppb - 0.5), tall, tall / 2); g.fill(); }
    }
    // What's being recorded, in red.
    if (this.live) {
      const k = p.parts.findIndex((x) => x.id === this.live.part), { notes, from } = this.live, top = this.top(k), high = this.talls[k], own = this.used[k]?.size ? this.ranges.get(this.live.part) : null, l = notes.map((n) => n.n), mid = l.length ? (Math.min(...l) + Math.max(...l)) / 2 : 60, lo = Math.min(own?.[0] ?? mid - LEAST / 2, ...l), hi = Math.max(own?.[1] ?? mid + LEAST / 2, ...l), tall = Math.max(2.5, Math.min(11, this.row(lo, hi, high) * 0.8)), a = this.x(from), b = this.x(Math.max(from, this.at));
      g.fillStyle = "#ff6b5e"; g.globalAlpha = 0.13; g.fillRect(a, top, b - a, high); g.globalAlpha = 0.95;
      for (const n of notes) { const x = this.x(n.q); g.beginPath(); g.roundRect(x, top + this.y(n.n, lo, hi, high) - tall / 2, Math.max(2.5, this.x(n.e ?? Math.max(n.q, this.at)) - x), tall, tall / 2); g.fill(); }
    }
    // It stays in sight, wherever the idea is.
    if (this.tip) { const s = this.shown.get(this.tip.id), el = this.tip.el; if (!s) el.hidden = true; else el.style.translate = `${Math.max(6, Math.min(w - el.offsetWidth - 6, this.x(s.at + s.q) + 2))}px ${this.top(s.y) + Math.max(2, this.high(s.y) - el.offsetHeight - 6)}px`; }
    // The names of the notes that are used, where the rows are tall enough.
    p.parts.forEach((part, k) => {
      const l = this.ranges.get(part.id); if (!this.used[k]?.size || !l || this.row(...l, this.talls[k]) < 10) return; g.font = font(11); g.textBaseline = "middle";
      for (const n of this.used[k]) { const y = this.top(k) + this.y(n, ...l, this.talls[k]), t = noteName(n), wide = g.measureText(t).width; g.globalAlpha = 0.72; g.fillStyle = "#0d1426"; g.beginPath(); g.roundRect(2, y - 6, wide + 6, 12, 4); g.fill(); g.globalAlpha = 0.8; g.fillStyle = INK; g.fillText(t, 5, y + 0.5); }
    });
    g.globalAlpha = 1; this.setHead(this.at); this.drawn?.();
  }
}
// An idea's notes, small.
export function sketch(notes, color, w = 58, hh = 26) {
  const d = Math.min(2, devicePixelRatio || 1), c = h("canvas", { width: w * d, height: hh * d, "aria-hidden": "true" }); c.style.width = `${w}px`; c.style.height = `${hh}px`;
  if (!notes.length) return c;
  const g = c.getContext("2d"), a = Math.min(...notes.map((n) => n.q)), b = Math.max(...notes.map((n) => n.e)), lo = Math.min(...notes.map((n) => n.n)), hi = Math.max(...notes.map((n) => n.n)); g.scale(d, d); g.fillStyle = color;
  for (const n of notes) { const x = 2 + ((n.q - a) / (b - a)) * (w - 4); g.fillRect(x, 3 + ((hi - n.n) / Math.max(1, hi - lo)) * (hh - 8), Math.max(1.5, ((n.e - n.q) / (b - a)) * (w - 4) - 0.5), 2); }
  return c;
}
