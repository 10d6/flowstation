// Whether anyone is there. After a while with nothing touched, played or
// playing back, the scene dims, slows and stops. The page then paints nothing
// at all: the last picture stays up by itself. The first sign of life wakes it.
// No page code here (tests/sleep.test.mjs).
export const FALL = 6;   // seconds from the first dimming until it's still

export class Sleep {
  // after: seconds without a sign of anyone, or 0 to never sleep.
  constructor(after, now = 0) { this.after = after; this.seen = now; this.from = null; }
  // A sign of life. True if it woke the page.
  stir(now) { this.seen = now; const was = this.from !== null; this.from = null; return was; }
  // busy: something is playing back. True once, as it starts to fall asleep.
  tick(now, busy = false) {
    if (busy) this.seen = now;
    if (this.from !== null || !this.after || now - this.seen < this.after) return false;
    this.from = now;
    return true;
  }
  get asleep() { return this.from !== null; }
  // How fast the scene moves, 1 to 0, without a jolt at either end.
  speed(now) { if (this.from === null) return 1; const t = Math.min(1, Math.max(0, (now - this.from) / FALL)); return 1 - t * t * (3 - 2 * t); }
  still(now) { return this.from !== null && now - this.from >= FALL; }
}
