// flowStation: puts the instrument, the capture and the world together.
import { h, time, store } from "./dom.js";
import { Engine } from "./engine.js";
import { Feel } from "./feel.js";
import { Ideas } from "./ideas.js";
import { Input, keepName } from "./input.js";
import { Tracker, slice } from "./phrases.js";
import { Lake, MOODS } from "./world/lake.js";

const $ = (id) => document.getElementById(id), body = document.body;
const now = () => performance.now() / 1000;
const engine = new Engine(body.dataset.engine), feel = new Feel(), tracker = new Tracker({ pause: store.get("pause", 2) });
engine.wasmSize = Number(body.dataset.wasmSize) || 0;
let open = false, response = store.get("response", 1), panel = null, mood = store.get("mood", "soothing"), lastSeen = 0;

// ---- small messages -----------------------------------------------------------
let toastTimer;
function say(text, ms = 2600) { $("toast").textContent = text; $("toast").classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("on"), ms); }

// ---- the world --------------------------------------------------------------
let world = null;
try { world = new Lake($("world"), { reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches }); }
catch (err) { console.error(err); $("lead").textContent = "This browser can't paint the lake (it needs WebGL 2), but you can still play and keep ideas."; }

function visit(b, at, source = 0) {   // a MIDI message, as the world and its weather feel it
  const st = b[0] & 0xf0, key = (source << 12) | ((b[0] & 15) << 7) | b[1];
  if (st === 0x90 && b[2] > 0) { world?.note(b[1], b[2], at, key); feel.note(b[1], b[2] * response); }
  else if (st === 0x80 || st === 0x90) { world?.release(key); feel.off(b[1]); }
  else if (st === 0xb0 && b[1] === 64) world?.setPedal(b[2] >= 40);
}

// ---- playing ----------------------------------------------------------------
function play(b, { at, time: stamp } = {}) {
  if (!open) return;
  engine.midi(b[0] === 0x91 || b[0] === 0x81 ? [b[0] - 1, b[1], b[2]] : b);
  tracker.midi(stamp ? stamp / 1000 : now(), b[0] === 0x91 || b[0] === 0x81 ? [b[0] - 1, b[1], b[2]] : b);
  visit(b, at);
  if ((b[0] & 0xf0) === 0x90 && b[2] > 0) { lastSeen = now(); if (!panel) body.classList.add("playing"); }
}
function keep() {
  if (!open) return;
  const r = tracker.keep(now());
  if (!r) return say("Nothing to keep yet. Play something first.");
  if (r.waiting) { $("keep").classList.add("waiting"); $("keep").textContent = "Keeping"; return say("Keeping this one when you finish it"); }
  kept(r);
}
function kept({ idea, reached }) {
  const fresh = !ideas.list.includes(idea), p = tracker.phrases.find((x) => x.idea === idea);
  if (fresh) ideas.add(idea, p && `p${p.id}`);
  else if (reached) ideas.touch(idea);
  const s = slice(idea).seconds, more = idea.starts.some((t) => t < idea.from - 0.001);
  say(fresh ? `Kept ${time(s)}${more ? ". Press again to start a phrase earlier" : ""}` : reached ? `Now starts a phrase earlier: ${time(s)}` : "That's as far back as it goes", 4200);
}
tracker.onEnd = (p) => {
  $("keep").classList.remove("waiting"); $("keep").textContent = "Keep";
  if (p.keep) queueMicrotask(() => { if (!p.idea) { const r = tracker.keep(now()); if (r && !r.waiting) kept(r); } });
  lanterns();
};
tracker.onStart = () => lanterns();

const input = new Input({ play, keep, note: say });
input.keepBy = store.get("keepBy", null);
input.keyboard(() => open);
input.water($("world"), () => open);
input.onMidi = () => { if (panel === "setup") show("setup"); if (input.midi.state === "on") say(`${input.midi.names[0]} is ready`); };

const ideas = new Ideas({
  engine, say,
  changed: (what) => { lanterns(); if (what !== "name" && (panel === "ideas" || typeof panel === "object") && panel) show(panel); label(); },
  playNote: (b) => visit(b, undefined, 1),
  stopNotes: () => { if (world) { for (const r of world.ripples) if (r.key >> 12 === 1) r.held = false; world.setPedal(false); } feel.held.clear(); },
});

// ---- lanterns: a phrase each, with a button over each so it can be touched --------
const buttons = new Map();
function lanterns() {
  const cur = tracker.current, list = [];
  if (cur) list.push({ id: `p${cur.id}`, live: true, seconds: now() - cur.start, phrase: cur });
  const recent = tracker.phrases.filter((p) => !p.idea).slice(-7).reverse();
  for (const p of recent) list.push({ id: `p${p.id}`, seconds: p.end - p.start, phrase: p, playing: !!p.draft && ideas.playing?.idea === p.draft });
  for (const i of ideas.list.slice(0, 7)) list.push({ id: i.lantern && tracker.phrases.some((p) => p.idea === i) ? i.lantern : i.id, kept: true, seconds: i.to - i.from, idea: i, playing: ideas.playing?.idea === i });
  world?.setLanterns(list);
  const seen = new Set();
  for (const l of list) {
    if (l.live) continue;
    seen.add(l.id);
    let b = buttons.get(l.id);
    if (!b) {
      b = h("button", { type: "button", className: "lantern" }, h("span"));
      b.addEventListener("click", () => openLantern(b.item));
      buttons.set(l.id, b); $("lanterns").append(b);
    }
    b.item = l;
    const text = l.kept ? `${l.idea.name}, ${time(l.seconds)}` : `${time(l.seconds)}, not kept`;
    b.firstChild.textContent = text; b.setAttribute("aria-label", text);
  }
  for (const [id, b] of buttons) if (!seen.has(id)) { b.remove(); buttons.delete(id); }
}
function openLantern(l) {
  const idea = l.idea || (l.phrase.draft ??= tracker.ideaFor(l.phrase));
  ideas.play(idea);
  show({ idea, phrase: l.phrase });
}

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

const PANELS = {
  world: () => {
    const s = world?.settings || { ...MOODS[mood] };
    const day = (v) => (v < 0.2 ? "Morning" : v < 0.5 ? "Gold" : v < 0.8 ? "Dusk" : "Night");
    return [h("h2", {}, "Weather"),
      h("div", { className: "choices" }, Object.entries(MOODS).map(([id, m]) => h("button", { type: "button", "aria-pressed": String(id === mood), onclick: () => { setMood(id); show("world"); } }, m.name))),
      h("h3", {}, "Shape it"),
      slider("Time of day", s.day, 0, 1, 0.01, day, (v) => { s.day = v; feel.played = 0; }),
      slider("Cloud", s.cover, 0, 1, 0.01, pct, (v) => { s.cover = v; s.storm = Math.max(0, (v - 0.7) * 2.8); }),
      slider("Wind", s.wind, 0, 1, 0.01, pct, (v) => { s.wind = v; }),
      slider("Mist", s.mist, 0, 1, 0.01, pct, (v) => { s.mist = v; }),
      slider("Response", response, 0.3, 1.7, 0.05, pct, (v) => { response = v; store.set("response", v); }),
      h("label", { className: "setting" }, h("span", {}, "The day passes as you play"), h("input", { type: "checkbox", checked: !s.hold, onchange: (e) => { s.hold = !e.target.checked; } }))];
  },
  sound: () => {
    const id = store.get("sound", "init"), all = engine.info?.presets || [], pick = (p) => h("button", { type: "button", "aria-pressed": String(p.id === id), onclick: () => { setSound(p); show("sound"); } }, soundName(p));
    return [h("h2", {}, "Sound"), slider("Volume", engine.volume, 0, 1, 0.01, pct, (v) => { engine.setVolume(v); store.set("volume", v); }),
      h("h3", {}, "Pianos and rooms"), h("div", { className: "choices" }, FEATURED.map((f) => all.find((p) => p.id === f)).filter(Boolean).map(pick)),
      h("h3", {}, "Stranger"), h("div", { className: "choices" }, all.filter((p) => !FEATURED.includes(p.id)).map(pick))];
  },
  ideas: () => [h("h2", {}, "Ideas"),
    ...(ideas.list.length ? ideas.list.map((i, k) => ideas.card(i, { kept: true, withStrip: k === 0 && ideas.list.length === 1, onRemove: () => letGo(i) })) : [h("p", {}, "Nothing kept yet. Everything you play is caught; when you like something, press Keep.")]),
    ideas.list.length ? h("p", {}, "Touch a lantern to change where its idea starts. Ideas stay in this browser until you let them go.") : null],
  setup: () => {
    const m = input.midi, words = { on: `Playing: ${m.names.join(", ")}`, none: "No MIDI keyboard found. Plug one in and it will connect by itself.", blocked: "MIDI was blocked. Allow it for this page in the browser's site settings, then reload.", unsupported: "This browser has no MIDI. Chrome, Edge and Firefox do.", off: "Not connected yet." };
    const learn = h("button", { type: "button", className: "small", onclick: () => { learn.textContent = "Press it now…"; input.learning = (k) => { store.set("keepBy", k); show("setup"); say(`${keepName(k)} now keeps ideas, and doesn't sound`); }; } }, input.keepBy ? "Change" : "Choose a key or pedal");
    return [h("h2", {}, "Setup"), h("p", {}, words[m.state]),
      h("div", { className: "setting" }, h("div", {}, h("div", {}, "Keep from the keyboard"), h("span", {}, input.keepBy ? `${keepName(input.keepBy)}, or the space bar` : "The space bar works too")), learn),
      input.keepBy ? h("button", { type: "button", className: "small", onclick: () => { input.keepBy = null; store.set("keepBy", null); show("setup"); } }, "Use only the space bar") : null,
      h("h3", {}, "Phrases"),
      slider("Pause", tracker.pause, 0.6, 6, 0.1, (v) => `${v.toFixed(1)} s`, (v) => { tracker.pause = v; store.set("pause", v); }),
      h("p", {}, "How long you stop before a phrase ends. Longer suits slow playing."),
      h("p", {}, "On the computer: A–K play, Z and X change octave, C and V touch, M is the sustain pedal."),
      CREDITS()];
  },
};
// what: a panel's name, or { idea, phrase } for a lantern's card.
function show(what) {
  const p = $("panel"), top = p.scrollTop, same = panel === what || (what?.idea && panel?.idea === what.idea);
  const f = same && p.contains(document.activeElement) ? document.activeElement : null, had = f && (f.getAttribute("aria-label") || f.textContent);
  if (panel && !what) { p.hidden = true; panel = null; input.learning = null; } else if (what) {
    panel = what;
    if (typeof what === "string") p.replaceChildren(...PANELS[what]().filter(Boolean));
    else {
      const isKept = ideas.list.includes(what.idea);
      p.replaceChildren(ideas.card(what.idea, { kept: isKept, withStrip: true, onRemove: () => { letGo(what.idea); show(null); }, onKeep: () => { if (what.phrase) what.phrase.idea = what.idea; kept({ idea: what.idea }); } }));
    }
    p.setAttribute("aria-label", typeof what === "string" ? { world: "Weather" }[what] || what : "Phrase");
    p.hidden = false; body.classList.remove("playing");
    p.scrollTop = same ? top : 0;
    // Rebuilt under the player's hands: put the focus back where it was.
    if (had) [...p.querySelectorAll("button, input")].find((e) => (e.getAttribute("aria-label") || e.textContent) === had)?.focus({ preventScroll: true });
  }
  for (const b of document.querySelectorAll("[data-panel]")) b.setAttribute("aria-expanded", String(b.dataset.panel === panel));
}
function letGo(idea) { for (const p of tracker.phrases) if (p.idea === idea) { p.idea = null; p.draft = idea; } ideas.remove(idea); say("Let go"); }
function label() { document.querySelector('[data-panel="ideas"]').textContent = ideas.list.length ? `Ideas (${ideas.list.length})` : "Ideas"; }
for (const b of document.querySelectorAll("[data-panel]")) b.addEventListener("click", () => { show(panel === b.dataset.panel ? null : b.dataset.panel); });
$("keep").addEventListener("click", (e) => { keep(); if (e.detail) $("keep").blur(); });
$("world").addEventListener("pointerdown", () => { if (panel) show(null); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && panel) show(null); });
for (const t of ["pointermove", "pointerdown"]) addEventListener(t, (e) => { if (e.pointerType === "mouse" && (e.movementX || e.movementY || t === "pointerdown") && !input.touches.size) body.classList.remove("playing"); });

function setMood(id) { mood = id; store.set("mood", id); world?.setMood(id); feel.played = 0; }
function setSound(p) {
  store.set("sound", p.id);
  tracker.setSound({ name: soundName(p), patch: p.patch }, now());
  engine.setPatch(p.patch);
}

// ---- coming in --------------------------------------------------------------
for (const [id, m] of Object.entries(MOODS)) {
  const b = h("button", { type: "button", className: "mood", onclick: () => enter(id), onpointerenter: () => { if (!open) world?.setMood(id); }, onfocus: () => { if (!open) world?.setMood(id); } }, h("b", {}, m.name), h("span", {}, m.about));
  $("moods").append(b);
}
world?.setMood(mood); if (world) Object.assign(world.now, MOODS[mood]);
engine.volume = store.get("volume", 0.9);
engine.onError = (m) => say(m, 9000);
engine.onMeter = null;
const loaded = engine.load((p) => { $("load").textContent = `Bringing in the piano… ${Math.round(p * 100)}%`; }).then(() => { $("load").textContent = "The piano is ready."; });
loaded.catch((err) => { console.error(err); $("load").textContent = "The piano couldn't be loaded. Check the connection and reload the page."; });

let entering = false;
async function enter(id) {
  setMood(id);
  for (const [i, b] of [...$("moods").children].entries()) b.setAttribute("aria-pressed", String(Object.keys(MOODS)[i] === id));
  engine.ctx ??= new AudioContext({ latencyHint: "interactive" });   // inside the click, while the piano may still be on its way
  engine.ctx.resume().catch(() => {});
  if (entering) return;
  entering = true;
  try {
    await loaded;
    const p = engine.info.presets.find((x) => x.id === store.get("sound", "init")) || engine.info.presets[0];
    $("load").textContent = "Opening the lid…";
    await engine.start(p.patch);
    tracker.setSound({ name: soundName(p), patch: p.patch }, now());
    open = true;
    $("welcome").classList.add("gone"); $("controls").hidden = false; $("keep").hidden = false;
    document.activeElement?.blur();
    label(); lanterns();
    say("Play. When you like something, press Keep or the space bar.", 6000);
    input.connect();
  } catch (err) { console.error(err); entering = false; $("load").textContent = `The piano couldn't start. ${err.message}`; }
}

// ---- time passing ------------------------------------------------------------
setInterval(() => { tracker.tick(now()); if (body.classList.contains("playing") && now() - lastSeen > tracker.pause + 4) body.classList.remove("playing"); }, 200);

let last = 0, slow = 0, frames = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (t - last) / 1000 || 0.016), raw = t - last;
  last = t;
  ideas.frame();
  feel.step(dt);
  if (!world) return;
  if (tracker.current) { const l = world.lanterns.find((x) => x.live); if (l) l.seconds = now() - tracker.current.start; }
  world.step(dt, feel);
  world.draw();
  for (const l of world.lanterns) { const b = buttons.get(l.id); if (b && l.at) b.style.transform = `translate(${(l.at.x * innerWidth).toFixed(1)}px, ${((1 - l.at.y) * innerHeight).toFixed(1)}px)`; }
  // Too slow for a second and a half: paint with fewer strokes on a smaller canvas.
  if (raw < 250) { slow = slow * 0.96 + raw * 0.04; if (++frames > 90 && slow > 23 && world.quality > 0.2) { world.quality *= 0.72; world.size = null; frames = 0; slow = 16; } }
}
requestAnimationFrame(frame);
document.addEventListener("visibilitychange", () => { frames = 0; slow = 16; });

// For the browser test, and for poking at from the console.
window.flowstation = { engine, tracker, ideas, world, feel, input, play, keep, enter };
