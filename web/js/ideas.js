// Hearing an idea, reading its tempo, and opening files. Also the ideas from before scratch, and looped pieces
// from before there were tracks: they stay stored as they are, and a looped one is opened as a copy (openLooped in main.js).
import { store } from "./dom.js";
import { gridOf, played } from "./quantize.js";
import { History } from "./history.js";
import { slice, tracksOf } from "./phrases.js";
import { readZip } from "./files.js";
import { openFiles } from "./piece.js";
import { between, givenTempo, steadyBeats } from "./tempo.js";
import { isPiece } from "./loop.js";
import { loadIdeas, putIdea, dropIdea } from "./shelf.js";
import { Folder } from "./folder.js";

const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0, isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2]);

export const NOT_THERE = "No folder chosen. Chrome won't open Desktop or Downloads themselves: pick a folder inside one, or use Downloads in Setup.";

// One piano shared by several tracks: a key or pedal stays down until every
// track that holds it has let go.
class Voice {
  constructor(send) { this.send = send; this.keys = new Map(); this.pedals = new Map(); }
  take(b, who) {
    const n = b[1];
    if (isOn(b)) { const s = this.keys.get(n) || new Set(); s.add(who); this.keys.set(n, s); this.send(b); }
    else if (isOff(b)) { const s = this.keys.get(n); if (s) { s.delete(who); if (s.size) return; this.keys.delete(n); } this.send(b); }
    else if ((b[0] & 0xf0) === 0xb0 && n >= 64 && n <= 67) { const m = this.pedals.get(n) || new Map(); m.set(who, b[2]); this.pedals.set(n, m); this.send([b[0], n, Math.max(...m.values())]); }
    else this.send(b);
  }
  quiet() { for (const n of this.keys.keys()) this.send([0x80, n, 64]); for (const c of [64, 66, 67]) this.send([0xb0, c, 0]); this.keys.clear(); this.pedals.clear(); }
}

export class Ideas {
  constructor({ engine, click, say, changed, playNote, stopNotes }) {
    Object.assign(this, { engine, click, say, changed, playNote, stopNotes });
    this.list = [];           // newest first
    this.playing = null;
    this.history = new History();
    this.input = store.get("inputQuantize", null);   // how what's played next is quantized, or null
    this.clicking = store.get("clicking", false);   // the metronome, over playback
    this.folder = new Folder();
    this.tempos = new WeakMap();   // idea → { key, tempo }, as last worked out
    this.loaded = loadIdeas().then((l) => { for (const i of l) { if (isPiece(i)) i.piece = true; this.history.settle(i); } this.list = [...this.list, ...l]; this.changed(); }).catch((err) => { console.error(err); this.lost(); });
  }
  lost() { this.say("This browser isn't storing ideas. Save the ones you want before you close the page.", 8000); }

  has(idea) { return this.list.includes(idea); }
  // One that was opened from a file. about: its name, and when it's from.
  add(idea, about) {
    if (this.has(idea)) return;
    Object.assign(idea, { id: `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, created: Date.now(), saved: 0, steady: false, ...about });
    this.list.unshift(idea);
    this.history.settle(idea);
    this.touch(idea);
  }
  // Something was done to it: it's stored, and can be undone. what: in words. join: see history.js.
  touch(idea, what, join) {
    if (this.has(idea)) this.history.note(idea, what, join);
    this.store(idea);
  }
  setClicking(on) { this.clicking = on; store.set("clicking", on); if (!on && this.click.running) this.click.stop(); }
  setInput(q) { this.input = q; store.set("inputQuantize", q); }
  undo() { return this.step("undo"); }
  redo() { return this.step("redo"); }
  step(way) {
    const s = this.history[way]();
    if (s?.idea) this.store(s.idea);
    return s;
  }
  store(idea) { if (this.has(idea)) putIdea(idea).catch((err) => { console.error(err); this.lost(); }); this.changed(); }
  remove(idea) {
    if (this.playing?.idea === idea) this.stop();
    const at = this.list.indexOf(idea), drop = () => { if (this.playing?.idea === idea) this.stop(); this.list = this.list.filter((i) => i !== idea); dropIdea(idea.id).catch(console.error); this.changed(); };
    drop();
    if (at >= 0) this.history.push({ what: `deleting ${idea.name}`, back: () => { this.list.splice(Math.min(at, this.list.length), 0, idea); this.store(idea); }, again: drop });
  }

  // ---- tempo ---------------------------------------------------------------
  // The tempo of the kept part, in its own seconds; null if there's no telling.
  // Worked out in a worker, once for each place the ends are put. If a
  // metronome was running, or a file said, there's nothing to work out.
  tempoKey(idea) { return `${idea.from} ${idea.to} ${idea.times || 1} ${idea.onBar ? idea.meter || 4 : ""}`; }
  async tempo(idea) {
    const key = this.tempoKey(idea), had = this.tempos.get(idea);
    if (had?.key === key) return had.tempo;
    if (idea.given) { const tempo = givenTempo(idea.given, idea.from, idea.to, idea.times || 1, idea.onBar ? idea.meter || 4 : 0); this.tempos.set(idea, { key, tempo }); return tempo; }
    this.reader ??= new Worker(new URL("./tempo-worker.js", import.meta.url), { type: "module" });
    const w = this.reader, id = (this.asked = (this.asked || 0) + 1);
    clearTimeout(this.resting);
    const tempo = await new Promise((resolve) => {
      const done = (t) => { w.removeEventListener("message", heard); w.removeEventListener("error", broke); resolve(t); };
      const heard = ({ data }) => { if (data.id === id) done(data.tempo); }, broke = (e) => { console.error(e.message || "The tempo worker stopped"); done(null); };
      w.addEventListener("message", heard); w.addEventListener("error", broke);
      w.postMessage({ id, events: slice(idea).events, times: idea.times || 1 });
    });
    this.resting = setTimeout(() => { this.reader?.terminate(); this.reader = null; }, 5000);
    this.tempos.set(idea, { key, tempo });
    return tempo;
  }
  known(idea) { const had = this.tempos.get(idea); return had?.key === this.tempoKey(idea) ? had.tempo : null; }

  // ---- playing back --------------------------------------------------------
  // Through the player's own piano, borrowed for as long as it lasts, so it starts at once and
  // nothing is rendered. It stops where the idea ends (or, from beyond that, at the end of what was played).
  // What's heard from one point to another, as { events, seconds, beats, back }.
  // back(t) says where in the idea, as it was played, that moment is.
  heard(idea, from, to) {
    const tempo = this.known(idea), z = from - idea.from;
    // Every track that's to be heard, as one list that says whose each event is.
    const grid = gridOf(idea, tempo), on = tracksOf(idea).map((t, who) => ({ ...played(t, grid), who })).filter((t) => !t.muted), part = { seconds: Math.max(0.05, to - from), events: on.flatMap((t) => slice({ ...t, from, to }).events.map(([at, b]) => [at, b, t.who])).sort((a, b) => a[0] - b[0]) };
    if (!tempo || !idea.steady) return { ...part, beats: (tempo?.beats || []).map((t) => t - z), back: (t) => from + t };
    // Held steady, it's the same notes at other times; the playhead still follows them as they were played.
    const s = steadyBeats(tempo), move = between(tempo.beats, s), off = between(s, tempo.beats), zero = move(z);
    return { ...part, events: part.events.map(([t, b, w]) => [Math.max(0, move(z + t) - zero), b, w]), seconds: move(z + part.seconds) - zero, beats: s.map((t) => t - zero), back: (t) => idea.from + off(zero + t) };
  }
  // On an instrument that isn't here yet, it begins as soon as that is, unless something else was asked for.
  // level(): how loud, if it's to be heard as it would be on a track.
  play(idea, from, level) {
    this.stop(true);
    if (!this.engine.has(idea.sound.patch)) {
      const w = (this.waiting = { idea }); this.engine.bring(idea.sound.patch).then(() => { if (this.waiting === w) this.play(idea, from, level); }, (err) => { console.error(err); if (this.waiting === w) { this.waiting = null; this.say(`${idea.name} can't be heard. ${err.message}`, 6000); } });
      return;
    }
    from ??= idea.from;
    const to = from < idea.to - 0.02 ? idea.to : idea.length; if (from >= to - 0.02) from = idea.from;
    const h = this.heard(idea, from, to); this.engine.borrow(idea.sound.patch, level);
    this.playing = { idea, from, ...h, at: 0, beat: Math.max(0, h.beats.findIndex((t) => t >= -0.01)), t0: performance.now() / 1000 + 0.02, voice: new Voice((b) => this.engine.midi(b)) };
    if (h.beats.length && h.beats.at(-1) < 0) this.playing.beat = h.beats.length;
    this.engine.ticking("ideas", () => this.tick());
    this.changed();
  }
  tick() {
    const p = this.playing; if (!p) return;
    const t = performance.now() / 1000 - p.t0;
    for (; p.at < p.events.length && p.events[p.at][0] <= t; p.at++) { const [, b, who] = p.events[p.at]; p.voice.take(b, who); this.playNote(b); }
    for (; p.beat < p.beats.length && p.beats[p.beat] <= Math.min(t + 0.06, p.seconds); p.beat++) if (this.clicking) this.click.hit(p.beats[p.beat] - t, p.beat % (p.idea.meter || 4) === 0);
    if (t >= p.seconds) this.stop();
  }
  stop(quiet = false) {
    this.waiting = null; const p = this.playing; if (!p) return;
    this.playing = null; this.engine.ticking("ideas", null); p.voice.quiet();
    this.stopNotes(); this.engine.giveBack();
    if (!quiet) this.changed();
  }

  // ---- saving (pieces.js does it) -------------------------------------------
  wrote(piece, where, how = "Saved") { if (how === "Saved") piece.saved = Date.now(); this.say(where ? `${how} to ${where}` : `${how} to your downloads, as a zip`, 4000); return true; }
  nowhere() { this.say("No folder chosen. Choose one in Setup, or use Downloads.", 7000); return false; }
  async unsaved(err) {
    console.error(err);
    if (err.name === "NotFoundError") { await this.folder.forget(); this.say("That folder is gone. Try again to choose another.", 6000); } else this.say(`Couldn't save it. ${err.message}`, 6000);
    return false;
  }

  // ---- opening -------------------------------------------------------------
  // files: [[path, bytes]…]. Returns { pieces, looped, ideas }: looped ones are still to be put on tracks, and
  // ideas are on the list now. null if there was nothing, and it's been said.
  // have(id): one that's kept somewhere else, if it is.
  async open(files, { sound, have = () => null }) {
    try {
      const all = [];
      for (const [path, bytes] of files) if (/\.zip$/i.test(path)) all.push(...await readZip(bytes)); else all.push([path, bytes]);
      const { ideas, versions, pieces, asIdea } = openFiles(all, sound), fresh = [...ideas.filter((i) => !i.piece), ...versions.map(asIdea)], looped = ideas.filter((i) => i.piece), out = [];
      if (!fresh.length && !looped.length && !pieces.length) { this.say("Nothing to open there. It takes a project's folder or zip, or MIDI files.", 7000); return null; }
      for (const idea of fresh) {
        // Already here and the same? Then that's the one. If it differs, both are kept.
        const here = idea.id && (this.list.find((i) => i.id === idea.id) || have(idea.id));
        if (here && JSON.stringify([here.events, here.layers || []]) === JSON.stringify([idea.events, idea.layers || []])) { out.push(here); continue; }
        const { name, created } = idea; let k = name;
        for (let n = 2; this.list.some((i) => i.name === k); n++) k = `${name} ${n}`;
        this.add(idea, { name: k, created: created || Date.now(), steady: idea.steady }); out.push(idea);
      }
      return { pieces, looped, ideas: out };
    } catch (err) { console.error(err); this.say(`Couldn't open it. ${err.message}`, 7000); return null; }
  }
}
