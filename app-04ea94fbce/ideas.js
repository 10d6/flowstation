// Kept ideas: the shelf they're on, playing one back, saving it and opening it again.
import { store } from "./dom.js";
import { gridOf, played } from "./quantize.js";
import { History } from "./history.js";
import { slice, tracksOf } from "./phrases.js";
import { readZip, wavFile } from "./files.js";
import { clean, filesOf, openFiles, partsOf, savedPiece, together, trackName } from "./piece.js";
import { between, givenTempo, steadyBeats } from "./tempo.js";
import { Catcher, addTake, heardAt, isPiece, loopOf, picked, piecesOf, placeOf, wholePart, worth } from "./loop.js";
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
  // One track goes quiet; the others sharing the piano don't notice.
  hush(who) {
    for (const [n, s] of [...this.keys]) if (s.delete(who) && !s.size) { this.keys.delete(n); this.send([0x80, n, 64]); }
    for (const [n, m] of this.pedals) if (m.delete(who)) this.send([0xb0, n, Math.max(0, ...m.values())]);
  }
  quiet() { for (const n of this.keys.keys()) this.send([0x80, n, 64]); for (const c of [64, 66, 67]) this.send([0xb0, c, 0]); this.keys.clear(); this.pedals.clear(); }
}

export class Ideas {
  constructor({ engine, click, say, changed, playNote, stopNotes, player, becamePiece }) {
    Object.assign(this, { engine, click, say, changed, playNote, stopNotes, player, becamePiece });   // player(): { sound, controls } under the hands now
    this.piece = null;        // the idea that's being worked on, going round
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
  add(idea, about = {}) {
    if (this.has(idea)) return;
    const n = store.get("count", 0) + (about.name ? 0 : 1), again = about.name ? Math.random().toString(36).slice(2, 6) : "";
    store.set("count", n);
    Object.assign(idea, { id: `i${Date.now().toString(36)}${n}${again}`, name: `${idea.sound.name} Idea ${n}`, created: Date.now(), saved: 0, steady: store.get("holdTempo", false), ...about });
    this.list.unshift(idea);
    this.history.settle(idea);
    this.touch(idea);
  }
  // Something was done to it: it's stored, and can be undone. what: in words. join: see history.js.
  touch(idea, what, join) {
    if (this.has(idea)) { if (!idea.piece && isPiece(idea)) this.grown(idea); this.history.note(idea, what, join); }
    this.store(idea);
  }
  // The first thing done with an idea as a piece makes it one, with a name and a
  // place of its own. The idea it came from stays on the shelf as it was.
  grown(idea) {
    const was = this.history.before(idea) || {}, { loop, draft, ...left } = lean(idea), kept = { ...left, layers: was.layers, file: idea.file };
    if (!kept.layers?.length) delete kept.layers; if (!kept.file) delete kept.file;
    Object.assign(idea, { piece: true, id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: /\bIdea\b/.test(idea.name) ? idea.name.replace(/\bIdea\b/, "Piece") : `${idea.name} piece`, saved: 0, created: Date.now() });
    delete idea.file;
    this.list.splice(this.list.indexOf(idea) + 1, 0, kept); this.history.settle(kept); this.store(kept);
    this.becamePiece(idea, kept);
    // Undoing goes back to an empty piece, not to before it was one.
    const { layers, draft: d, loop: l, quant } = idea; Object.assign(idea, { layers: was.layers, draft: was.draft, loop: was.loop || { ...l, auto: true }, quant: was.quant }); this.history.settle(idea); Object.assign(idea, { layers, draft: d, loop: l, quant });
  }
  setClicking(on) { this.clicking = on; this.back = false; store.set("clicking", on); if (!on && this.click.running) this.click.stop(); }
  setInput(q) { this.input = q; store.set("inputQuantize", q); }
  undo() { return this.step("undo"); }
  redo() { return this.step("redo"); }
  step(way) {
    if (way === "undo" && this.playing?.piece) this.endTake();   // a take that's under way is the last thing done
    const s = this.history[way]();
    if (s?.idea) this.store(s.idea);
    return s;
  }
  store(idea) { if (this.has(idea)) putIdea(lean(idea)).catch((err) => { console.error(err); this.lost(); }); this.changed(); }
  remove(idea) {
    if (this.playing?.idea === idea) this.stop();
    const at = this.list.indexOf(idea), drop = () => { if (this.playing?.idea === idea) this.stop(); this.list = this.list.filter((i) => i !== idea); dropIdea(idea.id).catch(console.error); this.changed(); };
    drop();
    if (at >= 0) this.history.push({ what: `letting go of ${idea.name}`, gone: idea, back: () => { this.list.splice(Math.min(at, this.list.length), 0, idea); this.store(idea); }, again: drop });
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
  // Through a piano of its own, from any point, so it starts at once and
  // nothing is rendered. It stops where the idea ends (or, from beyond that, at
  // the end of what was played). Until that piano is ready the player's own is lent.
  // Not while something plays: it stops the audio thread for a moment.
  prepare(idea) { if (!this.playing && this.engine.running) this.engine.second(this.sounds(idea).map((s) => s.patch)); }
  // The different sounds in an idea, its own first.
  sounds(idea) { const seen = new Map(); for (const t of idea.loop ? piecesOf(idea) : tracksOf(idea)) { const k = JSON.stringify(t.sound.patch); if (!seen.has(k)) seen.set(k, { key: k, ...t.sound }); } return [...seen.values()]; }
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
    // (With a piece, that's its first track by itself: the rest is heard going round.)
    const grid = gridOf(idea, tempo), on = (idea.piece ? tracksOf(idea).slice(0, 1) : tracksOf(idea)).map((t, who) => ({ ...played(t, grid), who })).filter((t) => !t.muted), part = { seconds: Math.max(0.05, to - from), events: on.flatMap((t) => slice({ ...t, from, to }).events.map(([at, b]) => [at, b, t.who])).sort((a, b) => a[0] - b[0]) };
    if (!tempo || !idea.steady) return { ...part, beats: (tempo?.beats || []).map((t) => t - z), back: (t) => from + t };
    // Held steady, it's the same notes at other times; the playhead still follows them as they were played.
    const s = steadyBeats(tempo), move = between(tempo.beats, s), off = between(s, tempo.beats), zero = move(z);
    return { ...part, events: part.events.map(([t, b, w]) => [Math.max(0, move(z + t) - zero), b, w]), seconds: move(z + part.seconds) - zero, beats: s.map((t) => t - zero), back: (t) => idea.from + off(zero + t) };
  }
  play(idea, from) {
    // The metronome stops running by itself: from here it goes by the idea's own beats.
    // (One that listens goes back to listening afterwards.)
    if (this.click.running) { this.back = this.click.mode !== "set"; this.click.stop(); }
    if (this.piece === idea) this.back = false;
    if (this.piece === idea && idea.loop) return this.playPiece(idea, from);
    this.stop(true);
    from ??= idea.from;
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

  // ---- a piece, going round ----------------------------------------------------
  // It starts again when it ends, until it's stopped. What's played over it is
  // caught as takes. The chosen take of the track being worked on is heard
  // until the player plays: then it makes way for the next one.
  playPiece(idea, from = 0, listening = true) {
    this.stop(true);
    const loop = loopOf(idea, this.known(idea)), now = performance.now() / 1000;
    if (from >= loop.times * loop.cycle - 0.02) from = 0;
    const at = heardAt(loop, Math.max(0, from)), here = placeOf(loop, at);
    this.playing = { idea, piece: true, from, start: now + 0.02 - at, listening, on: new Map(), voices: [], loop, lent: !this.engine.others?.length };
    Object.assign(this.playing, { take: here.take, length: here.length, first: at, catcher: new Catcher(loop.take * loop.cycle, this.player().controls) });
    this.renew();
    this.engine.ticking("ideas", () => this.tick());
    this.changed();
  }
  // Works out again what's to be heard, from this moment on. Tracks that haven't changed play on.
  renew() {
    const p = this.playing;
    if (!p?.piece) return;
    const { idea } = p, e = this.engine, loop = loopOf(idea, this.known(idea));
    // It goes round differently now: start again from here.
    if (Math.abs(loop.times * loop.heard - (p.seconds ?? loop.times * loop.heard)) > 1e-6 || loop.take !== p.loop.take || Math.abs(loop.cycle - p.loop.cycle) > 1e-6) return this.playPiece(idea, this.time, p.listening);
    const parts = piecesOf(idea).filter((t) => !t.muted && (!t.draft || p.listening)), key = (t) => JSON.stringify(t.sound.patch);
    const seconds = loop.times * loop.heard, t = Math.max(0, performance.now() / 1000 - p.start), pass = Math.floor(t / seconds), pos = t - pass * seconds;
    // Its own piano has arrived: the player's goes back.
    if (p.lent && e.others?.length) { for (const v of p.voices) v.quiet(); p.voices = []; p.on = new Map(); p.lent = false; e.giveBack(); }
    const pianos = (e.others || []).slice(0, 2), used = [...new Set(piecesOf(idea).map(key))], whose = (x) => Math.max(0, Math.min((pianos.length || 1) - 1, used.indexOf(key(x))));
    if (!pianos.length) { p.lent = true; e.borrow(idea.sound.patch); pianos.push({ midi: (b) => e.midi(b) }); } else pianos.forEach((q, i) => { if (used[i]) q.use(JSON.parse(used[i])); });
    for (let i = p.voices.length; i < pianos.length; i++) p.voices.push(new Voice(pianos[i].midi));
    const on = new Map(parts.map((x) => [x.id, { events: played(x, loop.grid, loop).events, voice: whose(x) }])), fresh = new Set();
    for (const [id, w] of p.on) { const n = on.get(id); if (!n || n.events !== w.events || n.voice !== w.voice) p.voices[w.voice].hush(id); }
    for (const [id, n] of on) { const w = p.on.get(id); if (!w || w.events !== n.events || w.voice !== n.voice) fresh.add(id); }
    const events = parts.flatMap((x) => wholePart(x, idea, loop).events.map(([at, b]) => [at, b, x.id])).sort((a, b) => a[0] - b[0]);
    // What begins part-way has its pedal where it would be by now.
    const stood = new Map(); let at = 0;
    for (; at < events.length && events[at][0] < pos; at++) { const [, b, id] = events[at]; if (fresh.has(id) && (b[0] & 0xf0) !== 0x90 && (b[0] & 0xf0) !== 0x80) stood.set(`${id} ${b[0]} ${(b[0] & 0xf0) === 0xb0 ? b[1] : ""}`, [b, id]); }
    for (const [b, id] of stood.values()) { p.voices[on.get(id).voice].take(b, id); this.playNote(b); }
    const beats = []; if (loop.sounds.length) for (let k = 0; k < loop.times; k++) for (const b of loop.sounds.slice(0, -1)) beats.push(k * loop.heard + b);
    let beat = beats.findIndex((b) => b >= pos - 0.01); if (beat < 0) beat = beats.length;
    Object.assign(p, { loop, on, events, at, beats, beat, seconds, t0: p.start + pass * seconds });
  }
  tickPiece(p) {
    const now = performance.now() / 1000; let t = now - p.t0;
    const run = () => { for (; p.at < p.events.length && p.events[p.at][0] <= t; p.at++) { const [, b, id] = p.events[p.at]; p.voices[p.on.get(id).voice].take(b, id); this.playNote(b); } };
    run();
    for (; p.beat < p.beats.length && p.beats[p.beat] <= t + 0.06; p.beat++) if (this.clicking && p.beats[p.beat] > t - 0.1) this.click.hit(p.beats[p.beat] - t, p.beat % p.loop.meter === 0);
    // Round again. (After a long stall, wherever it would have got to.)
    if (t >= p.seconds) { p.t0 += Math.floor(t / p.seconds) * p.seconds; p.at = p.beat = 0; t = now - p.t0; run(); }
    // A take ends a moment after its last beat was heard, so nothing on its way in is missed.
    const here = placeOf(p.loop, Math.max(0, now - p.start - this.late - 0.05));
    if (here.take > p.take) this.nextTake(here);
  }
  get late() { return this.engine.ctx?.outputLatency || 0; }
  // Something was played over the piece, at a time on the page's clock.
  caught(when, b) {
    const p = this.playing;
    if (!p?.piece) return;
    const here = placeOf(p.loop, Math.max(p.first, when - p.start - this.late));
    if (here.take > p.take) this.nextTake(here);
    p.catcher.take(here.take < p.take ? 0 : here.t, b);
    if (isOn(b) && p.listening) { p.listening = false; if (picked(p.idea.draft)) this.renew(); }
  }
  nextTake(here) {
    const p = this.playing, took = this.took(p.catcher.cut(p.length));
    p.take = here.take; p.length = here.length;
    // A whole take's length with nothing played: listening, then.
    if (!took && p.catcher.empty && !p.catcher.carried && !p.listening) { p.listening = true; if (picked(p.idea.draft)) this.renew(); }
  }
  // Ends the take where it is now, if there's anything in it.
  endTake() { const p = this.playing; if (p?.piece) return this.took(p.catcher.cut(Math.max(0, placeOf(p.loop, Math.max(p.first, performance.now() / 1000 - p.start - this.late)).t))); }
  took(take) {
    const p = this.playing;
    if (!take || (take.notes < 3 && !worth(take, p.loop.cycle))) return null;   // a stray note or two
    const t = addTake(p.idea, take, p.loop, this.player().sound);
    if (this.input && p.loop.grid) t.quant = [{ ...this.input }];
    this.touch(p.idea, t.name.toLowerCase());
    return t;
  }

  get time() { const p = this.playing; if (p?.piece) return placeOf(p.loop, Math.max(0, performance.now() / 1000 - p.start)).raw; return p ? p.back(Math.max(0, performance.now() / 1000 - p.t0)) : 0; }
  tick() {
    const p = this.playing;
    if (!p) return;
    if (p.piece) return this.tickPiece(p);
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
    if (p.piece) this.endTake();
    this.playing = null; this.ended = ended;
    this.engine.ticking("ideas", null);
    for (const v of p.voices) v.quiet();
    this.stopNotes();
    if (p.lent) this.engine.giveBack();
    if (!quiet && this.back) { this.back = false; if (this.clicking) this.click.start(performance.now() / 1000); }
    if (!quiet) this.changed();
  }

  // ---- saving --------------------------------------------------------------
  // A folder of its own (piece.js): the MIDI as played and held steady, the
  // audio as it's being heard, and piece.json to open it here again.
  async save(idea) {
    try {
      if (!(await this.folder.ready())) { this.say(NOT_THERE, 8000); return false; }
      this.say("Saving…", 20000);
      if (idea.piece) return await this.wrote(idea, await this.folder.write(clean(idea.name), idea.id, savedPiece(idea, await this.tempo(idea))));
      const tempo = await this.tempo(idea), steady = !!(tempo && idea.steady), n = clean(idea.name), as = steady ? ` steady ${tempo.bpm} BPM` : "", all = partsOf(idea, tempo), done = [];
      // Each track through a piano of its own, then together: what's silenced here is left out of that.
      for (const t of all) { done.push(await this.engine.render(t.part(steady), t.sound.patch)); }
      const wav = (s) => wavFile(s.left, s.right, s.sampleRate), files = filesOf(idea, tempo);
      if (all.length > 1) all.forEach((t, i) => files.push([`${trackName(n, i, t.name)}${as}.wav`, wav(done[i])]));
      files.push([`${n}${as}.wav`, wav(together(done.filter((_, i) => !all[i].muted)))]);
      return await this.wrote(idea, await this.folder.write(n, idea.id, files));
    } catch (err) { return this.unsaved(err); }
  }
  wrote(idea, where, how = "Saved") { if (how === "Saved") { idea.saved = Date.now(); this.store(idea); } this.say(where ? `${how} to ${where}` : `${how} to your downloads, as a zip`, 4000); return true; }
  async unsaved(err) {
    console.error(err);
    if (err.name === "NotFoundError") { await this.folder.forget(); this.say("That folder is gone. Try again to choose another.", 6000); } else this.say(`Couldn't save it. ${err.message}`, 6000);
    return false;
  }
  // A piece, for use elsewhere. what: { mix, tracks, midi }. It goes in the piece's own folder.
  async export(idea, what) {
    try {
      if (!(await this.folder.ready())) { this.say(NOT_THERE, 8000); return false; }
      const tempo = await this.tempo(idea), steady = !!(tempo && idea.steady), n = clean(idea.name), as = steady ? ` steady ${tempo.bpm} BPM` : "", all = partsOf(idea, tempo), files = savedPiece(idea, tempo), wav = (s) => wavFile(s.left, s.right, s.sampleRate), name = (i) => trackName(n, i, all[i].name);
      const heard = all.map((t, i) => ({ t, i })).filter(({ t }) => what.tracks || !t.muted), mix = [];
      if (what.midi) files.push(...filesOf(idea, tempo).filter(([f]) => /\.mid$/.test(f)));
      if (what.mix || what.tracks) for (const [k, { t, i }] of heard.entries()) {
        this.say(`Exporting track ${k + 1} of ${heard.length}…`, 600000);
        const sound = await this.engine.render(t.part(steady), t.sound.patch);
        if (what.tracks) files.push([`${name(i)}${as}.wav`, wav(sound)]);
        if (what.mix && !t.muted) mix.push(sound);
      }
      if (mix.length) files.push([`${n}${as}.wav`, wav(together(mix))]);
      return this.wrote(idea, await this.folder.write(n, idea.id, files), "Exported");
    } catch (err) { return this.unsaved(err); }
  }

  // ---- opening -------------------------------------------------------------
  // files: [[path, bytes]…]. With an idea in the window, a MIDI file on its own
  // is something to hear against it. Returns the idea to show, if any.
  async open(files, { beside = null, sound }) {
    try {
      const all = [];
      for (const [path, bytes] of files) if (/\.zip$/i.test(path)) all.push(...await readZip(bytes)); else all.push([path, bytes]);
      const { ideas, versions, pieces, asIdea } = openFiles(all, sound);
      if (pieces.length) { this.openPieces(pieces); if (!ideas.length && !versions.length) return null; }
      if (!ideas.length && beside && versions.length === 1) { beside.file = versions[0]; beside.hearing = "file"; this.say(`Now hearing ${versions[0].file}. Q switches back`, 6000); return beside; }
      const fresh = [...ideas, ...versions.map(asIdea)];
      if (!fresh.length) { this.say("Nothing to open there. It takes a piece's folder or zip, or MIDI files.", 7000); return null; }
      let show = null;
      for (const idea of fresh) {
        // Already here and the same? Then that's the one. If it differs, both are kept.
        const here = idea.id && this.list.find((i) => i.id === idea.id);
        if (here && JSON.stringify([here.events, here.layers || [], here.draft?.takes || []]) === JSON.stringify([idea.events, idea.layers || [], idea.draft?.takes || []])) { here.file = idea.file; show = here; continue; }
        const { name, created } = idea; let k = name;
        for (let n = 2; this.list.some((i) => i.name === k); n++) k = `${name} ${n}`;
        this.add(idea, { name: k, created: created || Date.now(), steady: idea.steady }); show = idea;
      }
      return show;
    } catch (err) { console.error(err); this.say(`Couldn't open it. ${err.message}`, 7000); return null; }
  }
}
