// How richly to paint. Four levels; on Auto it starts modestly, steps up while
// there's time to spare, and steps down when frames are late or the sound drops
// out. Thirty frames a second is enough: when a card can't paint for every
// refresh, it paints for every other one, which is steadier than missing some.
// No page code here (tests/detail.test.mjs).
export const LEVELS = ["light", "medium", "high", "ultra"];

export class Detail {
  // set(level): called with 0..3 when it changes.
  constructor(set, { choice = "auto", start = 1 } = {}) {
    this.set = set;
    this.choose(choice, start);
  }
  choose(choice, start = this.level ?? 1) {
    this.choice = choice;
    if (choice === "auto") { this.top = 3; this.quiet = 0; this.retried = false; this.why = null; }
    this.go(choice === "auto" ? start : Math.max(0, LEVELS.indexOf(choice)));
  }
  go(level) {
    this.skip = 1; this.halves = 0;           // paint for every refresh (1) or every other (2)
    this.settle();
    if (level !== this.level) { this.level = level; this.set(level); }
  }
  settle() { this.calm = this.frames = this.late = 0; this.gap = null; this.cost = null; }
  less(why) {
    if (this.choice !== "auto") return;
    this.why = why; this.quiet = 0;
    this.top = Math.max(0, this.level - 1);   // this level has been tried
    this.go(this.top);
  }
  // Each painted frame: the time since the last, what's usual for this screen at
  // every refresh, and the graphics card's own time for one, where the browser
  // tells (else null). All in ms.
  frame(gap, usual, gpu = null) {
    if (gap > 250) return;
    // One dropout may have been something else: after a good while, one more try.
    this.quiet += gap;
    if (this.why === "sound" && !this.retried && this.quiet > 90000) { this.retried = true; this.why = null; this.top = Math.min(3, this.top + 1); }
    if (++this.frames < 30) return;           // a new level needs a moment to settle
    this.gap = this.gap === null ? gap : this.gap * 0.95 + gap * 0.05;
    if (gpu !== null) this.cost = this.cost === null ? gpu : this.cost * 0.9 + gpu * 0.1;
    const most = this.skip * usual, can = this.skip === 1 && usual < 25;
    const slow = this.gap > (can ? usual * 1.2 : Math.max(40, most * 1.2));
    this.late = slow ? this.late + gap : Math.max(0, this.late - gap);
    if (this.late > 900) {
      if (can && (this.choice !== "auto" || this.gap < usual * 2.4)) { this.skip = 2; this.halves++; return this.settle(); }
      return this.less("frames");
    }
    // The card's own time is only a hint: one with little to do slows its clock and seems busier than it is.
    const easy = this.gap < most * 1.12;
    this.calm = easy ? this.calm + gap : 0;
    if (this.choice === "auto" && this.level < this.top && this.calm > (this.cost === null ? 7000 : 2500) && (this.cost === null ? this.skip === 1 : this.cost < 14)) return this.go(this.level + 1);
    // Back to every refresh if it was only a busy moment. Tried once, so it can't go to and fro.
    if (this.skip === 2 && this.halves < 2 && this.calm > 5000 && this.cost !== null && this.cost < usual * 0.6) { this.skip = 1; this.settle(); }
  }
  dropout() { this.less("sound"); }
}
