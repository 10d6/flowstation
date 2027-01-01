// Every idea there is, newest first: what's been played (scratch.js), and ones from before that or from files
// (ideas.js). Each is stored where it's from. No page code here (tests/idea-list.test.mjs).
export class IdeaList {
  constructor(scratch, ideas) { Object.assign(this, { scratch, ideas }); }
  get all() { const old = this.ideas.list.filter((i) => !i.piece); return old.length ? [...this.scratch.list, ...old].sort((a, b) => b.created - a.created) : this.scratch.list; }
  // What's been played since the app was opened, the last few of it.
  lately(n) { return this.scratch.list.filter((i) => i.session?.visit === this.scratch.visit).slice(0, n); }
  rename(i, name) { name = name.trim(); if (this.scratch.has(i)) return this.scratch.rename(i, name); if (!name || name === i.name) return false; i.name = name; this.ideas.touch(i, "the name"); return true; }
  // Heard on something else from now on. Its notes stay as they were played.
  revoice(i, sound) { if (this.scratch.has(i)) return this.scratch.revoice(i, sound); i.sound = sound; this.ideas.touch(i, "the instrument"); return true; }
  // At once, wherever they're from, and undone in one go.
  remove(list) { this.ideas.history.together(`removing ${list.length} ideas`, () => { for (const i of list) if (!this.scratch.has(i)) this.ideas.remove(i); this.scratch.remove(list); }); }
  find(id) { return this.all.find((i) => i.id === id) || null; }
}
// Which are on a page of them, from 0: { page, pages, from, to }. A page that's gone is the last there is.
export function pageOf(n, page, per) { const pages = Math.max(1, Math.ceil(n / per)), at = Math.max(0, Math.min(page, pages - 1)); return { page: at, pages, from: at * per, to: Math.min(n, (at + 1) * per) }; }
