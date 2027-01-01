// Scratch: everything that's played, by session, until it's removed.
// No page code here (tests/scratch.test.mjs). The storing is handed in.
//
// An idea here is what phrases.js makes of one phrase, and:
//   id, name, created (when it began, by the calendar)
//   session   { id, began, visit, piece?: { id, name } }. A session is just the ideas that share one, so an
//             empty one is never there. visit: which opening of the app it was in
//   (Ideas from when what's played in a piece was kept too may have a spot, which isn't used, and their session a piece, which names it.)
import { ideaFrom } from "./phrases.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const clockTime = (d) => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${d.getHours() < 12 ? "am" : "pm"}`;
// Dec 28, 3:45pm, and a number if there's one like that already. What it was played on isn't in it: that can be changed.
export function nameFor(date, taken = new Set()) {
  const name = dayName(date); let n = name;
  for (let k = 2; taken.has(n); k++) n = `${name} ${k}`;
  return n;
}
export const dayName = (t) => { const d = new Date(t); return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}, ${clockTime(d)}`; };
export const fullDate = (t) => { const d = new Date(t); return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}, ${clockTime(d)}`; };
let made = 0;
const newId = (kind) => `${kind}${Date.now().toString(36)}${(made++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export class Scratch {
  // put(idea), drop(id): storing one. history: see history.js. now: the time by the calendar
  constructor({ put, drop, history, changed = () => {}, now = () => Date.now() }) {
    Object.assign(this, { put, drop, history, changed, now, list: [], visit: newId("o"), session: null });   // list: newest first
  }
  // What was stored before. Something may have been played already.
  load(ideas) { this.list = [...this.list, ...ideas].sort((a, b) => b.created - a.created); this.changed(); }
  has(idea) { return this.list.includes(idea); }
  // A new session, from what's played next.
  begin() { this.session = null; }

  // A phrase that has just ended. ago: seconds since it began. Returns the idea.
  take(phrase, { ago = 0, quant = null } = {}) {
    const { starts, ...idea } = ideaFrom(phrase), created = this.now() - ago * 1000;
    this.session ??= { id: newId("s"), began: created, visit: this.visit };
    Object.assign(idea, { starts, id: newId("r"), created, session: this.session, name: nameFor(created, new Set(this.list.map((i) => i.name))) });
    if (quant && idea.given) idea.quant = [{ ...quant }];
    this.list.unshift(idea); this.put(idea); this.changed();
    return idea;
  }
  rename(idea, name) {
    name = name.trim(); if (!name || name === idea.name) return false;
    return this.set(idea, "name", name, `renaming ${idea.name}`);
  }
  // Heard on another instrument from now on. Its notes stay as they were played.
  revoice(idea, sound) { return this.set(idea, "sound", sound, `the instrument of ${idea.name}`); }
  set(idea, key, to, what) {
    if (!this.has(idea)) return false; const was = idea[key], put = (v) => { idea[key] = v; if (this.has(idea)) this.put(idea); this.changed(); };
    put(to); this.history.push({ what, back: () => put(was), again: () => put(to) }); return true;
  }
  // At once, and undone in one go.
  remove(ideas, what) {
    const gone = ideas.filter((i) => this.has(i)); if (!gone.length) return 0;
    const out = () => { this.list = this.list.filter((i) => !gone.includes(i)); for (const i of gone) this.drop(i.id); this.changed(); };
    out(); this.history.push({ what: what || (gone.length === 1 ? `removing ${gone[0].name}` : `removing ${gone.length} ideas`), back: () => { this.list = [...this.list, ...gone].sort((a, b) => b.created - a.created); for (const i of gone) this.put(i); this.changed(); }, again: out });
    return gone.length;
  }
  // By date, newest first, with their ideas the same way: [{ id, began, piece, visit, ideas }…].
  get sessions() {
    const by = new Map();
    for (const i of this.list) { const s = i.session || { id: "?", began: i.created }; if (!by.has(s.id)) by.set(s.id, { ...s, ideas: [] }); by.get(s.id).ideas.push(i); }
    return [...by.values()].sort((a, b) => b.began - a.began);
  }
}
