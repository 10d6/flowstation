// Scratch: everything that's played, by session, whether or not it's used.
// No page code here (tests/scratch.test.mjs). The storing is handed in.
//
// An idea here is what phrases.js makes of one phrase, and:
//   id, name, created (when it began, by the calendar)
//   session   { id, began, visit, piece?: { id, name } }. A session is just the ideas that share one, so an
//             empty one is never there. visit: which opening of the app it was in
//   spot      { piece, at, moved, beats }: where in a piece it was played, if one was playing. beats are when
//             the piece's were heard, on the idea's clock, the first of them at `at`; see spotIn
//   used      it's been added to a piece, kept with one, saved, renamed or exported
import { ideaFrom } from "./phrases.js";

const DAY = 86400000;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const clockTime = (d) => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${d.getHours() < 12 ? "am" : "pm"}`;
// Yamaha C5 12/28 3:45pm, and a number if there's one like that already.
export function nameFor(sound, date, taken = new Set()) {
  const name = `${sound} ${date.getMonth() + 1}/${date.getDate()} ${clockTime(date)}`; let n = name;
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
    Object.assign(this, { put, drop, history, changed, now, list: [], visit: newId("o"), session: null, piece: null });   // list: newest first
  }
  // What was stored before. Something may have been played already.
  load(ideas) { this.list = [...this.list, ...ideas].sort((a, b) => b.created - a.created); this.changed(); }
  has(idea) { return this.list.includes(idea); }
  // A new session, from what's played next. piece: { id, name } if one's open.
  begin(piece = null) { this.session = null; this.piece = piece && { id: piece.id, name: piece.name }; }

  // A phrase that has just ended. ago: seconds since it began. Returns the idea.
  take(phrase, { ago = 0, spot = null, quant = null } = {}) {
    const { starts, ...idea } = ideaFrom([phrase], phrase), created = this.now() - ago * 1000;
    this.session ??= { id: newId("s"), began: created, visit: this.visit, ...(this.piece ? { piece: this.piece } : {}) };
    Object.assign(idea, { starts, id: newId("r"), created, session: this.session, name: nameFor(idea.sound?.name || "Piano", new Date(created), new Set(this.list.map((i) => i.name))) });
    if (spot) idea.spot = spot;
    if (quant && idea.given) idea.quant = [{ ...quant }];
    this.list.unshift(idea); this.put(idea); this.changed();
    return idea;
  }
  use(idea) { if (this.has(idea) && !idea.used) { idea.used = true; this.put(idea); } }
  rename(idea, name) {
    name = name.trim(); const was = idea.name, used = idea.used; if (!name || name === was || !this.has(idea)) return false;
    const set = (n, u) => { idea.name = n; if (u) idea.used = true; else delete idea.used; if (this.has(idea)) this.put(idea); this.changed(); };
    set(name, true); this.history.push({ what: `renaming ${was}`, back: () => set(was, used), again: () => set(name, true) }); return true;
  }
  // At once, and undone in one go.
  remove(ideas, what) {
    const gone = ideas.filter((i) => this.has(i)); if (!gone.length) return 0;
    const out = () => { this.list = this.list.filter((i) => !gone.includes(i)); for (const i of gone) this.drop(i.id); this.changed(); };
    out(); this.history.push({ what: what || (gone.length === 1 ? `removing ${gone[0].name}` : `removing ${gone.length} ideas`), back: () => { this.list = [...this.list, ...gone].sort((a, b) => b.created - a.created); for (const i of gone) this.put(i); this.changed(); }, again: out });
    return gone.length;
  }
  // By date, newest first, with their ideas the same way: [{ id, began, piece, visit, ideas, last, used }…].
  get sessions() {
    const by = new Map();
    for (const i of this.list) { const s = i.session || { id: "?", began: i.created }; if (!by.has(s.id)) by.set(s.id, { ...s, ideas: [], last: 0, used: false }); const o = by.get(s.id); o.ideas.push(i); o.last = Math.max(o.last, i.created); o.used ||= !!i.used; }
    return [...by.values()].sort((a, b) => b.began - a.began);
  }
  // Would it be cleared? Nothing in it was used, it's more than a day old, and the app has been played more than once since.
  due(session, all = this.sessions) {
    return !session.used && session.id !== this.session?.id && this.now() - session.last > DAY && new Set(all.filter((s) => s.began > session.last && s.visit !== session.visit).map((s) => s.visit)).size > 1;
  }
}
// Where it was played, in the piece as it is now; null if it was another piece or none.
export const spotIn = (idea, piece) => (idea.spot && idea.spot.piece === piece?.id ? { at: idea.spot.at + (piece.moved || 0) - (idea.spot.moved || 0), beats: idea.spot.beats } : null);
