// Choosing an instrument, in a window of its own: synths down the side, the presets of one, and a search through
// all of them. It's chosen by ear: while it's open, what's played is heard on what's chosen. Edit opens its synth's own
// controls there instead (editor.js), and what's made can be saved as a preset (own-presets.js).
import { h } from "./dom.js";
import { find, isMulti, same, synthOf } from "./instruments.js";
import { Editor } from "./editor.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);
const EDITED = ", edited";

export class Chooser {
  // o: { synths(): all of them, listen(sound, or null when it's closed), near(id): a synth that's being looked at, so it can be fetched,
  //   engine, mine: own presets, heard(sound): it's being edited and is this now, busy(): it can't be edited now, and why, say, play(type, key): a key that plays }
  constructor(o) {
    Object.assign(this, o); this.for = this.edit = null;
    this.title = h("h2", {}); this.note = h("span", { className: "note", role: "status" }); this.search = h("input", { type: "search", placeholder: "Find a preset", "aria-label": "Find a preset", spellcheck: false, oninput: () => this.draw() });
    this.change = btn({ className: "small", title: "All of its controls. What you make can be saved as a preset of your own", onclick: () => this.editing() });
    this.side = h("div", { className: "synths", role: "group", "aria-label": "Synth" }); this.list = h("div", { className: "presets", role: "group", "aria-label": "Preset" });
    this.editor = new Editor({ engine: this.engine, changed: (p) => this.changed(p), moved: () => this.head(), leave: () => this.leave(), key: this.play,
      voices: (id) => Object.fromEntries(this.mine.of(id).filter((p) => !isMulti(p.patch)).map((p) => [p.name, p.patch])), voice: (name, patch) => this.mine.save({ synth: this.edit.synth.id, name, patch, taken: this.taken(this.edit) }) });
    this.top = h("div", { className: "head" }); this.both = h("div", { className: "both" }, this.side, this.list);
    // With Esc it goes back to the presets first.
    this.el = h("dialog", { id: "chooser", className: "window", "aria-label": "Choose an instrument", oncancel: (e) => { if (this.edit) { e.preventDefault(); this.leave(); } }, onclick: (e) => { if (e.target === this.el) this.shut(); }, onclose: () => { this.leave(true); const f = this.for; this.for = null; this.listen(null); f?.closed?.(); const a = document.activeElement; if (this.el.contains(a) || !a.matches(":focus-visible")) a.blur(); } },
      this.top, this.both, this.editor.el);
    document.body.append(this.el); this.head();
  }
  shut() { this.leave(true); this.el.close(); }
  // What's along the top: for choosing, or for editing.
  head() {
    const x = btn({ className: "shut", "aria-label": "Close", onclick: () => this.shut() }, "×"), e = this.edit; this.el.classList.toggle("editing", !!e);
    if (!e) { const s = this.for?.sound; this.change.hidden = !s; this.change.replaceChildren("Edit ", h("span", {}, s?.name || "")); return void this.top.replaceChildren(this.title, this.note, this.change, this.search, x); }
    const { canUndo, canRedo, undoLabel, redoLabel } = this.editor.past, own = e.own, fresh = e.dirty || this.name.value.trim() !== e.named, a = document.activeElement, had = this.top.contains(a) && a;
    this.note.textContent = e.coming || (e.dirty ? "Not saved" : own ? "Saved" : "");
    this.back ??= btn({ className: "small", title: "Back to the presets (Esc)", onclick: () => this.leave() }, "‹ Presets"); this.undo ??= btn({ className: "small turn", "aria-label": "Undo in this sound", onclick: () => this.editor.undo() }, "↶"); this.redo ??= btn({ className: "small turn", "aria-label": "Redo in this sound", onclick: () => this.editor.redo() }, "↷");
    this.save ??= btn({ className: "small main", onclick: () => this.keep() }); this.another ??= btn({ className: "small", title: "Another preset, and this one stays as it was saved", onclick: () => this.keep(true) }, "Save as new"); this.several ??= btn({ className: "small", title: "Layer or split several voices of this instrument. This is the first of them", onclick: () => this.editor.several().then(() => this.head()) }, "Make multi"); this.hear ??= btn({ className: "small", title: "What's on it, heard on this", onclick: () => { this.editor.settle(); this.for.hear(this.edit.sound); } }, "▶ Hear it");
    this.undo.disabled = !canUndo; this.undo.title = `Undo ${undoLabel || ""}`.trim(); this.redo.disabled = !canRedo; this.redo.title = `Redo ${redoLabel || ""}`.trim(); this.save.textContent = own ? "Save" : "Save as new"; this.save.title = own ? "Over what was saved. Ideas and tracks that are on it stay as they are" : "A preset of your own. The one it's from stays as it is"; this.save.disabled = !!e.coming || (own && !fresh); this.another.hidden = !own; this.another.disabled = !!e.coming || !fresh; this.hear.hidden = !this.for.hear; this.several.hidden = !this.editor.single; this.several.disabled = !!e.coming; this.hear.disabled = !!e.coming;
    if (this.back.parentElement !== this.top) this.top.replaceChildren(this.back, this.name, this.note, h("span", { className: "gap" }), this.undo, this.redo, this.several, this.hear, this.another, this.save, x);
    if (had && !had.disabled) had.focus({ preventScroll: true });
  }
  // f: { what: whose it is, sound: what it is now, take(sound, quiet), not?(sound): ones that can't be had, hear?(sound): what's on it, on this, closed?() }
  open(f) {
    const l = this.synths(); if (!l.length) return; this.for = f; this.synth = (synthOf(l, f.sound) || l[0]).id; this.search.value = ""; this.title.textContent = `Instrument for ${f.what}`;
    this.draw(); this.el.showModal(); if (f.sound) this.listen(f.sound); const on = this.list.querySelector('[aria-pressed="true"]'); on?.scrollIntoView({ block: "center" }); (on || this.side.querySelector("button")).focus({ preventScroll: true });
  }
  draw() {
    if (!this.for || this.edit) return;   // Esc empties the search as it closes
    const l = this.synths(), q = this.search.value.trim(), at = l.find((s) => s.id === this.synth), groups = (q ? find(l, q) : at.groups).map((g) => ({ ...g, presets: g.presets.filter((p) => !this.for.not?.(p.sound)) })).filter((g) => g.presets.length);
    const a = document.activeElement, had = this.el.contains(a) && a !== this.search ? a.textContent : null; this.head();
    this.side.replaceChildren(...l.map((s) => btn({ "aria-pressed": String(!q && s === at), onclick: () => { this.synth = s.id; this.near(s.id); this.search.value = ""; this.draw(); this.list.scrollTop = 0; } }, s.name)));
    this.list.replaceChildren(...(groups.length ? groups.flatMap((g) => [h("h3", {}, g.name), h("div", { className: "grid" }, g.presets.map((p) => this.preset(p)))]) : [h("p", {}, "No preset by that name.")]));
    if (had) [...this.el.querySelectorAll(".both button")].find((b) => b.textContent === had)?.focus({ preventScroll: true });
  }
  preset(p) {
    const b = btn({ "aria-pressed": String(same(p.sound, this.for.sound)), onclick: () => this.take(p.sound) }, p.sound.name, p.own && isMulti(p.sound.patch) ? h("small", {}, "multi") : ""); if (!p.own) return b;
    const gone = btn({ className: "gone", "aria-label": `Delete ${p.sound.name}`, title: "Delete this preset. What's on it keeps its sound", onclick: () => { if (gone.dataset.sure) return this.mine.remove(p.own); gone.dataset.sure = "1"; gone.textContent = "Really?"; }, onblur: () => { delete gone.dataset.sure; gone.textContent = "×"; } }, "×"); return h("div", { className: "own" }, b, gone);
  }
  // name: a synth that's being brought in, or null once it's here.
  coming(name) { if (!this.edit) this.note.textContent = name ? `Bringing in the ${name}…` : ""; }
  take(sound, quiet = false) { const s = { ...sound }; this.for.sound = s; this.listen(s); this.for.take(s, quiet); this.draw(); }

  // ---- editing ----------------------------------------------------------------
  async editing() {
    const no = this.busy(); if (no) { this.note.textContent = no; return; }
    const sound = this.for.sound, s = synthOf(this.synths(), sound); if (!s) return;
    const own = s.groups.flatMap((g) => g.presets).find((p) => p.own && same(p.sound, sound))?.own || null, named = sound.name, e = (this.edit = { from: sound, sound, own, named, dirty: false, synth: s, coming: "Opening…" });
    this.name = h("input", { className: "name", value: own ? named : named.replace(EDITED, ""), "aria-label": "Name of the preset", title: "What it's saved as", maxLength: 40, spellcheck: false, oninput: () => this.head(), onkeydown: (x) => { if (x.key === "Enter") { x.preventDefault(); if (!this.save.disabled) this.keep(); } } });
    this.back?.remove(); this.head(); this.back.focus({ preventScroll: true });
    try { await this.engine.bring(sound.patch); if (this.edit !== e) return; this.listen(sound); if (!(await this.editor.open(sound.patch)) || this.edit !== e) return; e.coming = null; e.first = { patch: this.editor.patch }; this.head(); }
    catch (err) { console.error(err); if (this.edit === e) { this.leave(); this.note.textContent = `It can't be edited. ${err.message}`; } }
  }
  changed(patch) { const e = this.edit; if (!e) return; e.dirty = !same({ patch }, e.saved || e.first); e.sound = e.dirty ? { name: `${e.named.replace(EDITED, "")}${EDITED}`, patch } : e.saved || e.from; this.heard(e.sound); this.head(); }
  taken(e) { return e.synth.groups.flatMap((g) => g.presets).filter((p) => !p.own).map((p) => p.sound.name); }
  // Saved as a preset: over the one it's from if that's theirs, or as another.
  keep(another = false) {
    this.editor.settle(); const e = this.edit, over = another ? null : e.own, taken = this.taken(e);
    e.own = this.mine.save({ synth: e.synth.id, name: this.name.value, patch: this.editor.patch, over, taken }); e.saved = e.sound = { name: e.own.name, patch: e.own.patch }; e.named = this.name.value = e.own.name; e.dirty = false; this.editor.rename(e.own.name);
    this.for.sound = { ...e.sound }; this.heard(e.sound); this.for.take({ ...e.sound }, true); this.head();
  }
  // Back to the presets. What was made stays on what it was made for, saved or not.
  leave(closing = false) {
    const e = this.edit; if (!e) return; this.editor.settle(); this.editor.close(); this.edit = null; this.note.textContent = "";
    if (!same(e.sound, this.for?.sound)) { const s = { ...e.sound }; this.for.sound = s; this.for.take(s, true); }
    if (closing) return this.head(); this.synth = e.synth.id; this.draw(); this.listen(this.for.sound); (this.list.querySelector('[aria-pressed="true"]') || this.change).focus();
  }
}
