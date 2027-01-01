// Plays the built page in headless Chromium: sound comes out, ideas are kept, pieces from before open,
// files are good, and the sky paints, or there's a picture of it. (A piece and its tracks: timeline.cjs.)
//   node tests/browser.cjs [dist] [test-out]
const http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert/strict");
let pw; try { pw = require("playwright"); } catch { pw = require("/opt/npm-tools/node_modules/playwright"); }
const dist = path.resolve(process.argv[2] || "dist"), out = path.resolve(process.argv[3] || "test-out");
fs.mkdirSync(out, { recursive: true });
const types = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json" };
// The built page's files, by the address each is asked for. Only these can be had: a request is
// looked up here, and never becomes a path.
const files = new Map(fs.readdirSync(dist, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath ?? e.path, e.name)).map((f) => [`/preview/${path.relative(dist, f).split(path.sep).join("/")}`, f]));
files.set("/preview/", path.join(dist, "index.html"));
const server = http.createServer((q, r) => {
  const f = files.get(q.url.split("?")[0]);
  if (!f) return r.writeHead(404).end();
  r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }).end(fs.readFileSync(f));
});
const step = (s) => console.log("·", s);
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/preview/`;   // in a folder, as on Pages
  const exe = "/opt/pw-browsers/chromium";
  const browser = await pw.chromium.launch({ ...(fs.existsSync(exe) ? { executablePath: exe } : { channel: "chromium" }),   // the full browser: its headless shell closed itself on reload in CI
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=user-gesture-required"] });
  const page = await browser.newPage({ viewport: { width: 960, height: 560 }, acceptDownloads: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.text())) errors.push(m.text()); });
  // A MIDI keyboard to play.
  await page.addInitScript(() => {
    if (!localStorage.getItem("flowstation:detail-aurora")) localStorage.setItem("flowstation:detail-aurora", '"light"');   // no graphics card here
    localStorage.setItem("flowstation:look", '"painted"'); localStorage.setItem("flowstation:mood", '"stormy"');   // from when there were other scenes: of no account now
    const port = { id: "test", name: "Test keyboard", state: "connected", onmidimessage: null };
    window.sendMidi = (...d) => port.onmidimessage({ data: new Uint8Array(d), timeStamp: performance.now() });
    window.midiReady = () => !!port.onmidimessage;
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([["test", port]]), onstatechange: null });
  });
  // Something under Files.
  const under = async (name) => { await page.getByRole("button", { name: "Menu", exact: true }).click(); await page.getByRole("button", { name: "Files", exact: true }).click(); if (name) await page.locator("#files").getByRole("button", { name, exact: true }).click(); };
  await page.goto(url);
  await page.waitForFunction(() => /ready/.test(document.getElementById("load").textContent), null, { timeout: 60000 });
  await page.waitForFunction(() => document.querySelector("#world canvas.up"), null, { timeout: 200000 }); await page.waitForTimeout(1700); await page.screenshot({ path: path.join(out, "1-welcome.png") });
  assert.equal(await page.evaluate(() => window.flowstation.world.settings.day), 1, "it opens on Still");
  // Keys a browser doesn't count leave it waiting; any other begins.
  await page.keyboard.press("Escape"); await page.keyboard.press("Shift"); await page.keyboard.press("Tab"); assert.equal(await page.evaluate(() => document.getElementById("welcome").className), "");
  await page.keyboard.press("g");
  await page.waitForFunction(() => document.getElementById("welcome").classList.contains("gone") && window.midiReady(), null, { timeout: 60000 });
  step("it opens on the sky, and the piano starts from the first key");

  await page.evaluate(() => { const f = window.flowstation, a = (window.meter = f.engine.ctx.createAnalyser()); a.fftSize = 8192; f.engine.out.connect(a);
    window.peak = () => { const d = new Float32Array(8192); a.getFloatTimeDomainData(d); return Math.max(...d.map(Math.abs)); };
    window.phrase = async (notes, len = 220, gap = 260) => { for (const n of notes) { sendMidi(0x90, n, 88); await new Promise((r) => setTimeout(r, len)); sendMidi(0x80, n, 60); await new Promise((r) => setTimeout(r, gap - len)); } }; f.tracker.pause = 2; });
  await page.evaluate(() => { sendMidi(0x90, 60, 100); sendMidi(0x90, 64, 100); sendMidi(0x90, 67, 100); });
  let live = 0;
  for (let i = 0; i < 20 && live <= 0.01; i++) { await page.waitForTimeout(100); live = await page.evaluate(() => window.peak()); }
  assert.ok(live > 0.01, `sound comes out (peak ${live})`);
  assert.ok(await page.evaluate(() => document.body.classList.contains("playing")), "the controls step aside");
  await page.waitForFunction(() => getComputedStyle(document.getElementById("controls")).opacity === "0", null, { timeout: 8000 });
  await page.screenshot({ path: path.join(out, "2-playing.png") });
  await page.evaluate(() => { for (const n of [60, 64, 67]) sendMidi(0x80, n, 60); });
  step(`sound comes out (peak ${live.toFixed(2)})`);

  await page.waitForFunction(() => window.flowstation.scratch.list.length === 1, null, { timeout: 15000 });
  await page.evaluate(() => window.phrase([48, 50, 52])); await page.waitForFunction(() => window.flowstation.scratch.list.length === 2, null, { timeout: 15000 });
  await page.evaluate(() => window.phrase([72, 74, 76, 79])); await page.waitForFunction(() => window.flowstation.scratch.list.length === 3, null, { timeout: 15000 });
  assert.deepEqual(await page.evaluate(() => window.flowstation.scratch.list.slice(0, 2).map((i) => i.events.filter(([, b]) => b[0] === 0x90).map(([, b]) => b[1]))), [[72, 74, 76, 79], [48, 50, 52]]);
  step("each phrase is an idea, with nothing of what came before it");
  const back = await page.evaluate(async () => { const f = window.flowstation, wait = (ms) => new Promise((r) => setTimeout(r, ms)); f.recent.hear(); let most = 0; for (let k = 0; k < 200 && most < 0.01; k++) { await wait(10); most = Math.max(most, window.peak()); } const caught = f.tracker.current; f.ideas.stop(); await wait(100); return { most, caught, lent: f.engine.lent }; });
  assert.ok(back.most > 0.01, `it's heard (${back.most})`); assert.equal(back.caught, null, "playback isn't captured"); assert.equal(back.lent, null, "the piano's given back"); await page.evaluate(() => document.body.classList.remove("playing")); await page.waitForTimeout(400); await page.screenshot({ path: path.join(out, "3-kept.png") });
  step("an idea is heard again, and isn't taken for playing");

  // The tempo of an idea whose beat wanders, and slows at the end. On a track it's held steady.
  const sway = await page.evaluate(async () => {
    const f = window.flowstation, events = []; let t = 0;
    for (let i = 0; i <= 64; i++) { const beat = i / 2, ps = beat % 4 === 0 ? [36, 60, 67] : beat % 1 ? [62 + (i % 5) * 2] : [48, 64], v = beat % 4 === 0 ? 88 : beat % 1 ? 52 : 68; for (const p of ps) events.push([t, [0x90, p, v]], [t + 0.24, [0x80, p, 0]]); t += (60 / 96 / 2) * (1 + 0.035 * Math.sin(i / 7)) * (beat > 27 ? 1 + 0.12 * (beat - 27) : 1); }
    events.sort((a, b) => a[0] - b[0]); const i = f.scratch.take({ start: 0, end: events.at(-1)[0], before: [], events, sound: f.tracker.sound }), tempo = await f.ideas.tempo(i); await f.begin(i);
    const uneven = (l) => { const o = [...new Set(l.filter(([, b]) => b[0] === 0x90).map(([t]) => Math.round(t * 1e4) / 1e4))].slice(1, 40), d = o.slice(1).map((t, k) => t - o[k]); return Math.max(...d) - Math.min(...d); }, p = f.work.piece;
    return { bpm: tempo.bpm, slower: tempo.parts.some((x) => x.kind === "slower"), own: uneven(events), even: uneven(f.pieces.plan.clips[0].events), piece: p.tempo, steady: p.steady, name: p.name };
  });
  assert.ok(sway.bpm >= 95 && sway.bpm <= 97 && sway.slower && sway.steady && sway.even < sway.own * 0.55 && Math.abs(sway.piece - 96) <= 1, JSON.stringify(sway));
  step(`the tempo of free playing is found (${sway.bpm} BPM), and held on a track (unevenness ${(sway.own * 1000).toFixed(0)} to ${(sway.even * 1000).toFixed(0)} ms)`);

  // Saving goes to the folder, once chosen, and into the piece's own folder each time.
  assert.equal(await page.evaluate(async () => { const root = await navigator.storage.getDirectory(); window.dir = await root.getDirectoryHandle("Ableton", { create: true }); window.asked = 0; window.showDirectoryPicker = async () => { window.asked++; return window.dir; }; return window.flowstation.ideas.folder.can; }), true);
  await under("Save"); await page.waitForFunction(() => /Saved to/.test(document.getElementById("toast").textContent), null, { timeout: 60000 });
  assert.ok(await page.evaluate(() => { const f = window.flowstation; return f.pieces.export(f.work.piece, { mix: true, tracks: false, midi: true }); }));
  const wrote = await page.evaluate(async () => { const o = {}, dirs = []; for await (const [d, dir] of window.dir.entries()) { dirs.push(d); for await (const [n, f] of dir.entries()) { const b = new Uint8Array(await (await f.getFile()).arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); o[n] = btoa(s); } } return { o, dirs, asked: window.asked }; });
  assert.equal(wrote.asked, 1); assert.deepEqual(wrote.dirs, [sway.name], "saved twice, it's still one folder"); assert.deepEqual(Object.keys(wrote.o).map((n) => path.extname(n)).sort(), [".json", ".mid", ".wav"]);
  const saved = {}; for (const [n, d] of Object.entries(wrote.o)) { fs.writeFileSync(path.join(out, n), Buffer.from(d, "base64")); saved[path.extname(n)] = Buffer.from(d, "base64"); }
  assert.equal(await page.evaluate(() => window.flowstation.engine.worker), null, "the renderer goes away again");
  const wav = saved[".wav"], rate = wav.readUInt32LE(24), frames = (wav.length - 44) / 6;
  let peak = 0, first = -1;
  for (let i = 0; i < frames; i++) { const v = Math.abs(wav.readIntLE(44 + i * 6, 3)) / 8388608; if (v > peak) peak = v; if (first < 0 && v > 0.002) first = i; }
  assert.ok(peak > 0.01 && peak < 1, `WAV level (${peak})`); assert.ok(first / rate < 0.05, `the WAV starts on the first note (${first / rate}s)`); assert.equal(saved[".mid"].toString("latin1", 0, 4), "MThd"); assert.equal(JSON.parse(saved[".json"]).timeline, 1);
  step(`the files are good (${(frames / rate).toFixed(1)} s, peak ${peak.toFixed(2)}, first sound at ${((first / rate) * 1000).toFixed(0)} ms)`);

  // What's stored from before there were tracks: an idea, and a looped piece with a track played over it.
  await page.evaluate(async () => {
    const f = window.flowstation, sound = f.tracker.sound, on = (n) => [0x90, n, 84], off = (n) => [0x80, n, 0], line = (ns) => ns.flatMap((n, k) => [[k * 0.5, on(n)], [k * 0.5 + 0.3, off(n)]]), given = Array.from({ length: 14 }, (_, k) => k * 0.5), plain = (ns) => ({ events: line(ns), before: [], starts: [0], from: 0, to: 1.801, length: 1.801, sound, given, onBar: true, meter: 4, times: 1 });
    f.work.hide(); f.ideas.add(plain([60, 62, 64, 65]), { name: "Old idea" });
    f.ideas.add({ ...plain([48, 50, 52, 53]), piece: true, loop: { bars: 1, times: 4, take: 1 }, layers: [{ name: "Over it", sound: { ...sound, name: "Other" }, events: line([72, 74, 76]), before: [], length: 2, zero: 0, cycle: 2, loops: 1 }] }, { name: "Round" });
    await new Promise((r) => setTimeout(r, 300)); window.stored = (name) => new Promise((y) => { const r = indexedDB.open("flowstation"); r.onsuccess = () => { const q = r.result.transaction("ideas").objectStore("ideas").getAll(); q.onsuccess = () => y(JSON.stringify(q.result.find((i) => i.name === name))); }; }); window.was = await window.stored("Round");
  });
  await under("Open…"); await page.screenshot({ path: path.join(out, "4-projects.png") });
  await page.locator(".shelf .open", { hasText: "Round" }).click(); await page.waitForFunction(() => window.flowstation.work.piece?.name === "Round");
  let looped = await page.evaluate(async () => { const f = window.flowstation, p = f.work.piece; return { on: p.parts.filter((x) => p.placed.some((i) => i.part === x.id)).map((x) => x.sound.name), region: p.region, same: (await window.stored("Round")) === window.was, n: f.pieces.list.length }; });
  assert.equal(looped.on.length, 2); assert.equal(looped.on[1], "Other"); assert.deepEqual(looped.region, { from: 0, to: 4, on: true }); assert.ok(looped.same, "the looped one is as it was");
  const again2 = await page.evaluate(async () => { const f = window.flowstation, p = f.work.piece, i = f.ideas.list.find((x) => x.name === "Round"); f.work.hide(); await f.openLooped(i); const same = f.work.piece === p; f.work.hide(); f.menu.choose(); const listed = [...document.querySelectorAll(".shelf .open b")].filter((b) => b.textContent === "Round").length; f.pieces.remove(p); const after = [...document.querySelectorAll("#opener h3")].map((x) => x.textContent); f.ideas.undo(); f.menu.opener.close(); return { same, n: f.pieces.list.length, listed, after }; });
  assert.deepEqual(again2, { same: true, n: looped.n, listed: 1, after: ["Looped projects, from before"] }, "opened again it's the same piece, listed once; let go of, the looped one can be opened again");
  // The same from a file that was saved then, and a MIDI file.
  const opened = await page.evaluate(async (midi) => {
    const f = window.flowstation, i = f.ideas.list.find((x) => x.name === "Round"), t = (x, n) => ({ name: n, instrument: { synth: "piano", name: x.sound.name, patch: x.sound.patch }, muted: false, from: 0, to: 1.801, starts: [0], length: x.length, before: [], events: x.events, zero: x.zero, cycle: x.cycle, loops: x.loops });
    const json = { flowstation: 1, id: "px", name: "From a file", created: 1, steady: false, times: 1, meter: 4, given: i.given, onBar: true, piece: true, loop: i.loop, tracks: [t(i, "One"), t(i.layers[0], "Two")] }, n = f.ideas.list.length;
    await f.openAll([["x/piece.json", new TextEncoder().encode(JSON.stringify(json))]]); const p = f.work.piece, o = { name: p.name, placed: p.placed.length, shelved: f.ideas.list.length - n }; f.pieces.remove(p); f.work.hide();
    await f.openAll([["tune.mid", Uint8Array.from(atob(midi), (c) => c.charCodeAt(0))]]); const tune = f.recent.targets[0]; o.midi = tune?.name; o.alone = f.recent.on && !f.work.piece && f.recent.chosen.has(tune); f.ideas.stop(); f.recent.remove([tune]); return o;
  }, saved[".mid"].toString("base64"));
  assert.ok(opened.name === "From a file" && opened.placed >= 2 && opened.shelved === 0 && opened.midi && opened.alone, JSON.stringify(opened));
  step("a looped piece from before opens on tracks, from here or a file, and is itself left alone");

  // One that listens: silent until it's sure, then in time with the playing, and what's kept knows its beats.
  const ears = await page.evaluate(async () => {
    const f = window.flowstation, C = f.click, wait = (t) => new Promise((r) => setTimeout(r, t)), hits = [], o = {}, panel = document.querySelector("#recent .met .small"), button = (name) => [...document.querySelectorAll("#recent .pop button")].find((b) => b.textContent === name);
    C.hit = (w, first) => hits.push([performance.now() / 1000 + w, first]); panel.click(); button("Follow me").click(); document.querySelector("#recent .switch").click(); o.said = document.getElementById("hears").textContent;
    const p = 0.6, top = performance.now() / 1000 + 0.3, until = async (t) => { while (performance.now() / 1000 < t) await wait(4); };
    for (let k = 0; k < 32; k++) { const b = k / 2, at = top + b * p, notes = k % 2 ? [72] : [k % 8 === 0 ? 36 : k % 8 === 4 ? 43 : 60, 67]; await until(at); for (const n of notes) f.input.message([0x90, n, n < 50 ? 95 : 60], at * 1000); for (const n of notes) f.input.message([0x80, n, 0], at * 1000 + 90); if (k === 7) o.early = hits.length; }
    o.now = document.getElementById("hears").textContent; o.hits = hits.map(([t, first]) => [(t + C.late - top) / p, first]); o.running = C.running; o.past = C.ears.past.map(([, t]) => (t - top) / p); panel.click();
    f.tracker.finish(f.tracker.lastEvent); await wait(100); const i = f.scratch.list[0], t = await f.ideas.tempo(i); o.bpm = t.bpm; o.onBar = i.onBar; o.first = t.beats[0]; o.followed = i.followed;
    // It listens again after the idea's been heard; its switch turns it off for good.
    f.ideas.play(i); o.during = C.running; await wait(200); f.ideas.stop(); o.after = !!C.ears && !C.free; f.work.tick(); o.off = !C.running && !f.ideas.clicking;
    delete C.hit; C.mode = "set"; localStorage.removeItem("flowstation:clickMode"); document.body.classList.remove("playing"); return o;
  });
  assert.ok(ears.early === 0 && /Listening/.test(ears.said) && /\d+ BPM/.test(ears.now) && ears.hits.length >= 1 && ears.past.length >= 5 && ears.past.every((b) => Math.abs(b - Math.round(b)) < 0.06) && ears.running, JSON.stringify(ears));
  assert.ok(ears.hits.every(([b, first]) => Math.abs(b - Math.round(b)) < 0.12 && first === (Math.round(b) % 4 === 0)), JSON.stringify(ears.hits));
  assert.ok(Math.abs(ears.bpm - 100) <= 2 && ears.onBar && Math.abs(ears.first) < 0.06 && ears.followed && !ears.during && ears.after && ears.off, JSON.stringify(ears));
  await page.evaluate(() => { document.querySelector("#recent .met .small").click(); [...document.querySelectorAll("#recent .pop button")].find((b) => b.textContent === "Follow me").click(); }); await page.waitForTimeout(500); assert.ok(await page.evaluate(() => { const r = document.querySelector("#recent .pop").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), "all of it can be seen in a small window"); await page.screenshot({ path: path.join(out, "21-listens.png") });
  await page.evaluate(() => { [...document.querySelectorAll("#recent .pop button")].find((b) => b.textContent === "Set the tempo").click(); document.querySelector("#recent .met .small").click(); });
  step("a metronome that listens joins in on the beat");
  // Left alone it goes dark and stops painting; a note wakes it, and is kept.
  await page.evaluate(() => { const f = window.flowstation; f.sleep.after = 0.4; });
  await page.waitForFunction(() => !window.flowstation.painting, null, { timeout: 30000 });
  const asleep = await page.evaluate(async () => { const w = window.flowstation.world, t = w.time; await new Promise((r) => setTimeout(r, 600)); return { still: w.time === t, dark: getComputedStyle(document.body, "::after").opacity, dropped: window.flowstation.engine.ctx.state }; });
  assert.ok(asleep.still && Number(asleep.dark) > 0.8 && asleep.dropped === "running", JSON.stringify(asleep));
  await page.screenshot({ path: path.join(out, "9-asleep.png") });
  await page.evaluate(() => { const f = window.flowstation; f.sleep.after = 300; f.play([0x90, 64, 80]); setTimeout(() => f.play([0x80, 64, 0]), 200); });
  await page.waitForTimeout(700);
  assert.ok(await page.evaluate(() => { const f = window.flowstation; return f.painting && !document.body.classList.contains("asleep") && !!(f.tracker.current?.notes || f.tracker.nextId > 1); }));
  step("left alone it sleeps; the note that wakes it is kept");
  await page.reload();
  await page.evaluate(() => window.flowstation.ideas.loaded);
  await page.waitForFunction((n) => window.flowstation.pieces.list.length === n && window.flowstation.scratch.list.length > 3, looped.n, { timeout: 15000 });
  assert.deepEqual(await page.evaluate(() => window.flowstation.ideas.list.map((i) => i.name).sort()), ["Old idea", "Round"]);
  step("everything's there after a reload");
  // If reading the folder back ever took the page down, it's let go of and asked for again.
  const again = await page.evaluate(async () => { const f = window.flowstation.ideas.folder, name = f.name; localStorage.setItem("flowstation:recalling", "true"); await f.recall(); return [name, f.name, f.handle, localStorage.getItem("flowstation:recalling")]; });
  assert.deepEqual(again, ["Ableton", "", null, "false"]);
  const downloads = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  assert.ok(await page.evaluate(async () => { const f = window.flowstation; await f.ideas.folder.useDownloads(); return f.pieces.save(f.pieces.list.find((p) => p.name === "Round")); }));
  for (let i = 0; i < 50 && downloads.length < 1; i++) await page.waitForTimeout(100);
  assert.deepEqual(downloads, ["Round.zip"]);
  step("Downloads works without a folder");
  step("a saved folder is only read when saving, and let go of if that fails");
  await page.setViewportSize({ width: 390, height: 780 });
  await page.waitForFunction(() => /ready/.test(document.getElementById("load").textContent), null, { timeout: 60000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, "6-phone.png") });
  // Every level paints, and melts into the next.
  const errorsBefore = errors.length;
  for (const l of ["medium", "high", "ultra", "light"]) await page.evaluate(async (l) => { const f = window.flowstation; f.detail.choose(l); f.world.draw(); if (f.world.gl.getError()) throw new Error(`WebGL error at ${l}`); }, l);
  assert.equal(errors.length, errorsBefore);
  step("every level of detail paints");
  // A note lights it where its pitch is, and it turns faster as you play.
  await page.waitForFunction(() => window.flowstation.world.ready, null, { timeout: 200000 });
  await page.evaluate(() => { const f = window.flowstation, w = f.world, was = w.sky; f.feel.pace = 1; for (let i = 0; i < 30; i++) w.step(0.1, f.feel); const fast = w.sky - was; if (!(fast > 0.02 && fast < 0.1)) throw new Error(`the sky turned ${fast}`); });
  const lit = await page.evaluate(() => {
    const f = window.flowstation, w = f.world, where = () => w.lit.indexOf(Math.max(...w.lit)) / 128, clear = () => { w.lit.fill(0); w.warm.fill(0); for (const r of w.ripples) r.level = 0; };
    clear(); w.note(36, 90, null, 1); w.step(0.03, f.feel); const low = where(), first = Math.max(...w.lit); w.step(0.03, f.feel); const next = Math.max(...w.lit);
    clear(); w.note(96, 90, null, 2); w.step(0.03, f.feel); const high = where();
    for (let i = 0; i < 400; i++) { w.note(60 + (i % 12), 120, null, 3); w.step(0.03, f.feel); } const most = Math.max(...w.warm, ...w.lit);
    return { name: w.constructor.name, reach: w.reach, low, high, first, next, most, err: w.gl.getError() };
  });
  assert.ok(lit.name === "Aurora" && lit.reach === 1 && lit.err === 0 && lit.low < 0.35 && lit.high > 0.75 && lit.first > 0.1 && lit.next > lit.first && lit.next < 1 && lit.most < 1.4, JSON.stringify(lit));
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, "10-aurora.png") });
  assert.deepEqual(errors, []);
  step("the aurora lights where the notes are");
  await page.locator("#begin").click();
  await page.waitForFunction(() => document.getElementById("welcome").classList.contains("gone"), null, { timeout: 60000 });
  await page.evaluate(() => { const f = window.flowstation; return f.openLooped(f.ideas.list.find((i) => i.name === "Round")); });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(out, "7-phone-kept.png") });
  // The picture gives way when the sound drops out.
  const gave = await page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 5000));
    const f = window.flowstation, c = f.engine.ctx, n = f.engine.dropouts?.count;
    if (n === undefined) return null;   // an older Chromium, without a count
    f.detail.choose("auto", 2); f.detail.frame = () => {};   // only the sound can bring it down
    await c.audioWorklet.addModule("data:text/javascript," + encodeURIComponent('registerProcessor("stall",class extends AudioWorkletProcessor{process(){if(!this.d){this.d=1;const t=Date.now();while(Date.now()-t<200);}return true}})'));
    new AudioWorkletNode(c, "stall").connect(c.destination);
    await new Promise((r) => setTimeout(r, 3500));
    return { more: f.engine.dropouts.count - n, lighter: f.world.level < 2 };
  });
  if (gave) { assert.ok(gave.more > 0 && gave.lighter, JSON.stringify(gave)); step("a dropout is noticed, and the sky paints less"); }
  // Background is as it was left, sliders and all, and can be put back.
  await page.setViewportSize({ width: 960, height: 760 });
  const background = async () => { await page.getByRole("button", { name: "Menu", exact: true }).click(); await page.getByRole("button", { name: "Background", exact: true }).click(); }, set = (name, v) => page.getByLabel(name).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, v), now = () => page.evaluate(() => { const { day, cover, wind, mist, storm, hold } = window.flowstation.world.settings; return { day, cover, wind, mist, storm, hold }; });
  await background(); await page.getByRole("button", { name: "Stormy", exact: true }).click(); await set("Wind", 0.25); await set("Time of night", 0.4); await page.getByLabel("The night passes as you play").uncheck(); const left = await now(); assert.deepEqual(left, { day: 0.4, cover: 0.86, wind: 0.25, mist: 0.3, storm: 0.85, hold: true });
  await page.screenshot({ path: path.join(out, "5-background.png") }); await page.reload(); assert.deepEqual(await now(), left); assert.deepEqual(await page.evaluate(() => { const n = window.flowstation.world.now; return [n.wind, n.storm]; }), [0.25, 0.85], "from the first frame");
  await page.waitForFunction(() => /ready/.test(document.getElementById("load").textContent), null, { timeout: 60000 }); await page.locator("#begin").click(); await page.waitForFunction(() => document.getElementById("welcome").classList.contains("gone"), null, { timeout: 60000 });
  await background(); await page.getByRole("button", { name: "Back to Still" }).click(); assert.deepEqual(await now(), { day: 1, cover: 0.3, wind: 0.07, mist: 0.75, storm: 0, hold: false }); assert.equal(await page.getByRole("button", { name: "Still", exact: true }).getAttribute("aria-pressed"), "true"); step("the background is as it was left");
  assert.deepEqual(errors, []);
  step("no errors on the page");
  // Without WebGL 2, or with a card that can't do it, there's a picture, and everything else works.
  for (const [what, spoil] of [["no WebGL 2", () => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === "webgl2" ? null : get.call(this, k, ...a); }; }], ["a shader that won't compile", () => { const src = WebGL2RenderingContext.prototype.shaderSource; WebGL2RenderingContext.prototype.shaderSource = function (s, t) { return src.call(this, s, t.replace("void main", "nonsense main")); }; }]]) {
    const other = await (await browser.newContext({ viewport: { width: 960, height: 560 } })).newPage(), broke = []; other.on("pageerror", (e) => broke.push(e.message)); await other.addInitScript(spoil); await other.goto(url);
    await other.waitForFunction(() => document.getElementById("world").classList.contains("still") && /ready/.test(document.getElementById("load").textContent), null, { timeout: 200000 }); assert.equal(await other.evaluate(() => document.querySelectorAll("#world canvas").length), 0);
    assert.ok(await other.evaluate(async () => { const u = getComputedStyle(document.getElementById("world")).backgroundImage.slice(5, -2), i = new Image(); i.src = u; await i.decode(); return i.naturalWidth > 1000; }), "the picture is there");
    await other.keyboard.press("Enter"); await other.waitForFunction(() => document.getElementById("welcome").classList.contains("gone"), null, { timeout: 60000 }); await other.keyboard.down("a"); await other.waitForTimeout(200); await other.keyboard.up("a"); await other.waitForFunction(() => window.flowstation.scratch.list.length === 1, null, { timeout: 15000 });
    await other.evaluate(() => document.querySelector('[data-panel="world"]').click()); assert.match(await other.locator("#panel").textContent(), /a picture of it/); await other.evaluate(() => document.querySelector('[data-panel="setup"]').click()); assert.equal(await other.getByRole("group", { name: "Detail" }).count(), 0); await other.keyboard.press("Escape");
    await other.waitForTimeout(1500); await other.screenshot({ path: path.join(out, "8-still.png") }); assert.deepEqual(broke, [], what); await other.close();
  }
  step("where the sky can't be drawn there's a picture of it, and the rest works");
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
