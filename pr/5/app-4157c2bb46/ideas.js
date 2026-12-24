// Kept ideas: the shelf they're on, playing one back, saving it and opening it again.
import { store } from "./dom.js";
import { slice, tracksOf } from "./phrases.js";
import { readZip, wavFile } from "./files.js";
import { clean, filesOf, openFiles, together, trackName } from "./piece.js";
import { between, givenTempo, onBeats, steadyBeats } from "./tempo.js";
import { loadIdeas, putIdea, dropIdea } from "./shelf.js";
import { Folder } from "./folder.js";

const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0, isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2]);

export const NOT_THERE = "No folder chosen. Chrome won't open Desktop or Downloads themselves: pick a folder inside one, or use Downloads in Setup.";

// What's stored: not a file that was brought in to compare, nor what's being heard.
const lean = ({ file, hearing, ...idea }) => idea;

// One piano shared by several tracks: a key or pedal stays down until every
// track that holds it has let go.
export class Voice {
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
    this.clicking = store.get("clicking", false);   // the metronome, over playback
    this.folder = new Folder();
    this.tempos = new WeakMap();   // idea → { key, tempo }, as last worked out
    this.loaded = loadIdeas().then((l) => { this.list = [...this.list, ...l]; this.changed(); }).catch((err) => { console.error(err); this.lost(); });
  }
  lost() { this.say("This browser isn't storing ideas. Save the ones you want before you close the page.", 8000); }

  has(idea) { return this.list.includes(idea); }
  add(idea, about = {}) {
    if (this.has(idea)) return;
    const n = store.get("count", 0) + (about.name ? 0 : 1), again = about.name ? Math.random().toString(36).slice(2, 6) : "";
    store.set("count", n);
    Object.assign(idea, { id: `i${Date.now().toString(36)}${n}${again}`, name: `Idea ${n}`, created: Date.now(), saved: 0, steady: store.get("holdTempo", false), ...about });
    this.list.unshift(idea);
    this.touch(idea);
  }
  touch(idea) { if (this.has(idea)) putIdea(lean(idea)).catch((err) => { console.error(err); this.lost(); }); this.changed(); }
  remove(idea) {
    if (this.playing?.idea === idea) this.stop();
    this.list = this.list.filter((i) => i !== idea);
    dropIdea(idea.id).catch(console.error);
    this.changed();
  }

  // ---- tempo ---------------------------------------------------------------
  // The tempo of the kept part, in its own seconds; null if there's no telling.
  // Worked out in a worker, once for each place the ends are put. If a
  // metronome was running, or a file said, there's nothing to work out.
  tempoKey(idea) { return `${idea.from} ${idea.to} ${idea.times || 1}`; }
  async tempo(idea) {
    const key = this.tempoKey(idea), had = this.tempos.get(idea);
    if (had?.key === key) return had.tempo;
    if (idea.given) { const tempo = givenTempo(idea.given, idea.from, idea.to, idea.times || 1); this.tempos.set(idea, { key, tempo }); return tempo; }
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
  // Through a piano of its own, from any point, so it starts at once and
  // nothing is rendered. It stops where the idea ends (or, from beyond that, at
  // the end of what was played). Until that piano is ready the player's own is lent.
  // Not while something plays: it stops the audio thread for a moment.
  prepare(idea) { if (!this.playing && this.engine.running) this.engine.second(this.sounds(idea).map((s) => s.patch)); }
  // The different sounds in an idea, its own first.
  sounds(idea) { const seen = new Map(); for (const t of tracksOf(idea)) { const k = JSON.stringify(t.sound.patch); if (!seen.has(k)) seen.set(k, { key: k, ...t.sound }); } return [...seen.values()]; }
  // What's heard from one point to another, as { events, seconds, beats, back }.
  // back(t) says where in the idea, as it was played, that moment is.
  heard(idea, from, to) {
    const tempo = this.known(idea), z = from - idea.from, v = idea.hearing === "file" ? idea.file : null;
    if (v) {
      // The same place in the file: by beats if both have them, else by time from the first note.
      const own = tempo && v.beats?.length > 2 ? { a: tempo.beats, b: v.beats } : null, n = own && Math.min(own.a.length, own.b.length), lag = v.first - Math.max(0, (idea.events.find(([t, b]) => t >= idea.from - 1e-6 && isOn(b))?.[0] ?? idea.from) - idea.from);
      const on = own ? between(own.a.slice(0, n), own.b.slice(0, n)) : (t) => t + lag, off = own ? between(own.b.slice(0, n), own.a.slice(0, n)) : (t) => t - lag, zero = Math.max(0, Math.min(v.length - 0.05, on(z)));
      const part = slice({ events: v.events, before: [], from: zero, to: v.length });
      return { ...part, beats: (v.beats || []).map((t) => t - zero), back: (t) => idea.from + off(zero + t) };
    }
    // Every track that's to be heard, as one list that says whose each event is.
    const on = tracksOf(idea).map((t, who) => ({ ...t, who })).filter((t) => !t.muted), part = { seconds: Math.max(0.05, to - from), events: on.flatMap((t) => slice({ ...t, from, to }).events.map(([at, b]) => [at, b, t.who])).sort((a, b) => a[0] - b[0]) };
    if (!tempo || !idea.steady) return { ...part, beats: (tempo?.beats || []).map((t) => t - z), back: (t) => from + t };
    // Held steady, it's the same notes at other times; the playhead still follows them as they were played.
    const s = steadyBeats(tempo), move = between(tempo.beats, s), off = between(s, tempo.beats), zero = move(z);
    return { ...part, events: part.events.map(([t, b, w]) => [Math.max(0, move(z + t) - zero), b, w]), seconds: move(z + part.seconds) - zero, beats: s.map((t) => t - zero), back: (t) => idea.from + off(zero + t) };
  }
  play(idea, from = idea.from) {
    this.stop(true);
    const to = from < idea.to - 0.02 ? idea.to : idea.length;
    if (from >= to - 0.02) from = idea.from;
    const h = this.heard(idea, from, to), e = this.engine, sounds = this.sounds(idea), pianos = (e.others || []).slice(0, sounds.length);
    // Tracks with the same sound share a piano. With no piano to spare, the player's own is lent.
    if (!pianos.length) { e.borrow(idea.sound.patch); pianos.push({ midi: (b) => e.midi(b) }); } else pianos.forEach((p, i) => p.use(sounds[i].patch));
    const whose = tracksOf(idea).map((t) => Math.min(pianos.length - 1, sounds.findIndex((s) => s.key === JSON.stringify(t.sound.patch))));
    this.playing = { idea, from, ...h, at: 0, beat: Math.max(0, h.beats.findIndex((t) => t >= -0.01)), t0: performance.now() / 1000 + 0.02, voices: pianos.map((p) => new Voice(p.midi)), whose, lent: !e.others?.length };
    if (h.beats.length && h.beats.at(-1) < 0) this.playing.beat = h.beats.length;
    e.ticking("ideas", () => this.tick());
    this.changed();
  }
  get time() { const p = this.playing; return p ? p.back(Math.max(0, performance.now() / 1000 - p.t0)) : 0; }
  tick() {
    const p = this.playing;
    if (!p) return;
    const t = performance.now() / 1000 - p.t0;
    for (; p.at < p.events.length && p.events[p.at][0] <= t; p.at++) {
      const [, b, who = 0] = p.events[p.at];
      p.voices[p.whose[who] ?? 0].take(b, who); this.playNote(b);
    }
    for (; p.beat < p.beats.length && p.beats[p.beat] <= Math.min(t + 0.06, p.seconds); p.beat++) if (this.clicking) this.click.hit(p.beats[p.beat] - t, p.beat % (p.idea.meter || 4) === 0);
    if (t >= p.seconds) this.stop(false, true);
  }
  // ended: it ran out, rather than being stopped.
  stop(quiet, ended = false) {
    const p = this.playing;
    if (!p) return;
    this.playing = null; this.ended = ended;
    this.engine.ticking("ideas", null);
    for (const v of p.voices) v.quiet();
    this.stopNotes();
    if (p.lent) this.engine.giveBack();
    if (!quiet) this.changed();
  }

  // ---- saving --------------------------------------------------------------
  // A folder of its own (piece.js): the MIDI as played and held steady, the
  // audio as it's being heard, and piece.json to open it here again.
  async save(idea) {
    try {
      if (!(await this.folder.ready())) { this.say(NOT_THERE, 8000); return false; }
      this.say("Saving…", 20000);
      const tempo = await this.tempo(idea), steady = !!(tempo && idea.steady), n = clean(idea.name), as = steady ? ` steady ${tempo.bpm} BPM` : "", all = tracksOf(idea), done = [];
      // Each track through a piano of its own, then together: what's silenced here is left out of that.
      for (const t of all) { const part = slice({ ...t, from: idea.from, to: idea.to }); done.push(await this.engine.render(tempo ? onBeats(part, tempo, steady) : part, t.sound.patch)); }
      const wav = (s) => wavFile(s.left, s.right, s.sampleRate), files = filesOf(idea, tempo);
      if (all.length > 1) all.forEach((t, i) => files.push([`${trackName(n, i, t.name)}${as}.wav`, wav(done[i])]));
      files.push([`${n}${as}.wav`, wav(together(done.filter((_, i) => !all[i].muted)))]);
      const where = await this.folder.write(n, idea.id, files);
      idea.saved = Date.now();
      this.touch(idea);
      this.say(where ? `Saved to ${where}` : "Saved to your downloads, as a zip");
      return true;
    } catch (err) {
      console.error(err);
      if (err.name === "NotFoundError") { await this.folder.forget(); this.say("That folder is gone. Press Save to choose another.", 6000); } else this.say(`Couldn't save it. ${err.message}`, 6000);
      return false;
    }
  }

  // ---- opening -------------------------------------------------------------
  // files: [[path, bytes]…]. With an idea in the window, a MIDI file on its own
  // is something to hear against it. Returns the idea to show, if any.
  async open(files, { beside = null, sound }) {
    try {
      const all = [];
      for (const [path, bytes] of files) if (/\.zip$/i.test(path)) all.push(...await readZip(bytes)); else all.push([path, bytes]);
      const { ideas, versions, asIdea } = openFiles(all, sound);
      if (!ideas.length && beside && versions.length === 1) { beside.file = versions[0]; beside.hearing = "file"; this.say(`Now hearing ${versions[0].file}. Q switches back`, 6000); return beside; }
      const fresh = [...ideas, ...versions.map(asIdea)];
      if (!fresh.length) { this.say("Nothing to open there. It takes a piece's folder or zip, or MIDI files.", 7000); return null; }
      let show = null;
      for (const idea of fresh) {
        // Already here and the same? Then that's the one. If it differs, both are kept.
        const here = idea.id && this.list.find((i) => i.id === idea.id);
        if (here && JSON.stringify([here.events, here.layers || []]) === JSON.stringify([idea.events, idea.layers || []])) { here.file = idea.file; show = here; continue; }
        const { name, created } = idea; let k = name;
        for (let n = 2; this.list.some((i) => i.name === k); n++) k = `${name} ${n}`;
        this.add(idea, { name: k, created: created || Date.now(), steady: idea.steady }); show = idea;
      }
      return show;
    } catch (err) { console.error(err); this.say(`Couldn't open it. ${err.message}`, 7000); return null; }
  }
}
