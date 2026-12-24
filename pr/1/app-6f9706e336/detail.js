// How richly to paint. Four levels; on Auto it starts modestly, steps up while
// the graphics card has time to spare, and steps down, for the rest of the
// visit, when frames are late or the sound drops out. No page code here
// (tests/detail.test.mjs).
export const LEVELS = ["light", "medium", "high", "ultra"];

export class Detail {
  // set(level): called with 0..3 when it changes.
  constructor(set, { choice = "auto", start = 1 } = {}) {
    this.set = set;
    this.top = 3;
    this.choose(choice, start);
  }
  choose(choice, start = this.level ?? 1) {
    this.choice = choice;
    if (choice === "auto") this.top = 3;
    this.go(choice === "auto" ? Math.min(start, this.top) : Math.max(0, LEVELS.indexOf(choice)));
  }
  go(level) {
    this.calm = this.frames = this.late = 0; this.gap = null; this.cost = null;
    if (level !== this.level) { this.level = level; this.set(level); }
  }
  less(why) {
    if (this.choice !== "auto") return;
    this.why = why;
    this.top = Math.max(0, this.level - 1);   // this level has been tried
    this.go(this.top);
  }
  // Each painted frame: the time since the last, what's usual for this screen,
  // and the graphics card's own time for one, where the browser tells (else null). All in ms.
  frame(gap, usual, gpu = null) {
    if (this.choice !== "auto" || gap > 250) return;
    if (++this.frames < 40) return;           // a new level needs a moment to settle
    this.gap = this.gap === null ? gap : this.gap * 0.95 + gap * 0.05;
    if (gpu !== null) this.cost = this.cost === null ? gpu : this.cost * 0.9 + gpu * 0.1;
    const slow = this.gap > Math.max(usual * 1.35, 20.5) || (this.cost !== null && this.cost > usual * 0.7);
    this.late = slow ? this.late + gap : Math.max(0, this.late - gap);
    if (this.late > 900) return this.less("frames");
    // Each level costs two to three times the last, so there must be plenty to spare.
    const easy = this.gap < usual * 1.12 && (this.cost === null || this.cost < usual * 0.24);
    this.calm = easy ? this.calm + gap : 0;
    if (this.calm > (this.cost === null ? 7000 : 2500) && this.level < this.top) this.go(this.level + 1);
  }
  dropout() { this.less("sound"); }
}
