// Editing a sound with its synth's own controls. The synth's page runs in a frame as it does in a plugin's window, and
// this is its plugin: what's changed there goes to the synth that's played live (engine.js), and is heard at once.
// (web/engine/edit.js is the frame's side of it. tools/build.mjs packs the page.)
import { h, store } from "./dom.js";
import { synthIn } from "./engine.js";

const SOUND = new Set(["param", "patch", "custom", "mod", "shapes"]), PASSED = new Set([...SOUND, "msg", "panic", "allOff", "fxBypass", "autoArm", "autoTouch", "autoWritten"]), SOON = 150;

export class Editor {
  // o: { engine, changed(patch): the sound is now this, moved(): something can be undone or not, leave(): Esc, key(type, what): one that plays }
  constructor(o) { Object.assign(this, o, { kit: null, frame: null, id: null }); this.el = h("div", { className: "editor" }); }
  // With the synth there already, playing this patch. Settles once it can be used.
  async open(patch) {
    this.close(); const id = synthIn(patch), { base, name } = this.engine.synth(id), turn = (this.turn = {}), wasm = await this.engine.fetch(id); if (this.turn !== turn) return false;
    const heard = [], to = (m) => { for (const fn of heard) fn(m); }, kept = `edit-${id}`, shown = { ...store.get(kept, {}), "synthkit:theme": "dark" };   // which tabs are open, and the like
    return new Promise((resolve, reject) => {
      const fail = setTimeout(() => { if (this.turn === turn) { this.close(); reject(new Error(`The ${name}'s controls didn't open`)); } }, 60000);
      window.flowEditor = { wasm, host: { state: { patch, ui: {}, multi: null }, store: shown }, leave: () => this.leave(), key: this.key,
        backend: { addEventListener: (_, fn) => heard.push(fn), emitEvent: (_, m) => this.take(m, kept, shown) },
        ready: (kit) => { clearTimeout(fail); if (this.turn !== turn) return; this.kit = kit; this.id = id; this.was = JSON.stringify(kit.model.savePatch()); kit.model.history.onChange(() => this.moved()); this.engine.tap(id, to); this.el.classList.add("up"); this.moved(); resolve(true); } };
      this.frame = h("iframe", { title: `The ${name}'s controls`, src: `${base}/edit.html` }); this.el.replaceChildren(this.frame);
    });
  }
  // From the frame.
  take(m, kept, shown) {
    if (m.t === "store") return void store.set(kept, shown);   // it's in there already
    if (m.t === "midi") return this.engine.midi(m.d);
    if (!PASSED.has(m.t) || !this.kit) return; this.engine.tell(this.id, m);
    if (SOUND.has(m.t)) { clearTimeout(this.soon); this.soon = setTimeout(() => this.settle(), SOON); }
  }
  // What it is now, said if that's news.
  settle() { clearTimeout(this.soon); this.soon = null; if (!this.kit) return; const p = this.kit.model.savePatch(), s = JSON.stringify(p); if (s === this.was) return; this.was = s; this.changed(p); }
  get patch() { return this.kit.model.savePatch(); }
  rename(name) { this.kit.model.setName(name); this.was = JSON.stringify(this.patch); }   // it's in the patch, and isn't a change to the sound
  get past() { return this.kit?.model.history.state() || { canUndo: false, canRedo: false }; }
  undo() { this.kit?.model.history.undo(); this.settle(); }
  redo() { this.kit?.model.history.redo(); this.settle(); }
  close() {
    this.turn = null; clearTimeout(this.soon); if (this.id) { if (this.id === "piano") this.engine.bytes.delete("piano");   // they're many, and seldom wanted
      this.engine.tell(this.id, { t: "fxBypass", on: false }); this.engine.tap(this.id, null); }
    this.kit = this.id = null; this.frame?.remove(); this.frame = null; this.el.classList.remove("up"); delete window.flowEditor;
  }
}
