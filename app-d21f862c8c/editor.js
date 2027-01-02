// Editing a sound with its synth's own controls. The synth's page runs in a frame as it does in a plugin's window, and
// this is its plugin: what's changed there goes to the synth that's played live (engine.js), and is heard at once.
// (web/engine/edit.js is the frame's side of it. tools/build.mjs packs the page.)
import { h, store } from "./dom.js";
import { synthIn } from "./engine.js";
import { isMulti } from "./instruments.js";

const SOUND = new Set(["param", "patch", "custom", "mod", "shapes", "layout", "multi", "name"]), PASSED = new Set([...SOUND, "select", "msg", "panic", "allOff", "fxBypass", "autoArm", "autoTouch", "autoWritten"]), SOON = 150;

export class Editor {
  // o: { engine, changed(patch): the sound is now this, moved(): something can be undone or not, leave(): Esc, key(type, what): one that plays,
  //   voices(synth): own presets that can be a voice in a multi, as { name: patch }, voice(name, patch): one was saved from there }
  constructor(o) { Object.assign(this, o, { kit: null, frame: null, id: null }); this.el = h("div", { className: "editor" }); }
  // With the synth there already, playing this patch. Settles once it can be used.
  async open(patch) {
    this.close(); const id = synthIn(patch), { base, name } = this.engine.synth(id), turn = (this.turn = {}), wasm = await this.engine.fetch(id); if (this.turn !== turn) return false;
    const heard = [], to = (m) => { for (const fn of heard) fn(m); }, kept = `edit-${id}`, shown = { ...store.get(kept, {}), "synthkit:theme": "dark" }, mine = `synthkit:${id}:presets`;   // which tabs are open, and the like
    shown[mine] = this.voices(id); delete shown[`synthkit:${id}:multis`];
    return new Promise((resolve, reject) => {
      const fail = setTimeout(() => { if (this.turn === turn) { this.close(); reject(new Error(`The ${name}'s controls didn't open`)); } }, 60000);
      window.flowEditor = { wasm, host: { state: isMulti(patch) ? { multi: patch, ui: { sound: { mode: "multi", current: { kind: "session", name: patch.name }, baseline: null } } } : { patch, ui: {}, multi: null }, store: shown }, leave: () => this.leave(), key: this.key,
        backend: { addEventListener: (_, fn) => heard.push(fn), emitEvent: (_, m) => this.take(m, kept, shown, mine) },
        ready: (kit) => { clearTimeout(fail); if (this.turn !== turn) return; this.kit = kit; this.id = id; this.name = patch.name || ""; this.was = JSON.stringify(this.patch); kit.model.history.onChange(() => { this.moved(); this.shortly(); }); this.engine.tap(id, to); this.el.classList.add("up"); this.moved(); resolve(true); } };
      this.frame = h("iframe", { title: `The ${name}'s controls`, src: `${base}/edit.html` }); this.el.replaceChildren(this.frame);
    });
  }
  // From the frame.
  take(m, kept, shown, mine) {
    if (m.t === "store") {   // it's in there already
      if (m.key === mine) { const had = this.voices(this.id); for (const [name, patch] of Object.entries(m.value)) if (!had[name]) this.voice(name, patch); return; }
      const { [mine]: _, ...rest } = shown; return void store.set(kept, rest);
    }
    if (m.t === "midi") return this.engine.midi(m.d);
    if (!PASSED.has(m.t) || !this.kit) return; this.engine.tell(this.id, m);
    if (SOUND.has(m.t)) this.shortly();
  }
  shortly() { clearTimeout(this.soon); this.soon = setTimeout(() => this.settle(), SOON); }
  // What it is now, said if that's news.
  settle() { clearTimeout(this.soon); this.soon = null; if (!this.kit) return; const p = this.patch, s = JSON.stringify(p); if (s === this.was) return; this.was = s; this.changed(p); }
  // One voice, or a multi of several. What was open in its page isn't part of the sound.
  get single() { return this.kit?.app.sound?.isSingle !== false; }
  get patch() { const m = this.kit.model; if (this.single) return m.savePatch(); const { ui: _, ...all } = m.multiSave(this.name); return all; }
  rename(name) { this.name = name; if (this.single) this.kit.model.setName(name); this.was = JSON.stringify(this.patch); }   // it's in the patch, and isn't a change to the sound
  // The voice that's there becomes the first of several. (Its page would ask for a name, which is asked for out here.)
  async several() { const { app } = this.kit, ask = app.askName; app.askName = async ({ initial }) => initial; try { await app.sound.makeMulti(); } finally { app.askName = ask; } this.settle(); }
  get past() { return this.kit?.model.history.state() || { canUndo: false, canRedo: false }; }
  undo() { this.kit?.model.history.undo(); this.settle(); }
  redo() { this.kit?.model.history.redo(); this.settle(); }
  close() {
    this.turn = null; clearTimeout(this.soon); if (this.id) { if (this.id === "piano") this.engine.bytes.delete("piano");   // they're many, and seldom wanted
      this.engine.tell(this.id, { t: "fxBypass", on: false }); this.engine.tap(this.id, null); }
    this.kit = this.id = null; this.frame?.remove(); this.frame = null; this.el.classList.remove("up"); delete window.flowEditor;
  }
}
