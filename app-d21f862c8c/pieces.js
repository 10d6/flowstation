// Pieces on a timeline: keeping them, playing one, and writing it out. What a
// piece is, and what it sounds like, is in timeline.js.
//
// Each placed idea is rendered to audio in the background (engine/render.js) and
// played as a clip through its track's own volume. So four tracks need no more
// pianos than one, and changing the volume, or silencing a part, renders nothing.
// A clip that's changed plays on as it was until the new one is ready.
import { store } from "./dom.js";
import { midiFile, wavFile } from "./files.js";
import { clean, together, trackName } from "./piece.js";
import { audible, begin, chordClips, clipOf, clockOf, extent, fileOf, gainOf, nameOf, newPiece, ready, voicesOf, wholeOf } from "./timeline.js";
import { chordsEnd, stepOf, strikesOf, struckTogether } from "./chords.js";
import { dropPiece, loadPieces, putPiece } from "./shelf.js";

const AHEAD = 0.4, SOON = 4, isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0;
const page = () => performance.now() / 1000;

export class Pieces {
  constructor({ engine, click, ideas, say, changed, playNote, stopNotes }) {
    Object.assign(this, { engine, click, ideas, say, changed, playNote, stopNotes, history: ideas.history });
    this.list = [];           // newest first
    this.work = null;         // the one that's open
    this.playing = null;
    this.clips = new Map();   // key → its audio, for the piece that's open
    this.parts = new Map();   // part → its volume
    this.loaded = loadPieces().then((l) => { for (const p of l) { ready(p); this.history.settle(p); } this.list = [...this.list, ...l]; this.changed(); }).catch((err) => { console.error(err); this.lost(); });
  }
  lost() { this.say("This browser isn't storing projects. Save the ones you want before you close the page.", 8000); }
  has(piece) { return this.list.includes(piece); }

  // ---- keeping them ----------------------------------------------------------
  // An empty one that nothing was put in is used again.
  fresh(name) { if (!name && this.blank && !this.has(this.blank) && !this.blank.placed.length && !this.blank.aside.length && !this.blank.chords.length) return this.blank; if (!name) { const p = this.blank = newPiece(`Project ${store.get("pieceCount", 0) + 1}`, this.click.bpm, this.click.meter); this.history.settle(p); return p; } const p = newPiece(name, this.click.bpm, this.click.meter); this.history.settle(p); return p; }
  // It's kept from the first thing that's in it.
  add(piece) {
    if (this.has(piece)) return;
    if (piece === this.blank) store.set("pieceCount", store.get("pieceCount", 0) + 1);   // its number is used now
    let name = piece.name; for (let k = 2; this.list.some((p) => p.name === name); k++) name = `${piece.name} ${k}`;
    piece.name = name; if (this.list.some((p) => p.id === piece.id)) piece.id += Math.random().toString(36).slice(2, 5);
    this.list.unshift(piece);
  }
  // Something was done to it: it's stored, can be undone, and is heard. what, join: see history.js.
  // Returns how many beats everything moved along, if something was put before bar 1.
  touch(piece, what, join) {
    const by = begin(piece);
    if (!this.has(piece) && (piece.placed.length || piece.aside.length || piece.chords.length)) this.add(piece);
    this.history.note(piece, what, join);
    this.store(piece); if (piece === this.work) this.renew(by); return by;
  }
  store(piece) { if (this.has(piece)) putPiece(piece).catch((err) => { console.error(err); this.lost(); }); this.changed(); }
  remove(piece) {
    const at = this.list.indexOf(piece); if (at < 0) return;
    const drop = () => { this.list = this.list.filter((p) => p !== piece); dropPiece(piece.id).catch(console.error); this.changed(); };
    drop(); this.history.push({ what: `deleting ${piece.name}`, back: () => { this.list.splice(Math.min(at, this.list.length), 0, piece); this.store(piece); }, again: drop });
  }
  open(piece) { if (this.work === piece) return; this.close(); this.work = piece; this.renew(); }
  close() { this.stop(); this.quiet(); this.work = null; this.plan = null; this.clips.clear(); for (const g of this.parts.values()) g.disconnect(); this.parts.clear(); }

  // ---- what's to be heard ------------------------------------------------------
  // Works it out again. What's playing goes on from the same beat, with what changed.
  // by: beats everything moved along by, and the playhead with it.
  renew(by = 0) {
    const piece = this.work; if (!piece) return;
    const p = this.playing, clock = clockOf(piece), clips = [...piece.placed.map((i) => clipOf(i, piece, clock)), ...chordClips(piece, clock)], span = extent(piece), raw = p && this.plan.clock.beat(this.engine.ctx.currentTime - p.base), counting = p && raw < p.passes[0].from - 0.01, was = p && (counting ? raw : this.beat) + by; if (p && by) { p.started += by; for (const x of p.trail) x.by = (x.by || 0) + by; } if (this.waiting) this.waiting.from += by;
    this.plan = { clock, clips, from: span?.[0] ?? 0, to: Math.max(span?.[1] ?? 0, chordsEnd(piece)), notes: clips.flatMap((c) => c.events.map(([t, b]) => [c.start + t, b, c.part])).sort((a, b) => a[0] - b[0]) };
    const want = new Set(clips.map((c) => c.key)); for (const k of this.clips.keys()) if (!want.has(k)) this.clips.delete(k);
    this.levels(); this.render();
    if (!p) return;
    if (!clips.length && !p.record && !p.open) return this.stop();
    const r = piece.region?.on ? piece.region : null, q = r && was >= r.to ? r.from : was, now = this.engine.ctx.currentTime;
    // Everything before the change is a stretch of its own, for placing what was played over it.
    p.base = now - clock.at(q); p.region = r; for (const x of p.passes.splice(1)) for (const s of x.on.values()) this.fade(s, now); p.passes[0].base = p.base; if (counting) { p.passes[0].from += by; p.click += by; p.clickBase = p.base; this.mark(p, p.base, p.passes[0].from); } else { p.passes[0].from = q; this.mark(p, p.base, q); this.pointers(p, q); } this.sound();
  }
  // Every part's own volume. It moves smoothly, and at once.
  levels() {
    const piece = this.work, c = this.engine.ctx; if (!piece || !c || !this.engine.out) return;
    for (const part of voicesOf(piece)) {
      let g = this.parts.get(part.id); const to = audible(piece, part) ? gainOf(part) : 0;
      if (!g) { g = new GainNode(c, { gain: to }); g.connect(this.engine.out); this.parts.set(part.id, g); } else g.gain.setTargetAtTime(to, c.currentTime, 0.02);
    }
    this.engine.relevel();
  }
  // One at a time, whatever's needed soonest first.
  async render() {
    if (this.rendering || !this.engine.running) return;
    this.rendering = true; this.engine.hold(true);
    try {
      for (;;) {
        const at = this.playing ? this.engine.ctx.currentTime - this.playing.base : -Infinity, next = this.plan?.clips.filter((c) => !this.clips.has(c.key)).sort((a, b) => (a.start + a.seconds < at) - (b.start + b.seconds < at) || a.start - b.start)[0];
        if (!next) break;
        const s = await this.engine.render({ events: next.events, seconds: next.seconds }, next.sound.patch), work = this.plan?.clips.some((c) => c.key === next.key);
        if (work) { const b = new AudioBuffer({ length: Math.max(1, s.left.length), numberOfChannels: 2, sampleRate: s.sampleRate }); b.copyToChannel(s.left, 0); b.copyToChannel(s.right, 1); this.clips.set(next.key, b); this.sound(); }
      }
    } catch (err) { console.error(err); this.say(`That part couldn't be made ready. ${err.message}`, 6000); this.failed = true; } finally { this.rendering = false; this.engine.hold(false); this.changed(); }
  }
  // Is what comes in the next few seconds from here ready?
  ready(q) { const t = this.plan.clock.at(q); return this.plan.clips.every((c) => this.clips.has(c.key) || c.start > t + SOON || c.start + c.seconds < t); }

  // ---- playing ------------------------------------------------------------------
  // To try a chord: until: a beat to stop at, chord: one that isn't on the piece, heard instead of what's there. It's played
  // on the player's own piano, borrowed, so there's nothing to wait for.
  // from: a beat. It starts as soon as what's there is ready. count: to record, with that many beats counted in first;
  // then it goes on past the end, until it's stopped. With nothing on the tracks it does that too, to hear the metronome.
  play(from, { count = null, until = null, chord = null } = {}) {
    const piece = this.work, plan = this.plan, e = this.engine; const record = count !== null; if (!piece || !plan || !e.running) return false;
    this.stop(true); this.ideas.stop(); this.quiet();
    if (this.click.running) this.click.stop();
    const r = piece.region?.on && until === null ? piece.region : null;
    if (r && (from < r.from || from >= r.to - 0.01)) from = r.from; else if (!record && until === null && plan.clips.length && from >= plan.to - 0.01) from = Math.min(0, plan.from);
    this.failed = false; this.waiting = { from, count, record, until, chord }; this.render(); this.begin(); this.changed(); return true;
  }
  begin() {
    const w = this.waiting; if (!w || this.playing) return;
    if (!this.ready(w.from) && !this.failed) return;
    const on = w.chord && this.work.chordTrack.sound?.patch;   // what it's tried on
    if (on && !this.engine.has(on)) { if (!w.asked) { w.asked = true; this.engine.bring(on).then(() => this.begin(), (err) => { console.error(err); if (this.waiting === w) { this.waiting = null; this.say(`That chord can't be heard. ${err.message}`, 6000); this.changed(); } }); } return; }
    this.waiting = null;
    const c = this.engine.ctx, piece = this.work, clock = this.plan.clock, base = c.currentTime + 0.06 - clock.at(w.from - (w.count || 0)), p = (this.playing = { piece, record: w.record, open: !this.plan.clips.length, count: w.count || 0, started: w.from, until: w.until, chord: w.chord, base, region: piece.region?.on && w.until === null ? piece.region : null, passes: [{ base, from: w.from, on: new Map() }], trail: [], off: page() - c.currentTime });
    this.mark(p, base, w.from); this.pointers(p, w.from); if (w.count) p.click = Math.ceil(w.from - w.count - 0.02); this.sound(); if (w.record) this.begun?.(p);
    if (w.chord) { const c = w.chord; p.without = new Set(piece.chords.filter((x) => x.at < c.at + c.length && x.at + x.length > c.at).map((x) => x.id)); p.live = strikesOf(c, stepOf(piece.chordTrack.every, piece.meter)); p.down = new Set(); if (piece.chordTrack.sound) this.engine.borrow(struckTogether(piece.chordTrack.sound).patch, () => gainOf(piece.chordTrack)); this.sound(); }
    this.engine.ticking("pieces", () => this.tick()); this.changed();
  }
  // Which beat was heard when, for what's played over it. (Only the last many times round.)
  mark(p, base, from) { const t = this.engine.ctx.currentTime; if (p.trail.length) p.trail.at(-1).until = Math.min(p.trail.at(-1).until, base + this.plan.clock.at(from)); p.trail.push({ base, from, clock: this.plan.clock, until: Infinity, t }); if (p.trail.length > 500) p.trail.shift(); }
  pointers(p, q) {
    const t = this.plan.clock.at(q); p.note = this.plan.notes.findIndex((n) => n[0] >= t - 0.005); if (p.note < 0) p.note = this.plan.notes.length;
    p.click = Math.ceil(q - 0.02); p.clickBase = p.base;
  }
  get late() { return this.engine.ctx?.outputLatency || 0; }
  // The beat that's being heard. Before it's begun, where it will.
  get beat() { const p = this.playing; if (!p) return this.waiting?.from ?? 0; return Math.max(p.passes[0].from, this.plan.clock.beat(this.engine.ctx.currentTime - p.base)); }
  // Beats left of the count-in, or 0.
  get counting() { const p = this.playing; return p?.record && p.count ? Math.max(0, Math.ceil(p.passes[0].from - this.plan.clock.beat(this.engine.ctx.currentTime - this.late - p.base) - 0.02)) : 0; }
  // The beat that was heard at a time on the page's clock.
  beatAt(t) { const p = this.playing; return this.plan.clock.beat(t - p.off - this.late - p.base); }
  timeOf(q) { const p = this.playing; return p.base + this.plan.clock.at(q) + p.off + this.late; }
  // Starts what should be sounding and isn't, and lets go of what shouldn't.
  sound() {
    if (this.waiting) this.begin();
    const p = this.playing, c = this.engine.ctx; if (!p) return;
    const now = c.currentTime, { clips, clock } = this.plan, end = p.region ? clock.at(p.region.to) : Infinity;
    for (const pass of p.passes) {
      const start = clock.at(pass.from), wanted = new Map(clips.map((x) => [x.id, x]));
      for (const [id, s] of pass.on) if (!wanted.has(id)) { this.fade(s, now); pass.on.delete(id); }
      for (const x of clips) {
        const at = pass.base + x.start, had = pass.on.get(x.id), buffer = this.clips.get(x.key), out = this.parts.get(x.part);
        if (!buffer || !out || p.without?.has(x.id) || (had && had.key === x.key && had.part === x.part && Math.abs(had.at - at) < 0.002)) continue;
        // Nothing of it in this time round.
        if (x.start >= end - 0.005 || x.start + x.seconds <= start + 0.005 || at + buffer.duration <= now) { if (had) { this.fade(had, now); pass.on.delete(x.id); } continue; }
        if (had) this.fade(had, now);
        const when = Math.max(now + 0.005, at, pass.base + start), skip = when - at, s = new AudioBufferSourceNode(c, { buffer }), g = new GainNode(c, { gain: skip > 0.001 ? 0 : 1 });
        if (skip > 0.001) { g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(1, when + 0.015); }
        s.connect(g).connect(out); s.start(when, Math.max(0, skip));
        // What ends within the loop rings on into the next time round; what goes past it is let go of.
        if (x.start + x.seconds > end + 0.06) { const stop = pass.base + end; if (stop > when) { g.gain.setValueAtTime(1, Math.max(when + 0.016, stop)); g.gain.linearRampToValueAtTime(0, Math.max(when + 0.016, stop) + 0.05); s.stop(stop + 0.12); } }
        const mine = { s, g, at, key: x.key, part: x.part }; s.onended = () => { g.disconnect(); this.live.delete(mine); }; this.live.add(mine); pass.on.set(x.id, mine);
      }
    }
  }
  live = new Set();
  fade({ s, g }, now) { try { g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0, now, 0.012); s.stop(now + 0.08); } catch { /* it had ended */ } }
  // Lets go of everything, what's still ringing too.
  quiet() { const t = this.engine.ctx?.currentTime || 0; for (const s of this.live) this.fade(s, t); this.live.clear(); }
  tick() {
    const p = this.playing; if (!p) return;
    const c = this.engine.ctx, now = c.currentTime, { clock, notes } = this.plan;
    // The page's clock and the sound's, side by side: the sound's moves in small steps.
    p.off += (page() - now - p.off) * 0.02;
    if (p.region) {
      const end = clock.at(p.region.to), long = end - clock.at(p.region.from);
      if (long > 0.05) {
        if (p.passes.length < 2 && now > p.base + end - AHEAD) { const base = p.base + long; p.passes.push({ base, from: p.region.from, on: new Map() }); this.mark(p, base, p.region.from); this.sound(); }
        if (now >= p.base + end) { this.round?.(p); p.passes.shift(); if (!p.passes.length) { const base = p.base + long * Math.max(1, Math.floor((now - p.base - end) / long) + 1); p.passes.push({ base, from: p.region.from, on: new Map() }); this.sound(); } p.base = p.passes[0].base; p.note = notes.findIndex((n) => n[0] >= clock.at(p.region.from) - 0.005); if (p.note < 0) p.note = notes.length; }
      }
    }
    // The world sees a note as it's heard.
    for (; p.live?.length && clock.at(p.live[0][0]) <= now - p.base + 0.005; ) { const [, b] = p.live.shift(); this.engine.midi(b); this.playNote(b); if (isOn(b)) p.down.add(b[1]); else p.down.delete(b[1]); }
    const t = now - p.base - this.late, silent = new Set(voicesOf(p.piece).filter((x) => !audible(p.piece, x)).map((x) => x.id));
    for (; p.note < notes.length && notes[p.note][0] <= t; p.note++) { const [at, b, part] = notes[p.note]; if ((!silent.has(part) || !isOn(b)) && at > t - 0.3) this.playNote(b); }
    for (let k = 0; k < 64; k++) {
      if (p.region && p.click >= p.region.to - 0.01) { p.clickBase += clock.at(p.region.to) - clock.at(p.region.from); p.click = Math.ceil(p.region.from - 0.01); }
      const at = p.clickBase + clock.at(p.click); if (at > now + 0.08) break;
      if ((this.ideas.clicking || (p.record && p.click < p.started - 0.01 && at < p.base + clock.at(p.started) - 0.01)) && at > now - 0.05) this.click.hit(at - now, ((p.click % p.piece.meter) + p.piece.meter) % p.piece.meter === 0);
      p.click++;
    }
    if (p.until !== null && now - p.base >= clock.at(p.until)) return this.stop();
    if (p.until === null && !p.region && !p.record && !p.open && now - p.base >= clock.at(this.plan.to) + 0.05) this.stop(false, true);
  }
  // ended: it ran out, and its last notes ring.
  stop(quiet = false, ended = false) {
    const w = this.waiting; this.waiting = null; if (w?.record) this.recorded?.(null);
    const p = this.playing; if (!p) { if (!quiet) this.changed(); return; }
    this.playing = null; if (p.live) { for (const n of p.down) this.engine.midi([0x80, n, 64]); this.engine.giveBack(); } this.engine.ticking("pieces", null);
    if (!ended) this.quiet();
    this.stopNotes(); if (p.record) this.recorded?.(p); if (!quiet) this.changed();
  }

  // When the piece's beats were heard while something was played over it, on the page's clock:
  // { at, beats }, from the bar it began in. Going round, they go on counting.
  beatsDuring(p, from, to) {
    const shift = p.off + this.late, l = p.trail.map((x) => ({ ...x, base: x.base + shift, until: x.until + shift })), k = Math.max(0, l.findLastIndex((x) => x.base + x.clock.at(x.from) <= from + 0.1)), m = p.piece.meter, first = l[k];
    const at = Math.floor((first.clock.beat(from - first.base) + 0.2) / m) * m, beats = [];
    for (let i = k; i < l.length; i++) {
      const x = l[i]; if (i > k && x.base + x.clock.at(x.from) > to) break;
      for (let q = i === k ? at : Math.ceil(x.from - 0.01); ; q++) { const t = x.base + x.clock.at(q); if (t >= x.until - 0.02 || t > to + 4) break; beats.push(t); }
    }
    while (beats.length < 3) beats.push(beats.length > 1 ? 2 * beats.at(-1) - beats.at(-2) : (beats[0] ?? from) + 60 / 90);
    return { at: at + (first.by || 0), beats };
  }

  // ---- writing it out ---------------------------------------------------------------
  async save(piece) {
    try { if (!(await this.ideas.folder.ready())) return this.ideas.nowhere(); this.ideas.wrote(piece, await this.ideas.folder.write(clean(piece.name), piece.id, [this.own(piece)])); this.store(piece); return true; } catch (err) { return this.ideas.unsaved(err); }
  }
  own(piece) { return ["piece.json", new TextEncoder().encode(JSON.stringify(fileOf(piece)) + "\n")]; }
  // what: { mix, tracks, midi }. All from bar 1, so they line up.
  async export(piece, what) {
    try {
      const all = wholeOf(piece); if (!all) { this.say("There's nothing on the tracks yet"); return false; }
      if (!(await this.ideas.folder.ready())) return this.ideas.nowhere();
      const n = clean(piece.name), files = [this.own(piece)], mix = [];
      for (const [i, x] of all.parts.entries()) {
        const own = nameOf(piece, x.part), name = trackName(n, i, own), on = audible(piece, x.part);
        if (what.midi) files.push([`${name}.mid`, midiFile({ events: x.events, seconds: all.seconds, beats: all.beats }, name)]);
        if (!(what.tracks || (what.mix && on))) continue;
        this.say(`Exporting ${own}…`, 600000);
        const done = []; for (const c of x.clips) done.push({ c, s: await this.engine.render({ events: c.events, seconds: c.seconds }, c.sound.patch) });
        const rate = done[0].s.sampleRate, place = (c) => Math.max(0, Math.round((c.start - all.start) * rate)), long = Math.max(...done.map(({ c, s }) => place(c) + s.left.length)), left = new Float32Array(long), right = new Float32Array(long), g = gainOf(x.part);
        for (const { c, s } of done) { const o = place(c); for (let k = 0; k < s.left.length; k++) { left[o + k] += s.left[k] * g; right[o + k] += s.right[k] * g; } }
        const sound = together([{ left, right, sampleRate: rate }, { left: new Float32Array(1), right: new Float32Array(1), sampleRate: rate }]);
        if (what.tracks) files.push([`${name}.wav`, wavFile(sound.left, sound.right, rate)]);
        if (what.mix && on) mix.push({ left, right, sampleRate: rate });
      }
      if (mix.length) { const s = together(mix.length > 1 ? mix : [mix[0], { left: new Float32Array(1), right: new Float32Array(1), sampleRate: mix[0].sampleRate }]); files.push([`${n}.wav`, wavFile(s.left, s.right, s.sampleRate)]); }
      return this.ideas.wrote(piece, await this.ideas.folder.write(n, piece.id, files), "Exported");
    } catch (err) { return this.ideas.unsaved(err); }
  }
}
