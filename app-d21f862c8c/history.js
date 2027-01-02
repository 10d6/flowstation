// Undo and redo, for everything that's done to ideas and pieces. What was
// played is never changed, only pointed to, so a step costs next to nothing.
// No page code here (tests/history.test.mjs).
const FIELDS = ["name", "track", "events", "before", "starts", "from", "to", "length", "sound", "given", "onBar", "times", "meter", "muted", "gone", "quant", "loop", "draft", "layers", "parts", "placed", "aside", "conductor", "bpm", "tempo", "region", "moved", "lead", "key", "chords", "chordTrack"];
// On the tracks, steady or not is a step too. For a looped piece it's only a way of hearing it.
const fieldsOf = (x) => (x.timeline ? [...FIELDS, "steady"] : FIELDS);
const SHARED = new Set(["events", "before", "starts", "sound", "given", "beats", "mine", "even"]), MOST = 100, JOIN = 1500;
const copy = (v, key) => (SHARED.has(key) || v === null || typeof v !== "object" ? v : Array.isArray(v) ? v.map((x) => copy(x)) : Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, copy(x, k)])));
const same = (a, b, key) => a === b || (!SHARED.has(key) && !!a && !!b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b) && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => same(a[k], b[k], k)));
const stateOf = (idea) => copy(Object.fromEntries(fieldsOf(idea).filter((k) => idea[k] !== undefined).map((k) => [k, idea[k]])));
function put(idea, state) { const s = copy(state); for (const k of fieldsOf(idea)) if (k in s) idea[k] = s[k]; else delete idea[k]; }

export class History {
  constructor(now = () => performance.now()) { this.now = now; this.past = []; this.future = []; this.states = new WeakMap(); }
  // How it is now, without that being a step.
  settle(idea) { this.states.set(idea, stateOf(idea)); }
  before(idea) { return this.states.get(idea); }
  // Something was done to it. join: more of the same soon after (a slider moving) is one step.
  note(idea, what = "that", join = null) {
    const was = this.states.get(idea), is = stateOf(idea);
    this.states.set(idea, is);
    if (!was || same(was, is)) return false;
    const last = this.past.at(-1), t = this.now();
    if (join && last?.join === join && last.idea === idea && !this.future.length && t - last.t < JOIN) { last.is = is; last.t = t; return true; }
    return this.push({ idea, was, is, what, join, t });
  }
  // Everything that's done in do() is one step.
  together(what, work) {
    const l = (this.group = []); try { work(); } finally { this.group = null; }
    if (l.length === 1) this.push(l[0]); else if (l.length) this.push({ what, back: () => { for (const s of [...l].reverse()) this.one(s, "was"); }, again: () => { for (const s of l) this.one(s, "is"); } });
  }
  one(s, side) { if (s.idea && s[side]) { put(s.idea, s[side]); this.settle(s.idea); } else s[side === "was" ? "back" : "again"]?.(); }
  push(step) { if (this.group) { this.group.push(step); return true; } this.past.push(step); if (this.past.length > MOST) this.past.shift(); this.future = []; return true; }
  undo() { return this.go(this.past, this.future, "was"); }
  redo() { return this.go(this.future, this.past, "is"); }
  go(from, to, side) {
    const s = from.pop();
    if (!s) return null;
    to.push(s);
    this.one(s, side);
    return s;
  }
}
