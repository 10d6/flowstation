// What the tempo reader made of an idea: the notes against the beats as they
// fell, the tempo between, and the same notes against the beats held steady.
import { h } from "./dom.js";
import { slice } from "./phrases.js";
import { between, steadyBeats } from "./tempo.js";

const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0;
export class Compare {
  constructor(idea, tempo) {
    this.tempo = tempo; this.steady = steadyBeats(tempo); this.meter = idea.meter || 4;
    const part = slice(idea), on = between(tempo.beats, this.steady), down = new Map();
    this.on = on; this.notes = [];
    for (const [t, b] of part.events) { if (isOn(b)) { const n = { t, e: t + 0.1, n: b[1], v: b[2] }; this.notes.push(n); down.set(b[1], n); } else if ((b[0] & 0xe0) === 0x80 && down.has(b[1])) { down.get(b[1]).e = t; down.delete(b[1]); } }
    this.zero = Math.min(0, tempo.beats[0]); this.long = Math.max(part.seconds, on(part.seconds) - on(0)) - this.zero;
    this.canvas = h("canvas"); this.line = h("i", { className: "at" });
    const label = (cls, a, b) => h("div", { className: cls }, a, h("span", {}, b));
    this.plot = h("div", { className: "plot" }, this.canvas, this.line);
    this.el = h("div", { className: "sides" }, h("div", { className: "names" }, label("a", "My timing", "the beat follows me"), label("t", "Tempo", "blue: as played, gold: kept"), label("b", "Steady", "I follow the beat")), this.plot);
    this.marks = tempo.parts.filter((p) => p.kind !== "steady").map((p) => ({ p, el: h("em", {}, { slower: "slowing: kept", faster: "speeding up: kept", hold: "a hold: kept" }[p.kind]) }));
    this.plot.append(...this.marks.map((m) => m.el));
    new ResizeObserver(() => this.draw()).observe(this.plot);
  }
  x(t) { return ((t - this.zero) / this.long) * this.w; }
  head(t, steady) { this.line.style.left = `${this.x(steady ? this.on(t) - this.on(0) : t)}px`; }
  draw() {
    const w = (this.w = this.plot.clientWidth), hh = this.plot.clientHeight, d = Math.min(2, devicePixelRatio || 1), c = this.canvas;
    if (!w) return;
    c.width = Math.round(w * d); c.height = Math.round(hh * d);
    const g = c.getContext("2d"), T = this.tempo.beats, s0 = this.on(0), S = this.steady.map((t) => t - s0), row = Math.round(hh * 0.25), low = hh - row, lo = Math.min(...this.notes.map((n) => n.n), 48), hi = Math.max(...this.notes.map((n) => n.n), 72);
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, hh);
    const room = this.x(T[1]) - this.x(T[0]), every = room >= 5 ? 1 : this.meter;
    for (const [top, B, move] of [[0, T, (t) => t], [low, S, (t) => this.on(t) - s0]]) {
      g.fillStyle = "#0d142699"; g.fillRect(0, top, w, row);
      B.forEach((t, i) => { if (i % every) return; g.fillStyle = `rgba(248,241,228,${i % this.meter ? 0.18 : 0.42})`; g.fillRect(this.x(t) - 0.5, top, 1, row); });
      for (const n of this.notes) { g.fillStyle = `rgba(255,216,154,${0.45 + n.v / 260})`; const x = this.x(move(n.t)); g.fillRect(x, top + 5 + (1 - (n.n - lo) / (hi - lo)) * (row - 13), Math.max(2, this.x(move(n.e)) - x), 2.5); }
    }
    // One faint thread a bar, from where the beat fell to where it's put.
    g.strokeStyle = "rgba(248,241,228,.16)"; g.lineWidth = 1; g.beginPath(); T.forEach((t, i) => { if (i % this.meter === 0) { g.moveTo(this.x(t), row); g.lineTo(this.x(S[i]), low); } }); g.stroke();
    const speed = (B) => B.slice(1).map((t, i) => 60 / (t - B[i])), a = speed(T), b = speed(S), all = [...a, ...b].sort((x, y) => x - y), min = Math.min(all[Math.floor(all.length * 0.02)], this.tempo.bpm * 0.88), max = Math.max(all[Math.floor(all.length * 0.98)], this.tempo.bpm * 1.12);
    const y = (v) => low - 12 - ((Math.max(min, Math.min(max, v)) - min) / (max - min)) * (low - row - 24), mid = (i) => this.x((T[i] + T[i + 1]) / 2), path = (v) => { v.forEach((q, i) => (i ? g.lineTo(mid(i), y(q)) : g.moveTo(mid(0), y(q)))); };
    g.beginPath(); path(a); for (let i = b.length - 1; i >= 0; i--) g.lineTo(mid(i), y(b[i])); g.closePath(); g.fillStyle = "rgba(143,199,255,.38)"; g.fill();
    g.beginPath(); path(a); g.strokeStyle = "#8fc7ff"; g.lineWidth = 1.25; g.stroke();
    g.beginPath(); path(b); g.strokeStyle = "#ffb454"; g.lineWidth = 2.25; g.stroke();
    // Say what was taken as meant, where there's room to.
    let right = -1e9;
    for (const { p, el } of this.marks) { const wide = el.offsetWidth || 120, x = Math.max(0, Math.min(w - wide, this.x((T[p.from] + T[Math.min(p.to, T.length - 1)]) / 2) - wide / 2)); el.style.left = `${x}px`; el.style.top = `${row + 6}px`; el.style.visibility = x > right ? "visible" : "hidden"; if (x > right) right = x + wide + 6; }
  }
}
