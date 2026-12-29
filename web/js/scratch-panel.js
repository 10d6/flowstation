// The ideas, beside the tracks when they're wanted (scratch.js): a list to go through by ear. Click an
// idea to hear it; then it can be put on a track, or removed. Several can be
// chosen with Shift or Ctrl. A row can be dragged straight onto a track.
import { h } from "./dom.js";
import { dayName, fullDate, spotIn } from "./scratch.js";
import { sketch } from "./roll.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);
export const long = (i) => { const s = Math.max(1, Math.round(i.to - i.from)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0, isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2]);
export function notes(i) {
  const l = [], down = new Map();
  for (const [t, b] of i.events) { if (isOn(b)) { if (t < i.from - 1e-6 || t >= i.to) continue; const n = { q: t, e: t + 0.15, n: b[1] }; l.push(n); down.set(b[1], n); } else if (isOff(b) && down.has(b[1])) { down.get(b[1]).e = t; down.delete(b[1]); } }
  return l;
}

export class ScratchPanel {
  // o: { scratch, ideas, piece(), where(idea): { text, on }, put(idea, place or null), keep(idea), asPiece(idea), onTrack(idea), kept(), putKept(item, place), dropKept(item), aim(event) }
  constructor(o) {
    Object.assign(this, o); this.chosen = new Set(); this.last = null; this.open = new Map(); this.pictures = new WeakMap(); this.key = null;
    this.list = h("div", { className: "list" }); this.foot = h("div", { className: "many", hidden: true });
    this.el = h("section", { className: "scratch", "aria-label": "Ideas" }, h("h2", {}, "Ideas"), this.list, this.foot);
  }
  // Those kept in the time before scratch, or opened from a file.
  get older() { return this.ideas.list.filter((i) => !i.piece); }
  // Every idea whose row is showing, from the top.
  get rows() { return this.groups().filter((g) => g.on).flatMap((g) => g.list); }
  groups() {
    const all = this.scratch.sessions, kept = this.kept().map((i) => i.sound ? i : i), out = [];
    if (kept.length) out.push({ id: "kept", name: `Kept with ${this.piece().name}`, list: kept, on: this.open.get("kept") ?? true, kept: true });
    all.forEach((s, k) => { const id = s.id, name = s.piece && (this.pieceName(s.piece) || s.piece.name); out.push({ id, session: s, name: `${dayName(s.began)}${name ? ` · ${name}` : ""}`, title: fullDate(s.began), list: s.ideas, on: this.open.get(id) ?? (k === 0 || s.visit === this.scratch.visit), due: this.scratch.due(s, all) }); });
    const old = this.older; if (old.length) out.push({ id: "older", name: "Kept before, or opened", list: old, on: this.open.get("older") ?? !all.length });
    return out;
  }
  update() {
    if (!this.piece() || this.lifting) return;
    const g = this.groups(), playing = this.ideas.playing?.idea, known = new Set(g.flatMap((x) => x.list)); for (const i of this.chosen) if (!known.has(i)) this.chosen.delete(i);
    const key = JSON.stringify(g.map((x) => [x.id, x.name, x.on, x.due, x.list.length, x.on && x.list.map((i) => [i.id, i.name, i.from, i.to, this.onTrack(i), this.chosen.has(i), i === playing, spotIn(i, this.piece())?.at])]));
    if (key !== this.key) { this.key = key; this.draw(g, playing); }
    this.places();
  }
  // Where Add would put it: only words change while a piece plays, so nothing's rebuilt under the mouse.
  places() { if (!this.add) return; const { idea, el } = this.add, w = this.where(idea); if (el.textContent !== w.text) el.textContent = w.text; el.title = w.title; }
  draw(groups, playing) {
    const top = this.list.scrollTop, f = document.activeElement, had = this.list.contains(f) ? f.dataset.id : null; this.add = this.heardEl = null;
    this.list.replaceChildren(...groups.flatMap((g) => {
      const fold = btn({ className: "fold", "aria-expanded": String(g.on), title: g.title || "", onclick: () => { this.open.set(g.id, !g.on); this.update(); } }, h("i"), h("span", {}, g.name));
      const clear = btn({ className: "small quiet", "aria-label": `Clear ${g.name}`, title: "Remove everything in this session", onclick: () => { if (!clear.dataset.sure) { clear.dataset.sure = 1; clear.textContent = "Really?"; return; } this.scratch.remove(g.list, `clearing ${g.name}`); this.say(`Cleared. Ctrl Z brings it back`); } }, "Clear");
      return [h("div", { className: "session" }, fold, g.due ? h("em", { title: "Nothing in it was used, and you've played since. Nothing is cleared by itself yet; this shows what would be" }, "would clear") : g.on ? "" : h("em", {}, String(g.list.length)), g.session && g.on ? clear : ""), ...(g.on ? g.list.map((i) => this.row(i, g, playing)) : [])];
    }), groups.some((g) => g.session) ? "" : h("p", {}, "What you play outside a piece is kept here. Click an idea to hear it."));
    const n = this.chosen.size; this.foot.hidden = n < 2; if (n > 1) this.foot.replaceChildren(h("span", {}, `${n} chosen`), btn({ className: "small", onclick: () => this.remove() }, "Remove them"), btn({ className: "small quiet", onclick: () => this.choose(null) }, "None"));
    this.list.scrollTop = top; if (had) this.list.querySelector(`[data-id="${had}"]`)?.focus({ preventScroll: true });
  }
  picture(i) { const k = `${i.from} ${i.to}`, had = this.pictures.get(i); if (had?.k === k) return had.c; const c = sketch(notes(i), "#cfd8ea", 46, 24); this.pictures.set(i, { k, c }); return c; }
  row(i, g, playing) {
    const on = this.chosen.has(i), one = on && this.chosen.size === 1, spot = spotIn(i, this.piece()), track = this.onTrack(i), m = this.piece().meter;
    const about = [long(i), track ? (track === "another piece" ? "in another piece" : `on ${track}`) : spot && `played at bar ${Math.floor(spot.at / m) + 1}`].filter(Boolean).join(" · ");
    const main = btn({ className: "take", "aria-pressed": String(on), title: `${i.name}. Click to hear it, double-click to rename it`, ondblclick: () => this.rename(i, g) }, this.picture(i), h("span", {}, h("b", {}, i.name), h("small", {}, about))); main.dataset.id = i.id;
    const el = h("div", { className: `clip${on ? " on" : ""}${i === playing ? " heard" : ""}` }, main, btn({ className: "small quiet away", "aria-label": `Remove ${i.name}`, title: "Remove it (Delete)", onclick: () => this.remove([i]) }, "×"), i === playing ? btn({ className: "stop", "aria-label": `Pause ${i.name}`, title: "Pause (Space)", onclick: () => this.ideas.stop() }, h("i")) : "");
    if (i === playing) this.heardEl = el;
    if (one) {
      const add = btn({ className: "small main", onclick: () => this.placed(i, null) }); this.add = { idea: i, el: add };
      el.append(h("div", { className: "does" }, add, g.kept ? "" : btn({ className: "small quiet", title: "Keep it with this piece, without putting it on a track", onclick: () => this.keep(i) }, "Keep with piece"), g.kept ? "" : btn({ className: "small quiet", title: "Save it as a piece of its own, for later", onclick: () => this.asPiece(i) }, "Save as piece"), g.kept ? "" : btn({ className: "small quiet", onclick: () => this.rename(i, g) }, "Rename")));
    }
    this.liftable(main, i); return el;
  }
  placed(i, place) { return this.isKept(i) ? this.putKept(i, place) : this.put(i, place); }
  isKept(i) { return this.kept().includes(i); }
  // Chosen, and heard. how: what was held down.
  tap(i, e = {}) {
    if (e.shiftKey && this.last) { const l = this.rows, a = l.indexOf(this.last), b = l.indexOf(i); if (a >= 0 && b >= 0) { this.chosen = new Set(l.slice(Math.min(a, b), Math.max(a, b) + 1)); return this.update(); } }
    if (e.ctrlKey || e.metaKey) { if (!this.chosen.delete(i)) this.chosen.add(i); this.last = i; return this.update(); }
    const same = this.chosen.size === 1 && this.chosen.has(i) && this.ideas.playing?.idea === i; this.choose(i); if (same) this.ideas.stop(); else this.hear(i);
  }
  choose(i) { this.chosen = new Set(i ? [i] : []); this.last = i; if (i) this.picked?.(); this.update(); }
  // Its row is always there while it sounds, to say what's heard and to stop it.
  hear(i) { const g = this.groups().find((x) => x.list.includes(i)); if (g && !g.on) this.open.set(g.id, true); this.stopPiece(); this.ideas.play(i, i.from); this.update(); }
  get only() { return this.chosen.size === 1 ? [...this.chosen][0] : null; }
  // How far along it is.
  frame() { const p = this.ideas.playing; if (p && this.heardEl) this.heardEl.style.setProperty("--at", Math.max(0, Math.min(1, (performance.now() / 1000 - p.t0) / p.seconds)).toFixed(4)); }
  // To the next one down, or up, and hear it.
  step(d) { const l = this.rows, at = l.indexOf(this.last), n = l[Math.max(0, Math.min(l.length - 1, at + d))]; if (!n || n === this.last) return; this.choose(n); this.hear(n); const el = this.list.querySelector(`[data-id="${n.id}"]`); el?.focus({ preventScroll: true, focusVisible: false }); el?.scrollIntoView({ block: "nearest" }); }
  // At once; undoing brings it back. The one below is chosen, so a run of them can be gone through.
  remove(list = [...this.chosen]) {
    if (!list.length) return; const rows = this.rows, at = rows.indexOf(list.at(-1)), next = rows.slice(at + 1).find((i) => !list.includes(i)) || rows.slice(0, at).reverse().find((i) => !list.includes(i)), had = list.some((i) => this.chosen.has(i));
    if (list.includes(this.ideas.playing?.idea)) this.ideas.stop();
    for (const i of list) if (this.isKept(i)) this.dropKept(i); else if (this.ideas.has(i)) this.ideas.remove(i);
    this.scratch.remove(list.filter((i) => this.scratch.has(i))); if (had) this.choose(next || null); else this.update();
    this.say(`${list.length > 1 ? `${list.length} ideas` : list[0].name} removed. Ctrl Z brings ${list.length > 1 ? "them" : "it"} back`);
  }
  rename(i, g) {
    if (g.kept) return; const b = this.list.querySelector(`[data-id="${i.id}"] b`); if (!b) return; let done = false;
    const end = (ok) => { if (done) return; done = true; this.lifting = false; if (ok && box.value.trim() && box.value !== i.name) { if (this.scratch.has(i)) this.scratch.rename(i, box.value); else { i.name = box.value.trim(); this.ideas.touch(i, "the name"); } } this.key = null; this.update(); };
    const box = h("input", { className: "naming", value: i.name, "aria-label": `Name of ${i.name}`, maxLength: 60, spellcheck: false, onblur: () => end(true), onkeydown: (e) => { e.stopPropagation(); if (e.key === "Enter") end(true); if (e.key === "Escape") end(false); } });
    this.lifting = true; b.closest(".take").replaceWith(box); box.focus(); box.select();
  }
  liftable(el, i) {
    let x = 0, y = 0, ghost = null, on = false;
    const end = () => { on = false; ghost?.remove(); ghost = null; this.lifting = false; this.aim(null); };
    el.addEventListener("pointerdown", (e) => { if (e.button) return; x = e.clientX; y = e.clientY; on = true; el.setPointerCapture(e.pointerId); });
    el.addEventListener("pointermove", (e) => {
      if (!on || (!ghost && Math.hypot(e.clientX - x, e.clientY - y) < 6)) return;
      if (!ghost) { ghost = h("div", { className: "ghost" }, sketch(notes(i), "#cfd8ea", 46, 24), h("b", {}, i.name)); document.body.append(ghost); this.lifting = true; }
      ghost.style.transform = `translate(${e.clientX + 8}px, ${e.clientY - 20}px)`; this.aim(e);
    });
    el.addEventListener("pointerup", (e) => { const was = ghost, place = was ? this.aim(e) : null; end(); if (place) this.placed(i, { ...place, drop: true }); el.dragged = !!was; });
    el.addEventListener("pointercancel", end);
    el.addEventListener("click", (e) => { if (el.dragged) { el.dragged = false; return; } this.tap(i, e); });
  }
}
