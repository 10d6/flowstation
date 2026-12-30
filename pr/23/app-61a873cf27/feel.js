// Turns playing into the slow and middling movements of a world: how busy, how
// loud, how open, how warm. Each value eases towards its target, so nothing in
// a scene jumps. No page code here (tests/feel.test.mjs).
import { guessKey } from "./phrases.js";

const ease = (v, to, dt, up, down = up) => v + (to - v) * (1 - Math.exp(-dt / (to > v ? up : down)));

export class Feel {
  constructor() {
    this.energy = 0;     // 0..1 busy and loud, over a few seconds: the wind
    this.pace = 0;       // 0..1 notes a second, 1 at about eleven: how fast the weather moves
    this.hits = 0;
    this.open = 0;       // 0..1 held chords: the clouds part, over tens of seconds
    this.warmth = 0;     // -1..1 minor to major, over a minute
    this.depth = 0;      // -1..1 low to high register
    this.played = 0;     // seconds spent playing: the day moves on
    this.drive = 0;
    this.response = 1;   // 0..2: how much all of this answers the playing
    this.openDrive = 0;
    this.pitch = new Array(12).fill(0);
    this.held = new Map();
    this.pedal = false;
    this.quiet = 99;
    this.lastKey = 0;
  }
  note(note, vel) {
    const v = vel / 127;
    this.held.set(note, v);
    this.hits += 1;
    this.drive = Math.min(1.6, this.drive + (0.05 + 0.16 * v * v) * this.response);
    this.pitch[note % 12] += 0.3 + v;
    this.register = (this.register ?? 60) * 0.85 + note * 0.15;
    this.quiet = 0;
    // Three or more different notes sounding together, low to middling loud, open the sky.
    const classes = new Set([...this.held.keys()].map((n) => n % 12));
    if (classes.size >= 3) this.openDrive = Math.min(1, this.openDrive + 0.16 * this.response);
  }
  off(note) { this.held.delete(note); }
  step(dt) {
    this.quiet += dt;
    if (this.quiet < 4) this.played += dt;
    this.drive *= Math.exp(-dt / 2.2);
    this.openDrive *= Math.exp(-dt / 28);
    this.hits *= Math.exp(-dt / 1.5);         // so hits / 1.5 is notes a second, lately
    this.energy = ease(this.energy, Math.min(1, this.drive * 0.8), dt, 1.1, 3.5);
    this.pace = ease(this.pace, Math.min(1, (this.response * this.hits) / 1.5 / 11), dt, 0.9, 3);
    this.open = ease(this.open, this.openDrive, dt, 3.5, 12);
    const f = Math.exp(-dt / 40);
    for (let i = 0; i < 12; i++) this.pitch[i] *= f;
    this.lastKey -= dt;
    if (this.lastKey <= 0) {
      this.lastKey = 1;
      const k = this.quiet < 20 ? guessKey(this.pitch) : null;
      this.warmTo = k ? (k.minor ? -1 : 1) * Math.min(1, Math.max(0, (k.score - 0.45) * 2.2)) : 0;
    }
    this.warmth = ease(this.warmth, this.warmTo || 0, dt, 14);
    this.depth = ease(this.depth, this.quiet < 12 ? Math.max(-1, Math.min(1, ((this.register ?? 60) - 60) / 24)) : 0, dt, 4);
  }
}
