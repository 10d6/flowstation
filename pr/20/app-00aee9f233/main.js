// flowStation: puts the instrument, the capture and the world together.
import { h, time, store } from "./dom.js";
import { Detail, LEVELS } from "./detail.js";
import { Engine } from "./engine.js";
import { Feel } from "./feel.js";
import { Ideas, NOT_THERE } from "./ideas.js";
import { Input, keepName } from "./input.js";
import { Bar } from "./bar.js";
import { Pieces } from "./pieces.js";
import { Recent } from "./recent.js";
import { Scratch } from "./scratch.js";
import { dropScratch, loadScratch, putScratch } from "./shelf.js";
import { Workspace, converted } from "./workspace.js";
import { bpmOf, itemOf, place, setSound as setTrack, versionsOf } from "./timeline.js";
import { Click, MODES } from "./click.js";
import { clickControls } from "./click-panel.js";
import { quantizeControls } from "./quantize-panel.js";
import { Tracker, addTrack, slice, trackFrom } from "./phrases.js";
import { Sleep } from "./sleep.js";
import { Aurora } from "./world/aurora.js";
import { Lake } from "./world/lake.js";
import { LIGHTS, MOODS } from "./world/moods.js";
import { Photo } from "./world/photo.js";

const $ = (id) => document.getElementById(id), body = document.body;
const now = () => performance.now() / 1000;
const engine = new Engine(body.dataset.engine), feel = new Feel(), tracker = new Tracker({ pause: store.get("pause", 2) });
engine.wasmSize = Number(body.dataset.wasmSize) || 0;
feel.response = store.get("response", 1);
engine.steady = store.get("steady", false);
const click = new Click(engine, { sound: store.get("clickSound", "wood"), volume: store.get("clickVolume", 0.6), bpm: store.get("clickBpm", 90), meter: store.get("clickMeter", 4), mode: store.get("clickMode", "set"), starts: store.get("clickStarts", "play") });
tracker.click = () => click.beat;
tracker.beats = (phrase, onsets) => click.beatsFor(phrase, onsets);
let open = false, panel = null, mood = store.get("mood", "soothing"), lastSeen = 0;

// ---- is anyone there ---------------------------------------------------------
const sleep = new Sleep(store.get("sleep", 5) * 60, now());
let painting = true, hand = now();   // hand: when someone last did something
function stir() {
  if (sleep.stir(now())) body.classList.remove("asleep");
  if (!painting) { painting = true; requestAnimationFrame(frame); }
}
for (const t of ["pointermove", "pointerdown", "keydown", "wheel", "resize", "focus"]) addEventListener(t, (e) => { if (t !== "pointermove" || e.movementX || e.movementY || e.pointerType !== "mouse") { hand = now(); stir(); } }, { capture: true, passive: true });

// ---- small messages -----------------------------------------------------------
let toastTimer;
function say(text, ms = 2600) { $("toast").textContent = text; $("toast").classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("on"), ms); }

let detail = null;

// ---- the world --------------------------------------------------------------
// The lake, drawn two ways, and the night sky. While one gives way to another
// both are played to, so no note goes missing.
const LOOKS = { painted: { name: "Painted", make: Lake }, photo: { name: "Photograph", make: Photo }, aurora: { name: "Aurora", make: Aurora, night: true } };
let world = null, leaving = null, look = null;
// Each look keeps its own detail: the photograph is much the heavier.
const chosen = (id) => store.get(`detail-${id}`, id === "painted" ? store.get("detail", "auto") : "auto");
const drop = (w) => { if (w) { w.end(); w.canvas.remove(); } };
function setLook(id, { keep = true } = {}) {
  if (id === look) return;
  // One that hasn't come up yet gives way at once, and what's showing stays.
  if (world && leaving && !world.canvas.classList.contains("up")) { drop(world); world = leaving; leaving = null; }
  else if (leaving) { drop(leaving); leaving = null; }
  if (world?.look !== id) {
    const canvas = h("canvas"), was = world;
    $("world").append(canvas);
    let next;
    try { next = new LOOKS[id].make(canvas, { reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches }); }
    catch (err) { canvas.remove(); look = was?.look ?? null; return failed(err, id); }
    next.look = id;
    if (was) { Object.assign(next.settings, was.settings); Object.assign(next.now, was.now); next.wind = was.wind; next.pedal = was.pedal; }
    canvas.addEventListener("webglcontextlost", () => { if (world === next) detail.less("the graphics card"); });
    world = next; leaving = was;
  }
  look = id;
  if (keep) store.set("look", id);
  detail.choose(chosen(id), store.get(`autoLevel-${id}`, 1));
  world.setDetail(detail.level);
}
// Back to the painting if it was one of the heavier looks that wouldn't start.
function failed(err, id) {
  console.error(err);
  if (id !== "painted") {
    if (world?.look === id) { drop(world); world = leaving; leaving = null; look = world?.look ?? null; }
    store.set("look", "painted");
    if (!world) setLook("painted");
    showLooks();
    return say(`This computer can't draw the ${id === "photo" ? "photograph" : "aurora"}, so it's the painting for now.`, 6000);
  }
  drop(world); world = null;
  $("lead").textContent = "This browser can't draw the scene (it needs WebGL 2), but you can still play and keep ideas.";
}
// The new picture comes up once it's ready; then the old one goes.
function handOver() {
  if (!world?.ready || world.canvas.classList.contains("up")) return;
  world.canvas.classList.add("up");
  const old = leaving;
  if (old) setTimeout(() => { if (leaving === old) { leaving = null; drop(old); } }, 1700);
}

function visit(b, at, source = 0) {   // a MIDI message, as the world and its weather feel it
  stir();
  const st = b[0] & 0xf0, key = (source << 12) | ((b[0] & 15) << 7) | b[1];
  if (st === 0x90 && b[2] > 0) { for (const w of [world, leaving]) w?.note(b[1], b[2], at, key); feel.note(b[1], b[2]); }
  else if (st === 0x80 || st === 0x90) { for (const w of [world, leaving]) w?.release(key); feel.off(b[1]); }
  else if (st === 0xb0 && b[1] === 64) for (const w of [world, leaving]) w?.setPedal(b[2] >= 40);
}

// ---- playing ----------------------------------------------------------------
function play(b, { at, time: stamp } = {}) {
  if (!open) return;
  engine.midi(b[0] === 0x91 || b[0] === 0x81 ? [b[0] - 1, b[1], b[2]] : b);
  click.heard(stamp ? stamp / 1000 : now(), b);   // first: the note may be what starts it, and then it's played to it
  tracker.midi(stamp ? stamp / 1000 : now(), b[0] === 0x91 || b[0] === 0x81 ? [b[0] - 1, b[1], b[2]] : b);
  ideas.caught(stamp ? stamp / 1000 : now(), b[0] === 0x91 || b[0] === 0x81 ? [b[0] - 1, b[1], b[2]] : b);
  hand = now();
  visit(b, at);
  if ((b[0] & 0xf0) === 0x90 && b[2] > 0) { if (!ideas.playing && !bar.working) bar.hide(); relabel(); lastSeen = now(); if (!panel && !work.piece) body.classList.add("playing"); }
}
// What Keep does now: with a piece being worked on, the take that's chosen becomes a track.
// Something played while it's stopped is an idea like any other, and goes on the shelf.
const loose = () => { const p = tracker.current || tracker.phrases.at(-1); return !!p && !p.idea && !p.kept && !p.over && p.start > (bar.since ?? 0); };
const forTrack = () => bar.whole && (!!ideas.playing || (bar.ready && !loose()));
function relabel() { const k = $("keep"), text = k.classList.contains("waiting") ? "Keeping" : bar.ready && forTrack() ? "New track" : "Keep"; k.hidden = !bar.idea; if (k.textContent !== text) k.textContent = text; }
// Enter, and a key or pedal of the person's choosing: while playing, starts a piece with what was just played; in a piece, records.
function press() {
  if (!open) return;
  if (bar.idea) return keep();   // the older window, for a looped piece
  if (work.piece) return work.wide && work.panel.only ? void work.panel.placed(work.panel.only, null) : work.record();
  const p = tracker.current;
  if (p) { p.begins = true; if (tracker.held.size || tracker.controls.pedal) return say("Starting a piece with it when you let go"); return void tracker.finish(tracker.lastEvent); }
  begin(recent.next);
}
// A piece from an idea: it goes on track 1.
async function begin(i) { if (!i) return say("Play something first"); const p = pieces.fresh(); for (const x of p.parts) if (x.picked) { delete x.picked; delete x.sound; } openPiece(p); await work.bring(i, { at: 0, part: work.piece.parts[0].id }); }
// Four empty tracks, the first ready to record on with the piano that's chosen.
function blank() { openPiece(pieces.fresh()); work.prepare({ ...tracker.sound }); }
// With nothing open it's for playing: everything is kept, and the last few ideas are in the corner.
function home() { queueMicrotask(() => { recent.show(open && !bar.idea && !work.piece); work.keepTime(); relabel(); }); }
// What Keep did, still does with the older window.
function keep() {
  if (!open) return;
  if (forTrack()) { const name = bar.newTrack(); if (name) world?.kept(); relabel(); return say(name ? `${name} is a track now. What you play next is another` : "Play something over it first", 4000); }
  // With its bar up, Keep reaches back a phrase; otherwise it brings the bar back.
  const last = tracker.phrases.at(-1);
  if (!tracker.current && last?.kept) { if (!ideas.has(last.kept)) return say("That was let go of"); if (bar.idea !== last.kept) bar.show(last.kept); return say(`Already a track in ${last.kept.name}`); }
  if (bar.working && !loose()) return say("Nothing new to keep");
  const r = tracker.keep(now(), { reach: !bar.working && !!bar.idea && bar.idea === last?.idea });
  if (!r) return say("Nothing to keep yet. Play something first.");
  if (r.waiting) { $("keep").classList.add("waiting"); $("keep").textContent = "Keeping"; return; }
  if (!r.reached && asTrack(tracker.phrases.at(-1))) return;
  kept(r, bar.idea === r.idea && !r.reached);
}
function openPiece(piece) { show(null); body.classList.remove("playing"); bar.hide(); ideas.stop(); if (work.piece !== piece) work.show(piece); home(); if (pieces.has(piece)) scratch.begin(piece); relabel(); }
// Played over an idea that was playing back? Then it's a track of that idea, with
// the rest of what was played over it that time through.
function asTrack(p) {
  const idea = p?.over?.idea;
  if (!idea || p.over.piece || p.kept || !ideas.has(idea) || (p.idea && ideas.has(p.idea))) return false;
  p.idea = null;
  const { track, used } = trackFrom(tracker.phrases, p);
  if (ideas.input && ideas.known(idea)) track.quant = [{ ...ideas.input }];
  addTrack(idea, track);
  for (const u of used) { u.kept = idea; u.over = null; }
  ideas.touch(idea, `the new track, ${track.name}`); world?.kept();
  if (bar.idea === idea) { bar.tracks(); bar.count(); } else if (!tracker.current && !ideas.playing) { show(null); body.classList.remove("playing"); bar.show(idea); }
  ideas.prepare(idea);
  say(`Added to ${idea.name} as a track`);
  return true;
}
function kept({ idea, reached }, end) {
  const fresh = !ideas.has(idea);
  if (fresh) { if (ideas.input && idea.given) idea.quant = [{ ...ideas.input }]; ideas.add(idea); world?.kept(); } else if (reached) { ideas.stop(); ideas.touch(idea, "reaching back"); }
  if (bar.working) { relabel(); return say(`Kept as ${idea.name}, under Pieces`); }   // what's being worked on stays up
  if (tracker.current) return say(`Kept ${time(slice(idea).seconds)}`);   // already playing again: stay out of the way
  if (end) say("That's as far back as it goes");
  show(null); body.classList.remove("playing");
  bar.show(idea);
}
tracker.onEnd = (p) => {
  $("keep").classList.remove("waiting"); click.rest();
  // Played over a piece, it's in a take already.
  if (p.over?.piece) { p.kept = p.over.idea; p.over = null; return relabel(); }
  // In a piece, only what's recorded is kept.
  if (work.piece || work.ending) { if ((work.rec || work.ending)?.on) work.take(p); return relabel(); }
  p.scratch = scratch.take(p, { ago: now() - p.start, quant: ideas.input });
  relabel();
  if (p.begins) return void queueMicrotask(() => begin(p.scratch));
  if (p.keep) queueMicrotask(() => { if (!p.idea && !p.kept && !asTrack(p)) { p.idea = tracker.ideaOf(p); kept({ idea: p.idea }); } });
};

const input = new Input({ play, keep: () => press(), note: say });
input.keepBy = store.get("keepBy", null);
input.latch = store.get("latch", false);
input.keyboard(() => open);
// Clicking the picture used to play it (input.water). The owner has put that aside for now.
input.onMidi = () => { if (panel === "setup") show("setup"); if (input.midi.state === "on") say(`${input.midi.names[0]} is ready`); };

const ideas = new Ideas({
  engine, click, say,
  player: () => ({ sound: tracker.sound, controls: tracker.controls.snapshot() }),
  // What was kept is still the idea, not the piece made from it.
  becamePiece: (piece, idea) => { for (const p of tracker.phrases) if (p.idea === piece) p.idea = idea; },
  changed: () => { bar.update(); work.update(); recent.update(); relabel(); if (panel === "ideas") show("ideas"); },
  playNote: (b) => visit(b, undefined, 1),
  stopNotes: () => { if (world) { for (const w of [world, leaving]) if (w) { for (const r of w.ripples) if (r.key >> 12 === 1) r.held = false; w.setPedal(false); } } feel.held.clear(); },
});

const bar = new Bar($("bar"), ideas, click);
const pieces = new Pieces({ engine, click, ideas, say, playNote: (b) => visit(b, undefined, 1), stopNotes: ideas.stopNotes, changed: () => { work.update(); if (panel === "ideas") show("ideas"); } });
const scratch = new Scratch({ history: ideas.history, put: (i) => putScratch(i).catch(unstored), drop: (id) => dropScratch(id).catch(unstored), changed: () => { work.panel.update(); recent.update(); } });
let warned = false;
function unstored(err) { console.error(err); if (!warned) { warned = true; say("This browser isn't storing what you play. Save the pieces you want before you close the page.", 8000); } }
const work = new Workspace($("work"), pieces, click, ideas, scratch);
const recent = new Recent({ el: $("recent"), scratch, ideas, say, start: begin, blank });
work.loose = () => open && !bar.idea; work.current = () => tracker.current;
work.taking = (on) => { if (on) { tracker.finish(now()); tracker.hold = true; } else { tracker.finish(now()); tracker.hold = false; } };
// The piano that's heard: an armed track's instrument, or else the one that was chosen under Sound.
let lent = null;
work.sounding = (s) => { const key = s && JSON.stringify(s.patch); if (key === lent || !open) return; lent = key; if (!s) { const p = engine.info.presets.find((x) => x.id === store.get("sound", "init")) || engine.info.presets[0]; s = { name: soundName(p), patch: p.patch }; } if (JSON.stringify(tracker.sound?.patch) === JSON.stringify(s.patch)) return; tracker.setSound(s, now()); engine.setPatch(s.patch); };
loadScratch().then((l) => scratch.load(l)).catch(unstored);
work.began = (p) => scratch.begin(p); work.added = () => world?.kept();
work.closed = (p) => { work.sounding(null); if (pieces.has(p)) scratch.begin(); relabel(); home(); };
work.ticked = () => { if (panel === "sound") show("sound"); };
// A loop has come round: what's played from here is another idea. It's heard a moment after it left.
pieces.round = (p) => setTimeout(() => { if (tracker.current?.over?.play === p) tracker.split(now()); }, pieces.late * 1000);
// Closed in the middle of something: that's stored too.
addEventListener("pagehide", () => tracker.finish(tracker.lastEvent));
work.asPiece = async (i) => { const p = pieces.fresh(i.name); for (const v of versionsOf(i, await ideas.tempo(i), i.name)) { const x = itemOf([v]); if (!place(p, x, 0)) p.aside.push(x); } pieces.touch(p, `saving ${i.name} as a piece`); scratch.use(i); world?.kept(); say(`Saved as ${p.name}, under Pieces`, 4000); };
work.sounds = () => (engine.info?.presets || []).map((p) => ({ name: soundName(p), patch: p.patch }));
bar.before = () => { work.hide(); home(); }; bar.gone = () => { relabel(); home(); };
bar.piecesNow = () => pieces.list;
bar.onTimeline = async (idea) => { ideas.endTake(); ideas.stop(); const p = await converted(idea, ideas); pieces.history.settle(p); pieces.add(p); pieces.store(p); openPiece(p); say("The same music on tracks. The looped one is still under Pieces", 5000); };
// how: "start" opens it, "save" only keeps it, and "add" puts it with one that's there.
bar.toPiece = async (idea, how, to) => {
  const list = versionsOf(idea, await ideas.tempo(idea), idea.name.replace(`${idea.sound.name} `, "")), p = to || pieces.fresh();
  if (how === "add") for (const v of list.reverse()) p.aside.unshift(itemOf([v])); else { for (const v of list) { const i = itemOf([v]); if (!place(p, i, 0)) p.aside.push(i); } if (idea.name !== `${idea.sound.name} Idea ${idea.name.match(/\d+$/)?.[0]}`) p.name = idea.name; }
  pieces.touch(p, `adding ${list[0].name}`); world?.kept();
  if (how === "start") return openPiece(p);
  say(how === "add" ? `Waiting with ${p.name}, beside its tracks` : `Saved as ${p.name}, under Pieces`, 5000);
};
ideas.openPieces = (l) => { for (const p of l) { pieces.history.settle(p); pieces.add(p); pieces.store(p); } openPiece(l.at(-1)); };
// What's heard now left the page a moment ago, and it's what's heard that's played along to.
tracker.over = () => { if (pieces.playing) return { timeline: true, play: pieces.playing }; const p = ideas.playing, late = engine.ctx?.outputLatency || 0; if (p?.piece) return (p.token ??= { idea: p.idea, piece: true }); return p && (p.token ??= { idea: p.idea, at: (t) => p.back(t - p.t0 - late) }); };

// ---- opening things -----------------------------------------------------------
async function openAll(files) {
  if (!files.length) return;
  if (!open) return say("Choose a mood first, then drop it again.");
  const p = engine.info.presets.find((x) => x.id === store.get("sound", "init")) || engine.info.presets[0], beside = bar.idea;
  const idea = await ideas.open(files, { beside, sound: { name: soundName(p), patch: p.patch } });
  if (!idea) return;
  const at = bar.strip?.at, was = ideas.playing;
  show(null); body.classList.remove("playing");
  if (!idea.piece && idea !== beside) { if (!work.piece) openPiece(pieces.fresh()); work.aim(true); work.panel.open.set("older", true); work.panel.choose(idea); return; }
  if (idea === beside) { if (bar.whole) bar.show(idea, { work: true, whole: false }); else { bar.count(); if (was) ideas.play(idea, at); } } else bar.show(idea, { work: true });
}
const bytesOf = async (f) => new Uint8Array(await f.arrayBuffer());
const picker = h("input", { type: "file", multiple: true, accept: ".mid,.midi,.zip,.json", hidden: true, onchange: async () => { const l = [...picker.files]; picker.value = ""; openAll(await Promise.all(l.map(async (f) => [f.name, await bytesOf(f)]))); } });
body.append(picker);
// A folder that's dropped, with what's in it. Audio is left where it is.
async function inside(entry, path = "") {
  if (entry.isFile) return /\.(midi?|json|zip)$/i.test(entry.name) ? [[path + entry.name, await bytesOf(await new Promise((y, n) => entry.file(y, n)))]] : [];
  const r = entry.createReader(), out = [];
  for (let l; (l = await new Promise((y, n) => r.readEntries(y, n))).length; ) for (const e of l) out.push(...await inside(e, `${path}${entry.name}/`));
  return out;
}
let over = 0;
const files = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
addEventListener("dragenter", (e) => { if (files(e)) { over++; body.classList.add("dropping"); $("drop").textContent = bar.idea ? "Drop a MIDI file to hear it against this one, or a piece to open it" : "Drop a piece's folder or zip, or a MIDI file"; } });
addEventListener("dragleave", (e) => { if (files(e) && --over <= 0) { over = 0; body.classList.remove("dropping"); } });
addEventListener("dragover", (e) => { if (files(e)) e.preventDefault(); });
addEventListener("drop", async (e) => {
  if (!files(e)) return;
  e.preventDefault(); over = 0; body.classList.remove("dropping");
  const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  try { openAll((await Promise.all(entries.map((x) => inside(x)))).flat()); } catch (err) { console.error(err); say(`Couldn't read that. ${err.message}`, 6000); }
});

// ---- panels -----------------------------------------------------------------
const slider = (name, value, min, max, step, fmt, set) => {
  const out = h("output", {}, fmt(value));
  return h("label", { className: "row" }, h("span", {}, name), h("input", { type: "range", min, max, step, value, oninput: (e) => { const v = Number(e.target.value); out.textContent = fmt(v); set(v); } }), out);
};
const pct = (v) => `${Math.round(v * 100)}%`;
const FEATURED = ["init", "steinway-d", "kawai-grand", "knight-upright", "mellow", "felt-mute", "concert-hall", "cathedral", "dry-studio", "tape-wow"];
const soundName = (p) => (p.id === "init" ? "Yamaha C5" : p.patch.name);

const link = (t, u) => h("a", { href: u, target: "_blank", rel: "noopener" }, t);
const CREDITS = () => h("details", {}, h("summary", {}, "Where the pianos come from"),
  h("p", {}, "Modelled from recordings, changed into measurements and short strike sounds: ", link("Salamander Grand Piano V3", "https://github.com/sfzinstruments/SalamanderGrandPiano"), " by Alexander Holm (", link("CC BY 3.0", "https://creativecommons.org/licenses/by/3.0/"), "); ", link("The bitKlavier Grand", "https://bitklavier.com/the-bitklavier-grand/"), " by Daniel Trueman, Andrés Villalta, Matthew Wang, Jeffrey Gordon, Katie Chou and Christien Ayers (", link("CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"), "); prepared piano samples by Kurt James Werner (", link("CC BY 3.0", "https://creativecommons.org/licenses/by/3.0/"), "); the University of Iowa Musical Instrument Samples; and the Versilian Community Sample Library, with the Knight upright by Simon Dalzell (CC0)."));

const SHORTCUTS = [["Space", "In a piece: play or pause, or stop recording. Otherwise: hear what I just played"], ["Shift Space", "Play from the start"], ["Enter", "In a piece: record on the armed track, and stop. Otherwise: start a piece with what I just played"], ["Q", "A track's own timing, or one steady tempo"], ["R", "Metronome"], ["Ctrl Z", "Undo"], ["Ctrl Shift Z", "Redo (or Ctrl Y)"], ["← →", "Back or on a bar"], ["↑ ↓", "Open the window out, or close it up"], ["Esc", "Put things away"], ["In Ideas", "↑ ↓ hear the next idea, Delete removes it, Shift or Ctrl chooses several"], ["On tracks", "← → move the chosen idea a beat (Shift: a bar), ↑ ↓ to another track, Delete or Backspace removes it"]];
const PANELS = {
  world: () => {
    const s = world?.settings || { ...MOODS[mood] };
    const sky = LOOKS[look]?.night, day = (v) => sky ? (v < 0.2 ? "Dusk" : v < 0.5 ? "Nightfall" : v < 0.8 ? "Night" : "Deep night") : (v < 0.2 ? "Morning" : v < 0.5 ? "Gold" : v < 0.8 ? "Dusk" : "Night");
    return [h("h2", {}, "Weather"),
      h("div", { className: "levels", role: "group", "aria-label": "Look" }, Object.entries(LOOKS).map(([id, l]) => h("button", { type: "button", "aria-pressed": String(id === look), onclick: () => { setLook(id); show("world"); } }, l.name))),
      h("h3", {}, "Mood"),
      h("div", { className: "choices" }, Object.entries(MOODS).map(([id, m]) => h("button", { type: "button", "aria-pressed": String(id === mood), onclick: () => { setMood(id); show("world"); } }, m.name))),
      sky ? null : h("h3", {}, "Sun and moon"),
      sky ? null : h("div", { className: "levels", role: "group", "aria-label": "Sun and moon" }, Object.entries(LIGHTS).map(([id, l]) => h("button", { type: "button", "aria-pressed": String(id === (s.light || "side")), onclick: () => { s.light = id; store.set("light", id); show("world"); } }, l.name))),
      h("h3", {}, "Shape it"),
      slider("Time of day", s.day, 0, 1, 0.01, day, (v) => { s.day = v; feel.played = 0; }),
      slider("Cloud", s.cover, 0, 1, 0.01, pct, (v) => { s.cover = v; if (!sky) s.storm = Math.max(0, (v - 0.7) * 2.8); }),
      slider("Wind", s.wind, 0, 1, 0.01, pct, (v) => { s.wind = v; }),
      slider("Mist", s.mist, 0, 1, 0.01, pct, (v) => { s.mist = v; }),
      slider("Response", feel.response, 0, 2, 0.05, (v) => (v < 0.2 ? "Faint" : v < 0.75 ? "Gentle" : v < 1.3 ? "Natural" : v < 1.75 ? "Lively" : "Wild"), (v) => { feel.response = v; store.set("response", v); demo(); }),
      h("p", {}, sky ? "How strongly the sky answers your playing: the light each note puts in the curtains, and how fast they move. Move it to see." : "How strongly the lake answers your playing: the wind, the clouds and the turning stars, which all quicken with the notes. Move it to see."),
      h("label", { className: "setting" }, h("span", {}, "The day passes as you play"), h("input", { type: "checkbox", checked: !s.hold, onchange: (e) => { s.hold = !e.target.checked; } }))];
  },
  sound: () => {
    const own = !!work.piece, id = store.get("sound", "init"), all = engine.info?.presets || [], pick = (p) => h("button", { type: "button", "aria-pressed": String(p.id === id), onclick: () => { setSound(p); show("sound"); } }, soundName(p));
    const run = h("button", { type: "button", className: "small", "aria-pressed": String(ticking()), onclick: () => { metronome(); show("sound"); } }, ticking() ? "On" : "Off");
    return [h("h2", {}, "Sound"), slider("Volume", engine.volume, 0, 1, 0.01, pct, (v) => { engine.setVolume(v); store.set("volume", v); }),
      h("div", { className: "setting" }, h("h3", {}, "Metronome"), run),
      own ? h("p", {}, `It goes at ${Math.round(bpmOf(work.piece) * 10) / 10} BPM, the piece's tempo, when the tracks play or you record. Change the tempo beside the piece's name.`) : h("div", { className: "levels", role: "group", "aria-label": "Tempo" }, Object.entries(MODES).map(([k, name]) => h("button", { type: "button", "aria-pressed": String(k === click.mode), onclick: () => { if (!bar.idea) { click.stop(); click.mode = k; work.keepTime(); } else click.setMode(k, now()); store.set("clickMode", k); show("sound"); } }, name))),
      own ? null : click.mode !== "set" ? h("p", { id: "hears" }, hears()) : slider("Beats a minute", click.bpm, 40, 208, 0.5, (v) => String(v), (v) => { click.setBpm(v); store.set("clickBpm", v); work.update(); }),
      ...clickControls(click, own ? work.piece.meter : click.meter, (m) => { if (own) { work.piece.meter = m; if (!pieces.has(work.piece)) { click.setMeter(m); store.set("clickMeter", m); } return work.did("beats in a bar"); } click.setMeter(m); store.set("clickMeter", m); work.refresh(); }, !bar.idea && !own && click.mode === "set" ? () => work.keepTime() : null),
      h("p", {}, "To play along to. It's never recorded, and what you play to it knows its tempo."),
      ...(click.running || bar.working || own ? [h("h3", {}, "Quantize what I play"), quantizeControls(ideas.input, (q) => { ideas.setInput(q); if (bar.whole) bar.round(); }), h("p", {}, "What you play to the metronome, or over a piece, is drawn to the beat as it's caught. It can be changed afterwards.")] : []),
      h("h3", {}, "Pianos and rooms"), h("div", { className: "choices" }, FEATURED.map((f) => all.find((p) => p.id === f)).filter(Boolean).map(pick)),
      h("h3", {}, "Stranger"), h("div", { className: "choices" }, all.filter((p) => !FEATURED.includes(p.id)).map(pick))];
  },
  ideas: () => {
    const row = (i) => {
      const away = h("button", { type: "button", className: "small quiet", "aria-label": `Let go of ${i.name}`, onclick: () => { if (away.dataset.sure) letGo(i); else { away.dataset.sure = 1; away.textContent = "Really?"; } } }, "Let go");
      return h("div", { className: "shelf" }, h("button", { type: "button", className: "open", onclick: () => { show(null); bar.show(i, { work: true }); } }, h("b", {}, i.name), h("span", {}, i.piece ? `${(i.gone ? 0 : 1) + (i.layers?.length || 0) + (i.draft?.takes?.length ? 1 : 0)} tracks` : `${time(i.to - i.from)} · ${i.sound.name}`)), away);
    };
    const looped = ideas.list.filter((i) => i.piece);
    const line = (p) => { const away = h("button", { type: "button", className: "small quiet", "aria-label": `Let go of ${p.name}`, onclick: () => { if (away.dataset.sure) { if (work.piece === p) work.hide(); pieces.remove(p); } else { away.dataset.sure = 1; away.textContent = "Really?"; } } }, "Let go"), n = p.placed.length, w = p.aside.length; return h("div", { className: "shelf" }, h("button", { type: "button", className: "open", onclick: () => openPiece(p) }, h("b", {}, p.name), h("span", {}, [n && `${n} ${n === 1 ? "idea" : "ideas"} on its tracks`, w && `${w} kept with it`].filter(Boolean).join(" · "))), away); };
    return [h("div", { className: "setting" }, h("h2", {}, "Pieces"), h("button", { type: "button", className: "small", onclick: blank }, "New piece"), h("button", { type: "button", className: "small", title: "A MIDI file, or a piece's zip or files. You can also drop them, or its whole folder, on the picture", onclick: () => picker.click() }, "Open…")), looped.length || pieces.list.length ? null : h("p", {}, "Put an idea on a track and that starts a piece. It waits here when you're done."), ...pieces.list.map(line), ...(looped.length ? [h("h3", {}, "Looped pieces, from before"), ...looped.map(row)] : [])];
  },
  setup: () => {
    const m = input.midi, words = { on: `Playing: ${m.names.join(", ")}`, none: "No MIDI keyboard found. Plug one in and it will connect by itself.", blocked: "MIDI was blocked. Allow it for this page in the browser's site settings, then reload.", unsupported: "This browser has no MIDI. Chrome, Edge and Firefox do.", off: "Not connected yet." };
    const learn = h("button", { type: "button", className: "small", onclick: () => { learn.textContent = "Press it now…"; input.learning = (k) => { store.set("keepBy", k); show("setup"); say(`${keepName(k)} now does what Enter does, and doesn't sound`); }; } }, input.keepBy ? "Change" : "Choose a key or pedal");
    return [h("h2", {}, "Setup"), h("p", {}, words[m.state]),
      h("div", { className: "setting" }, h("div", {}, h("div", {}, "Start a piece, or record"), h("span", {}, input.keepBy ? `${keepName(input.keepBy)}, or Enter` : "Enter works too")), learn),
      input.keepBy ? h("button", { type: "button", className: "small", onclick: () => { input.keepBy = null; store.set("keepBy", null); show("setup"); } }, "Use only Enter") : null,
      ...(ideas.folder.can ? [h("div", { className: "setting" }, h("div", {}, h("div", {}, "Save ideas to"), h("span", {}, ideas.folder.name || "You'll choose a folder the first time")),
        h("div", { className: "two" },
          h("button", { type: "button", className: "small", onclick: async () => { try { await ideas.folder.choose(); } catch (err) { say(err.name === "AbortError" ? NOT_THERE : `That folder can't be used. ${err.message}`, 7000); } if (panel === "setup") show("setup"); } }, "Choose"),
          ideas.folder.name === "Downloads" && ideas.folder.plain ? null : h("button", { type: "button", className: "small", onclick: async () => { await ideas.folder.useDownloads(); show("setup"); } }, "Downloads"))),
        h("p", {}, "Chrome won't let a page into Desktop or Downloads themselves. A folder inside one is fine.")] : []),
      h("label", { className: "setting" }, h("div", {}, h("div", {}, "Pedals stay down"), h("span", {}, "Press once to hold a pedal, and again to let it up")), h("input", { type: "checkbox", checked: input.latch, onchange: (e) => { input.setLatch(e.target.checked); store.set("latch", e.target.checked); } })),
      h("h3", {}, "Phrases"),
      slider("Pause", tracker.pause, 0.6, 6, 0.1, (v) => `${v.toFixed(1)} s`, (v) => { tracker.pause = v; store.set("pause", v); }),
      h("p", {}, "How long you stop before a phrase ends. Longer suits slow playing."),
      h("h3", {}, "Picture"),
      h("div", { className: "levels", role: "group", "aria-label": "Detail" }, ["auto", ...LEVELS].map((l) => h("button", { type: "button", "aria-pressed": String(detail.choice === l), onclick: () => { store.set(`detail-${look}`, l); detail.choose(l, store.get(`autoLevel-${look}`, 1)); show("setup"); } }, l[0].toUpperCase() + l.slice(1)))),
      h("p", {}, detail.choice === "auto" ? `Auto paints as richly as this computer can without troubling the sound. Now: ${LEVELS[detail.level]}.` : "This stays as you set it. If the picture stutters or the sound crackles, choose a lower one, or Auto."),
      h("h3", {}, "When you're away"),
      h("div", { className: "levels", role: "group", "aria-label": "Sleep after" }, [[2, "2 min"], [5, "5 min"], [15, "15 min"], [0, "Never"]].map(([m, name]) => h("button", { type: "button", "aria-pressed": String(sleep.after === m * 60), onclick: () => { sleep.after = m * 60; store.set("sleep", m); show("setup"); } }, name))),
      h("p", {}, "The scene goes dark and stops, to rest the computer. A note, a key or the mouse brings it back, and that first note is heard and kept like any other."),
      h("h3", {}, "Sound"),
      h("label", { className: "setting" }, h("div", {}, h("div", {}, "Steadier sound"), h("span", {}, "If it crackles. Adds a little delay, after a reload.")), h("input", { type: "checkbox", checked: engine.steady, onchange: (e) => { store.set("steady", e.target.checked); say("Reload the page to change it"); } })),
      h("p", {}, !engine.dropouts ? "This browser doesn't report dropouts." : engine.dropouts.count ? `The sound has dropped out ${engine.dropouts.count === 1 ? "once" : `${engine.dropouts.count} times`} since you came in, ${(engine.dropouts.seconds * 1000).toFixed(0)} ms in all.` : "No dropouts since you came in."),
      h("p", {}, "On the computer: A–K play, Z and X change octave, C and V touch, M is the sustain pedal."),
      h("h3", {}, "Shortcuts"),
      h("dl", { className: "keys" }, SHORTCUTS.flatMap(([k, what]) => [h("dt", {}, k), h("dd", {}, what)])),
      CREDITS()];
  },
};
// what: a panel's name, or null to close it.
function show(what) {
  const p = $("panel"), top = p.scrollTop, same = panel === what;
  const f = same && p.contains(document.activeElement) ? document.activeElement : null, had = f && (f.getAttribute("aria-label") || f.textContent);
  if (!what) { p.hidden = true; panel = null; input.learning = null; } else {
    if (bar.idea && !bar.working) bar.hide();
    panel = what;
    p.replaceChildren(...PANELS[what]().filter(Boolean));
    p.setAttribute("aria-label", what === "world" ? "Weather" : what);
    p.hidden = false; body.classList.remove("playing");
    p.scrollTop = same ? top : 0;
    // Rebuilt under the player's hands: put the focus back where it was.
    if (had) [...p.querySelectorAll("button, input")].find((e) => (e.getAttribute("aria-label") || e.textContent) === had)?.focus({ preventScroll: true });
  }
  for (const b of document.querySelectorAll("[data-panel]")) b.setAttribute("aria-expanded", String(b.dataset.panel === panel));
}
function back(way) {
  const s = ideas[way]();
  if (!s) return say(way === "undo" ? "Nothing to undo" : "Nothing to redo");
  if (bar.idea && s.gone === bar.idea && !ideas.has(bar.idea)) bar.hide();
  if (s.idea && s.idea === bar.idea) bar.refresh();
  work.panel.update();
  if (s.idea?.timeline) { if (s.idea === work.piece) work.undone(); else pieces.store(s.idea); }
  if (panel === "ideas") show("ideas");
  relabel();
  say(`${way === "undo" ? "Undid" : "Redid"} ${s.what}${s.idea && s.idea !== bar.idea && s.idea !== work.piece ? `, in ${s.idea.name}` : ""}`);
}
function letGo(idea) { for (const p of tracker.phrases) if (p.idea === idea) p.idea = null; ideas.remove(idea); }
// A few silent notes, so moving Response shows what it does.
let demoAt = 0;
function demo() {
  if (now() - demoAt < 0.35) return;
  demoAt = now();
  const n = 45 + Math.floor(Math.random() * 14);
  for (const k of [n, n + 7, n + 16]) { visit([0x90, k, 92], undefined, 2); setTimeout(() => visit([0x80, k, 0], undefined, 2), 450); }
  feel.drive = Math.min(1.6, feel.drive + 0.35 * feel.response);
}
for (const b of document.querySelectorAll("[data-panel]")) b.addEventListener("click", () => { show(panel === b.dataset.panel ? null : b.dataset.panel); });
$("keep").addEventListener("click", (e) => { press(); if (e.detail) $("keep").blur(); });
$("world").addEventListener("pointerdown", () => { if (panel) show(null); });
// Turned on here it runs by itself, unless something's playing back: then it goes by that.
const ticking = () => (bar.idea ? bar.clicks : ideas.clicking);
function metronome() { if (!bar.idea) { work.tick(); return ideas.clicking; } const on = !ticking(); ideas.setClicking(on); if (on && !ideas.playing && !work.piece) click.start(now()); if (bar.idea) bar.lit(); work.lit(); return on; }
// What a metronome that listens is doing, in words.
const hears = () => {
  const how = click.mode === "follow" ? "It keeps up as you speed up or slow down, and goes quiet when you stop." : "Then it stays at that tempo until you turn it off.";
  return !click.ears ? `Silent at first. It listens as you play, and joins in when it's sure of your tempo. ${how}` : click.tempo ? `Going with you at ${click.tempo} BPM. ${how}` : `Listening. Play, and it joins in when it's sure of your tempo. ${how}`;
};
click.changed = () => { const p = $("hears"); if (p) p.textContent = hears(); };
bar.ticked = () => { if (panel === "sound") show("sound"); };
// The keys, with a piece open. at: nothing else wants the arrows.
function workKey(e, k, at) {
  const row = work.wide && (work.panel.only || (work.panel.chosen.size ? work.panel.last : null));
  if (k === "Space") { e.preventDefault(); if (!e.repeat) { show(null); if (e.shiftKey) work.start(); else if (ideas.playing) ideas.stop(); else if (row && !pieces.playing) work.panel.hear(row); else work.toggle(); } }
  else if (row && at && (k === "ArrowUp" || k === "ArrowDown")) { e.preventDefault(); work.panel.step(k === "ArrowUp" ? -1 : 1); }
  else if (row && at && (k === "Delete" || k === "Backspace")) { e.preventDefault(); work.panel.remove(); }
  else if (k === "KeyQ" && !e.repeat) work.steady(!work.piece.steady);
  else if (k === "KeyR" && !e.repeat) work.tick();
  else if (at && (k === "ArrowLeft" || k === "ArrowRight")) { e.preventDefault(); const d = k === "ArrowLeft" ? -1 : 1; if (!work.nudge(d * (e.shiftKey ? work.piece.meter : 1))) work.skip(d); }
  else if (at && (k === "ArrowUp" || k === "ArrowDown")) { e.preventDefault(); work.climb(k === "ArrowUp" ? -1 : 1); }
  else if (at && (k === "Delete" || k === "Backspace")) { e.preventDefault(); work.remove(); }
}
const taken = (t) => t.matches?.("input:not([type=range]):not([type=checkbox]), textarea, select, summary, a, button:not([role=slider], .idea, .take)") && t.id !== "keep";
addEventListener("keydown", (e) => {
  if (e.key === "Escape") { if (panel) show(null); else if (work.pop) work.float(); else if (work.panel.chosen.size) { ideas.stop(); work.panel.choose(null); } else if (work.chosen) work.roll.pick(null); else if (work.piece && work.track) work.choose(null); else if (work.piece) { if (work.wide) work.aim(false); } else if (!bar.idea) ideas.stop(); else if (bar.settings) bar.float(); else if (bar.working) say("Done puts it away"); else bar.hide(); return; }
  const z = e.key.toLowerCase();
  if (open && (e.ctrlKey || e.metaKey) && !e.altKey && (z === "z" || z === "y") && !e.target.matches?.("input:not([type=range]):not([type=checkbox]), textarea")) { e.preventDefault(); return back(z === "y" || e.shiftKey ? "redo" : "undo"); }
  if (!open || e.ctrlKey || e.metaKey || e.altKey || taken(e.target)) return;
  const at = e.target === body || e.target.id === "keep", k = e.code;
  if (work.piece) return workKey(e, k, at || e.target.matches?.(".idea, .take"));
  if (k === "Space") {
    e.preventDefault(); if (e.repeat) return;
    // Nothing's open: hear what was just played.
    if (!bar.idea) { if (ideas.playing) return ideas.stop(); show(null); return recent.hear(); }
    if (e.shiftKey) bar.toggle(bar.whole ? 0 : bar.idea.from); else bar.toggle();
  } else if (k === "KeyQ" && !e.repeat) { if (bar.idea) { const n = bar.next(); say(n || "There's only one way to hear this one"); } }
  else if (k === "KeyR" && !e.repeat) { if (bar.idea) say(!bar.tempo && !click.running ? "No clear beat here for the metronome" : bar.tick() ? "Metronome on, over playback" : "Metronome off"); else metronome(); }
  else if (at && bar.idea && (k === "ArrowLeft" || k === "ArrowRight")) { e.preventDefault(); bar.skip(k === "ArrowLeft" ? -1 : 1); }
  else if (at && bar.idea && (k === "ArrowUp" || k === "ArrowDown")) { e.preventDefault(); bar.expand(k === "ArrowUp"); }
});
for (const t of ["pointermove", "pointerdown"]) addEventListener(t, (e) => { if (e.pointerType === "mouse" && (e.movementX || e.movementY || t === "pointerdown") && !input.touches.size) body.classList.remove("playing"); });

function setMood(id) { mood = id; store.set("mood", id); world?.setMood(id); feel.played = 0; }
function setSound(p) {
  // With a track armed it's the track's: an empty one takes it, and one that has something on it keeps its own.
  const part = work.piece?.parts.find((x) => x.id === work.armed);
  if (part && work.piece.placed.some((i) => i.part === part.id)) return say("The armed track keeps its own instrument. Change it under the track's name", 5000);
  if (part) { setTrack(part, { name: soundName(p), patch: p.patch }); work.refresh(); }
  store.set("sound", p.id);
  ideas.endTake();   // a take has one sound
  tracker.setSound({ name: soundName(p), patch: p.patch }, now());
  engine.setPatch(p.patch);
  // A track with another sound needs a second piano. Better now than once it's being played to.
  if (bar.working && engine.running) engine.second([bar.idea.sound.patch, ...(JSON.stringify(p.patch) === JSON.stringify(bar.idea.sound.patch) ? [] : [p.patch])]).then(() => ideas.renew());
}

// ---- coming in --------------------------------------------------------------
for (const [id, m] of Object.entries(MOODS)) {
  const b = h("button", { type: "button", className: "mood", onclick: () => enter(id), onpointerenter: () => { if (!open) world?.setMood(id); }, onfocus: () => { if (!open) world?.setMood(id); } }, h("b", {}, m.name), h("span", {}, m.about));
  b.mood = m;
  $("moods").append(b);
}
const showLooks = () => { for (const b of $("moods").children) b.lastChild.textContent = LOOKS[look]?.night ? b.mood.night : b.mood.about; $("looks").replaceChildren(...Object.entries(LOOKS).map(([id, l]) => h("button", { type: "button", "aria-pressed": String(id === look), onclick: () => { setLook(id); showLooks(); } }, l.name))); };

engine.volume = store.get("volume", 0.9);
engine.onError = (m) => say(m, 9000);
engine.onMeter = null;
const loaded = engine.load((p) => { $("load").textContent = `Bringing in the piano… ${Math.round(p * 100)}%`; }).then(() => { $("load").textContent = "The piano is ready."; });
loaded.catch((err) => { console.error(err); $("load").textContent = "The piano couldn't be loaded. Check the connection and reload the page."; });

let entering = false;
async function enter(id) {
  setMood(id);
  for (const [i, b] of [...$("moods").children].entries()) b.setAttribute("aria-pressed", String(Object.keys(MOODS)[i] === id));
  engine.wake();   // inside the click, while the piano may still be on its way
  if (entering) return;
  entering = true;
  try {
    await loaded;
    const p = engine.info.presets.find((x) => x.id === store.get("sound", "init")) || engine.info.presets[0];
    $("load").textContent = "Opening the lid…";
    await engine.start(p.patch);
    tracker.setSound({ name: soundName(p), patch: p.patch }, now());
    open = true;
    $("welcome").classList.add("gone"); $("controls").hidden = false; document.activeElement?.blur();
    if (click.starts === "now") ideas.setClicking(false);   // it never begins by itself
    home(); say("Play. What you play is kept as you go", 5000);
    input.connect();
  } catch (err) { console.error(err); entering = false; $("load").textContent = `The piano couldn't start. ${err.message}`; }
}

// ---- time passing ------------------------------------------------------------
// A piece goes round until it's stopped, or until nobody's been there for a while.
setInterval(() => { if (ideas.playing?.piece && sleep.after && now() - hand > Math.max(sleep.after, ideas.playing.seconds + 5)) ideas.stop(); if ((pieces.playing?.region || pieces.playing?.open) && sleep.after && now() - hand > Math.max(sleep.after, 120)) pieces.stop(); if (sleep.tick(now(), !!ideas.playing || !!pieces.playing)) { body.classList.add("asleep"); if (click.running) { ideas.setClicking(false); work.lit(); } } tracker.tick(now()); if (body.classList.contains("playing") && now() - lastSeen > tracker.pause + 4) body.classList.remove("playing"); }, 200);

// Fast screens are drawn on every second or third refresh (60 to 90 a second):
// the rest would only take from the piano.
let last = 0, every = 1, turn = 0;
const gaps = [];
let before = 0;
function pace(t) {
  if (gaps.length < 40) { if (before && t - before < 60) gaps.push(t - before); before = t; if (gaps.length === 40) { gaps.sort((a, b) => a - b); every = Math.max(1, Math.round(1000 / gaps[20] / 70)); } }
}
// How richly to paint. A level that has held for a while is where the next visit starts.
let holding;
detail = new Detail((level) => {
  world?.setDetail(level);
  clearTimeout(holding);
  if (chosen(look) === "auto") { const key = `autoLevel-${look}`; holding = setTimeout(() => store.set(key, level), level > store.get(key, 1) ? 12000 : 0); }
  if (panel === "setup") show("setup");
}, { choice: "auto", start: 1 });
setLook(LOOKS[store.get("look", "photo")] ? store.get("look", "photo") : "photo", { keep: false });
if (world) { world.settings.light = store.get("light", "side"); world.setMood(mood); Object.assign(world.now, MOODS[mood]); }
showLooks();
engine.onDropout = (s) => { console.info(`The sound dropped out for ${(s * 1000).toFixed(0)} ms`); detail.dropout(); };
function frame(t) {
  // Asleep and still: paint nothing. The canvas keeps its last picture.
  painting = !sleep.still(now());
  if (!painting) return;
  requestAnimationFrame(frame);
  pace(t);
  if (turn++ % (every * detail.skip)) return;
  const raw = t - last, dt = Math.min(0.1, raw / 1000 || 0.016) * sleep.speed(now());
  last = t;
  bar.frame(); recent.frame(); work.frame(Math.min(0.1, raw / 1000 || 0.016));
  feel.step(dt);
  if (!world) return;
  try {
    for (const w of [leaving, world]) if (w) { w.step(dt, feel); w.draw(); }
    handOver();
  } catch (err) { return failed(err, look); }
  if (gaps.length === 40 && world.ready && !leaving && !world.jobs?.length) detail.frame(raw, gaps[20] * every, world.takeGpu());
}
requestAnimationFrame(frame);
document.addEventListener("visibilitychange", () => { detail.frames = detail.late = detail.calm = 0; });

// For the browser test, and for poking at from the console.
window.flowstation = { engine, tracker, ideas, pieces, work, recent, begin, get world() { return world; }, setLook, feel, input, bar, click, openAll, detail, sleep, get painting() { return painting; }, play, keep, press, scratch, enter };
