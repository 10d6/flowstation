// Always-on capture. Everything played is logged as notes and split into
// phrases at the pauses; Keep turns the latest phrase into an idea. No page or
// audio code here, so it can be tested on its own (tests/phrases.test.mjs).
// Times are in seconds, on any clock that only goes forward.

import { beatsAcross, sameBeat } from "./click.js";

const CONTEXT = 300;      // seconds of playing an idea remembers from before its start
const HISTORY = 1800;     // seconds of phrases remembered to reach back into
const PEDAL_WAIT = 8;     // keys up but the pedal still down: the phrase ends after this long
const STUCK_WAIT = 45;    // a key that never comes up (a lost note-off) can't hold a phrase open for ever

const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0;
const isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && b[2] === 0);
const isCC = (b) => (b[0] & 0xf0) === 0xb0;

// Controllers, bend and pressure as they stand, so a phrase can start with the pedal down.
class Controls {
  constructor() { this.map = new Map(); }
  take(b) {
    const st = b[0] & 0xf0;
    if (st === 0xb0) { if (b[1] < 120) this.map.set(`${b[0]}:${b[1]}`, [b[0], b[1], b[2]]); }
    else if (st === 0xe0 || st === 0xd0) this.map.set(`${b[0]}`, [b[0], b[1] | 0, b[2] | 0]);
  }
  get pedal() {
    for (const b of this.map.values()) if (isCC(b) && b[1] === 64 && b[2] >= 64) return true;
    return false;
  }
  snapshot() { return [...this.map.values()].map((b) => [...b]); }
}

export class Tracker {
  constructor({ pause = 2 } = {}) {
    this.pause = pause;
    this.controls = new Controls();
    this.held = new Set();
    this.phrases = [];        // finished, oldest first
    this.current = null;
    this.sound = null;        // { name, patch } as the next phrase will be played
    this.nextId = 1;
    this.lastEvent = 0;
    this.hold = false;        // recording: pauses don't end it, only finish does
    this.click = null;        // () => { bpm, at }: the beat of a metronome that's running, if one is
    this.beats = null;        // (phrase, onsets) => { beats, meter }, if a metronome found its beat by listening
    this.over = null;         // () => what's playing back, if anything: { idea, at(t) }, at giving a time in the idea
    this.onStart = this.onEnd = null;
  }

  // Changing the sound ends the phrase: a phrase is played with one sound.
  setSound(sound, t) {
    if (this.current) this.finish(t);
    this.sound = sound;
  }

  midi(t, bytes) {
    const b = [bytes[0], bytes[1] | 0, bytes[2] | 0];
    if (b[0] >= 0xf0) return;
    this.tick(t);
    const key = ((b[0] & 15) << 7) | b[1];
    if (isOn(b) && !this.current) {
      this.current = { id: this.nextId++, start: t, end: t, before: this.controls.snapshot(), events: [], notes: 0, sound: this.sound, click: this.click?.() || null, over: this.over?.() || null };
      this.controls.take(b);
      this.current.events.push([t, b]);
      this.current.notes = 1;
      this.held.add(key);
      this.lastEvent = t;
      this.onStart?.(this.current);
      return;
    }
    if (isOn(b)) { this.held.add(key); this.current.notes++; } else if (isOff(b)) this.held.delete(key);
    this.controls.take(b);
    if (this.current) {
      this.current.events.push([t, b]);
      if (isOn(b) || isOff(b) || (isCC(b) && b[1] === 64)) this.lastEvent = t;
    }
  }

  // Call a few times a second. Ends the phrase once the player has paused.
  tick(t) {
    if (!this.current || this.hold) return;
    const quiet = t - this.lastEvent;
    const wait = this.held.size ? STUCK_WAIT : this.controls.pedal ? Math.max(PEDAL_WAIT, this.pause) : this.pause;
    if (quiet >= wait) this.finish(this.lastEvent);
  }

  finish(t) {
    const p = this.current;
    if (!p) return;
    this.current = null;
    p.end = Math.max(t, p.start + 0.05);
    const beat = p.click && this.click?.();
    if (beat && !sameBeat(beat, p.click)) p.click = null;   // it changed on the way. (Turned off since, it still counts.)
    if (!p.click) p.beats = this.beats?.(p, p.events.filter(([, b]) => isOn(b)).map(([t]) => t)) || null;
    this.held.clear();
    this.phrases.push(p);
    while (this.phrases.length && this.phrases[0].end < p.end - HISTORY) this.phrases.shift();
    this.onEnd?.(p);
  }

  // What's being played goes on, but as another phrase from here: a loop has come round. A note struck
  // just before (early, seconds) was meant for what's next, and goes with that.
  split(t, early = 0.1) {
    const p = this.current; if (!p) return;
    const k = p.events.findIndex(([at, b]) => isOn(b) && at >= t - early), next = k > 0 ? p.events.slice(k) : [];
    if (k === 0) { p.over = this.over?.() || null; return; }   // all of it was
    const keys = new Set(next.filter(([, b]) => isOn(b)).map(([, b]) => ((b[0] & 15) << 7) | b[1])), held = this.held;
    if (next.length) p.events = [...p.events.slice(0, k), ...next.filter(([, b]) => isOff(b) && !keys.has(((b[0] & 15) << 7) | b[1]))];
    p.notes = p.events.filter(([, b]) => isOn(b)).length; this.finish(next.length ? next[0][0] : t);
    if (!next.length) return;
    const own = next.filter(([, b]) => !isOff(b) || keys.has(((b[0] & 15) << 7) | b[1]));
    this.held = new Set([...held].filter((x) => keys.has(x))); this.lastEvent = own.at(-1)[0];
    this.current = { id: this.nextId++, start: own[0][0], end: own[0][0], before: this.controls.snapshot(), events: own, notes: keys.size, sound: this.sound, click: null, over: this.over?.() || null };
    this.onStart?.(this.current);
  }

  // Keep. Returns { idea, reached } or, if keys are still down, { waiting: true }
  // (the phrase is kept when it ends), or null with nothing to keep. reach: if
  // the last phrase is kept already, start its idea a phrase earlier.
  keep(t, { reach = true } = {}) {
    if (this.current) {
      if (this.held.size || this.controls.pedal) { this.current.keep = true; return { waiting: true }; }
      this.finish(this.lastEvent);
    }
    const last = this.phrases.at(-1);
    if (!last) return null;
    if (!last.idea) { last.idea = this.ideaOf(last); return { idea: last.idea, reached: false }; }
    return { idea: last.idea, reached: reach && reachBack(last.idea) };
  }
  ideaOf(phrase) { return ideaFrom(this.phrases, phrase); }
}

// ---- ideas ----------------------------------------------------------------
// { events: [[seconds, [bytes]]…], before: [bytes…], starts: [seconds…], from, to, length, sound }
// Seconds count from the start of the context. from..to is the part that's
// kept; the rest is only there so its start can be moved.

export function ideaFrom(phrases, phrase) {
  const at = phrases.indexOf(phrase);
  let first = at;
  while (first > 0 && phrases[first - 1].sound === phrase.sound && phrase.start - phrases[first - 1].start <= CONTEXT) first--;
  const used = at < 0 ? [phrase] : phrases.slice(first, at + 1);
  const zero = used[0].start;
  const r = (x) => Math.round((x - zero) * 10000) / 10000;
  const events = [];
  let controls = new Controls();
  for (const b of used[0].before) controls.take(b);
  for (const p of used) {
    // What moved between phrases (a pedal pressed early) goes in where the phrase starts.
    for (const b of p.before) if (!controls.snapshot().some((c) => c.join() === b.join())) { events.push([r(p.start), b]); controls.take(b); }
    const down = new Map();
    for (const [t, b] of p.events) {
      if (isOn(b)) down.set((b[0] & 15) << 7 | b[1], b); else if (isOff(b)) down.delete((b[0] & 15) << 7 | b[1]);
      events.push([r(t), b]);
      controls.take(b);
    }
    for (const b of down.values()) events.push([r(p.end), [0x80 | (b[0] & 15), b[1], 64]]);
  }
  // Played to a metronome, its tempo is known.
  const c = phrase.click || phrase.beats, given = phrase.click ? beatsAcross({ ...c, at: c.at - zero }, 0, r(phrase.end)).map((t) => Math.round(t * 1e4) / 1e4) : phrase.beats ? phrase.beats.beats.map(r) : null;
  // onBar: the first beat given begins a bar. The metronome said so with its accent.
  // followed: and it kept up with the player, so its own timing is meant to be heard.
  return { ...(given ? { given, onBar: true, meter: c.meter || 4 } : {}), ...(given && !phrase.click && phrase.beats.follow ? { followed: true } : {}), events, before: used[0].before, starts: used.map((p) => r(p.start)), from: r(phrase.start), to: r(phrase.end), length: r(phrase.end), sound: phrase.sound };
}

// What was played over an idea while it played back, as a track for it: every
// phrase of that one time through, on the idea's own clock.
export function trackFrom(phrases, last) {
  const { over } = last, used = phrases.filter((p) => p.over === over && !p.idea && p.sound === last.sound), events = [], r = (t) => Math.max(0, Math.round(over.at(t) * 1e4) / 1e4);
  let controls = new Controls();
  for (const b of used[0].before) controls.take(b);
  for (const p of used) {
    for (const b of p.before) if (!controls.snapshot().some((c) => c.join() === b.join())) { events.push([r(p.start), b]); controls.take(b); }
    const down = new Map();
    for (const [t, b] of p.events) { const key = ((b[0] & 15) << 7) | b[1]; if (isOn(b)) down.set(key, b); else if (isOff(b)) down.delete(key); events.push([r(t), b]); controls.take(b); }
    for (const b of down.values()) events.push([r(p.end), [0x80 | (b[0] & 15), b[1], 64]]);
  }
  return { track: { name: last.sound?.name || "Piano", events, before: used[0].before, length: Math.max(r(last.end), events.at(-1)[0]), sound: last.sound }, used };
}
// Adds it. If it goes on past the idea's end, so does the idea, unless its end was cut on purpose.
export function addTrack(idea, track) {
  const names = [ownName(idea), ...(idea.layers || []).map((l) => l.name)], name = track.name;
  for (let k = 2; names.includes(track.name); k++) track.name = `${name} ${k}`;
  (idea.layers ??= []).push(track);
  if (track.length > idea.length) { if (idea.to >= idea.length - 1e-3) idea.to = track.length; idea.length = track.length; }
}
// What the first track is called: after its sound, like any other, until it's given another name.
// (For a while it was called what the idea was.)
export const ownName = (i) => (i.track && !(i.track.startsWith(`${i.sound.name} Idea `) && /^\d+$/.test(i.track.slice(i.sound.name.length + 6))) ? i.track : i.sound.name);
// All of an idea's tracks, its own first, each to be sliced with the idea's ends.
export const tracksOf = (idea) => [{ name: ownName(idea), events: idea.events, before: idea.before, sound: idea.sound, muted: !!idea.muted, quant: idea.quant, own: true }, ...(idea.layers || []).map((l, index) => ({ ...l, index }))];

// Moves the start back one phrase. False if there's nothing earlier.
export function reachBack(idea) {
  const earlier = idea.starts.filter((s) => s < idea.from - 0.001).at(-1);
  if (earlier === undefined) return false;
  idea.from = earlier;
  return true;
}

export const onsets = (idea) => idea.events.filter(([, b]) => isOn(b)).map(([t]) => t);

// The nearest place a cut makes sense: a start goes on a note, an end goes
// where notes are let go (or at the end of everything).
export function snapStart(idea, t) {
  const c = onsets(idea).filter((o) => o < idea.to - 0.05);
  return c.length ? c.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a)) : idea.from;
}
export function snapEnd(idea, t) {
  const c = [...idea.events.filter(([, b]) => isOff(b)).map(([o]) => o), idea.length].filter((o) => o > idea.from + 0.05);
  return c.length ? c.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a)) : idea.to;
}

// The kept part, ready to play or write out: events from 0, with the pedal and
// wheels as they stood at the start, every note closed and the pedal up at the end.
export function slice(idea) {
  const { from, to } = idea, controls = new Controls(), out = [], down = new Map();
  for (const b of idea.before) controls.take(b);
  let begun = false;
  const begin = () => { if (!begun) { begun = true; for (const b of controls.snapshot()) out.push([0, b]); } };
  for (const [t, b] of idea.events) {
    if (t < from - 1e-6) { controls.take(b); continue; }
    begin();
    const key = ((b[0] & 15) << 7) | b[1];
    if (t > to + 1e-6) break;
    if (isOn(b)) { if (t > to - 1e-3) continue; down.set(key, b); } else if (isOff(b)) { if (!down.delete(key)) continue; }
    controls.take(b);
    out.push([Math.max(0, t - from), b]);
  }
  const end = Math.max(0.05, to - from);
  for (const b of down.values()) out.push([end, [0x80 | (b[0] & 15), b[1], 64]]);
  for (const b of controls.snapshot()) if (isCC(b) && b[1] >= 64 && b[1] <= 69 && b[1] !== 65 && b[1] !== 68 && b[2]) out.push([end, [b[0], b[1], 0]]);
  return { events: out, seconds: end, notes: out.filter(([, b]) => isOn(b)).length };
}

// ---- the key, roughly -----------------------------------------------------
// Krumhansl and Kessler's key profiles against how long each pitch class sounds.
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
export const noteName = (n) => `${NAMES[n % 12]}${Math.floor(n / 12) - 1}`;
const NAMES = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
export function guessKey(weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0 || weights.filter((w) => w > 0).length < 3) return null;
  const mean = (a) => a.reduce((x, y) => x + y, 0) / 12;
  const corr = (p, k) => {
    const mw = mean(weights), mp = mean(p);
    let n = 0, a = 0, b = 0;
    for (let i = 0; i < 12; i++) { const w = weights[(i + k) % 12] - mw, q = p[i] - mp; n += w * q; a += w * w; b += q * q; }
    return a && b ? n / Math.sqrt(a * b) : 0;
  };
  let best = null;
  for (let k = 0; k < 12; k++) for (const minor of [false, true]) {
    const score = corr(minor ? MINOR : MAJOR, k);
    if (!best || score > best.score) best = { score, tonic: k, minor };
  }
  return best.score < 0.5 ? null : { ...best, name: `${NAMES[best.tonic]} ${best.minor ? "minor" : "major"}` };
}
export function keyOf(idea) {
  const w = new Array(12).fill(0), down = new Map();
  for (const [t, b] of slice(idea).events) {
    if (isOn(b)) down.set(b[1], t);
    else if (isOff(b) && down.has(b[1])) { w[b[1] % 12] += Math.min(2, t - down.get(b[1])) + 0.1; down.delete(b[1]); }
  }
  return guessKey(w);
}
