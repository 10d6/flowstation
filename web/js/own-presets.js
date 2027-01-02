// The person's own presets: a sound each, { id, synth, name, patch, created }, kept in this browser. Ideas and tracks have
// copies of the sounds they're on, so nothing done here changes how those sound. No page code (tests/own-presets.test.mjs).
export class OwnPresets {
  // put(preset) and drop(id): where they're kept. changed(): there are others now.
  constructor({ put, drop, history, changed, now = () => Date.now() }) { Object.assign(this, { put, drop, history, changed, now, list: [] }); }
  load(list) { this.list = [...this.list, ...list].sort((a, b) => a.created - b.created); this.changed(); }
  of(synth) { return this.list.filter((p) => p.synth === synth); }
  // A name nobody has yet: "Warm 2" if there's a Warm. taken: names that aren't ours to use. but: one that may keep its own.
  free(synth, name, taken = [], but = null) {
    const all = new Set([...taken, ...this.of(synth).filter((p) => p !== but).map((p) => p.name)].map((n) => n.toLowerCase())), own = name.trim() || "My preset"; let n = own; for (let k = 2; all.has(n.toLowerCase()); k++) n = `${own} ${k}`; return n;
  }
  // Saved over one that's ours (over), or as another. Always with a patch of its own, never written into: others may be on the old one.
  save({ synth, name, patch, over = null, taken }) {
    name = this.free(synth, name, taken, over); const own = { ...JSON.parse(JSON.stringify(patch)), name }, had = over && this.list.includes(over);
    const p = had ? { ...over, name, patch: own } : { id: `mine/${this.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, synth, name, patch: own, created: this.now() };
    this.list = had ? this.list.map((x) => (x === over ? p : x)) : [...this.list, p]; this.put(p); this.changed(); return p;
  }
  remove(p) {
    const at = this.list.indexOf(p); if (at < 0) return; const out = () => { this.list = this.list.filter((x) => x.id !== p.id); this.drop(p.id); this.changed(); };
    out(); this.history.push({ what: `deleting the preset ${p.name}`, back: () => { this.list.splice(Math.min(at, this.list.length), 0, p); this.put(p); this.changed(); }, again: out });
  }
}
