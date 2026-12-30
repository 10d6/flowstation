// Plays the built page in headless Chromium: sound comes out, phrases form,
// Keep keeps the right one, it plays back and its files are good.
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
    if (!localStorage.getItem("flowstation:detail")) localStorage.setItem("flowstation:detail", '"light"');   // no graphics card here
    if (!localStorage.getItem("flowstation:look")) localStorage.setItem("flowstation:look", '"painted"');   // the quicker one
    if (!localStorage.getItem("flowstation:windowOpen")) localStorage.setItem("flowstation:windowOpen", "true");
    const port = { id: "test", name: "Test keyboard", state: "connected", onmidimessage: null };
    window.sendMidi = (...d) => port.onmidimessage({ data: new Uint8Array(d), timeStamp: performance.now() });
    window.midiReady = () => !!port.onmidimessage;
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([["test", port]]), onstatechange: null });
  });
  await page.goto(url);
  await page.waitForFunction(() => /ready/.test(document.getElementById("load").textContent), null, { timeout: 60000 });
  await page.screenshot({ path: path.join(out, "1-welcome.png") });
  await page.getByRole("button", { name: /Soothing/ }).click();
  await page.waitForFunction(() => document.getElementById("welcome").classList.contains("gone") && window.midiReady(), null, { timeout: 60000 });
  step("the piano starts from the first click");

  await page.evaluate(() => { const f = window.flowstation, a = (window.meter = f.engine.ctx.createAnalyser()); a.fftSize = 8192; f.engine.out.connect(a);
    window.peak = () => { const d = new Float32Array(8192); a.getFloatTimeDomainData(d); return Math.max(...d.map(Math.abs)); };
    window.phrase = async (notes, len = 220, gap = 260) => { for (const n of notes) { sendMidi(0x90, n, 88); await new Promise((r) => setTimeout(r, len)); sendMidi(0x80, n, 60); await new Promise((r) => setTimeout(r, gap - len)); } }; f.tracker.pause = 2; });
  await page.evaluate(() => { sendMidi(0x90, 60, 100); sendMidi(0x90, 64, 100); sendMidi(0x90, 67, 100); });
  let live = 0;
  for (let i = 0; i < 20 && live <= 0.01; i++) { await page.waitForTimeout(100); live = await page.evaluate(() => window.peak()); }
  assert.ok(live > 0.01, `sound comes out (peak ${live})`);
  assert.ok(await page.evaluate(() => document.body.classList.contains("playing")), "the controls step aside");
  await page.waitForFunction(() => ["controls", "keep"].every((id) => getComputedStyle(document.getElementById(id)).opacity === "0"), null, { timeout: 8000 });
  await page.screenshot({ path: path.join(out, "2-playing.png") });
  await page.evaluate(() => { for (const n of [60, 64, 67]) sendMidi(0x80, n, 60); });
  step(`sound comes out (peak ${live.toFixed(2)})`);

  await page.waitForFunction(() => window.flowstation.tracker.phrases.length === 1, null, { timeout: 15000 });
  await page.evaluate(() => window.phrase([48, 50, 52]));
  await page.waitForFunction(() => window.flowstation.tracker.phrases.length === 2, null, { timeout: 15000 });
  await page.evaluate(() => window.phrase([72, 74, 76, 79]));
  await page.evaluate(() => window.flowstation.keep());
  let got = await page.evaluate(() => { const i = window.flowstation.ideas.list; return { n: i.length, notes: i[0]?.events.filter(([t, b]) => (b[0] & 0xf0) === 0x90 && t >= i[0].from - 1e-3).map(([, b]) => b[1]) }; });
  assert.deepEqual(got, { n: 1, notes: [72, 74, 76, 79] });
  step("Keep takes the last phrase and nothing before it");
  await page.evaluate(() => window.flowstation.keep());
  got = await page.evaluate(() => { const i = window.flowstation.ideas.list; return { n: i.length, notes: i[0].events.filter(([t, b]) => (b[0] & 0xf0) === 0x90 && t >= i[0].from - 1e-3).map(([, b]) => b[1]) }; });
  assert.deepEqual(got, { n: 1, notes: [48, 50, 52, 72, 74, 76, 79] });
  step("Keep again reaches back a phrase");

  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, "3-kept.png") });
  assert.ok(await page.locator("#bar").isVisible(), "the bar shows what was kept");

  // The strip: a click moves the playhead and nothing else, before the start too.
  const ends = () => page.evaluate(() => { const i = window.flowstation.bar.idea; return [i.from, i.to]; }), head = () => page.evaluate(() => window.flowstation.bar.strip.at);
  const was = await ends(), box = await page.locator(".strip").boundingBox();
  const mid = async (k) => { const a = await page.locator(".grip.from").boundingBox(), b = await page.locator(".grip.to").boundingBox(); return a.x + 11 + (b.x - a.x) * k; };
  await page.mouse.click(await mid(0.5), box.y + 30);
  assert.deepEqual(await ends(), was);
  const there = await head();
  assert.ok(there > was[0] && there < was[1], `playhead at ${there}`);
  await page.mouse.click(box.x + 16, box.y + 30);
  assert.ok((await head()) < was[0], "the playhead goes before the start");
  assert.deepEqual(await ends(), was);
  // Just before the idea's start, listening all the while (this machine may be slow to paint).
  await page.evaluate(() => { const b = window.flowstation.bar; b.strip.head(b.idea.from - 0.3); window.most = 0; setInterval(() => { if (window.flowstation.ideas.playing) window.most = Math.max(window.most, window.peak()); }, 20); });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForFunction(() => window.most > 0.01, null, { timeout: 20000, polling: 100 }).catch(() => {});
  const back = await page.evaluate(() => window.most);
  assert.ok(back > 0.01, `it plays from the playhead (peak ${back})`);
  assert.equal(await page.evaluate(() => window.flowstation.tracker.current), null, "playback isn't captured");
  step("a click moves the playhead; it plays from there, at once");
  // Dragging a bar trims.
  await page.evaluate(() => window.flowstation.ideas.stop());
  const far = await mid(0.6), grip = await page.locator(".grip.from").boundingBox();
  await page.mouse.move(grip.x + 11, grip.y + 30); await page.mouse.down(); await page.mouse.move(far, box.y + 30, { steps: 5 }); await page.mouse.up();
  const cut = await ends();
  assert.ok(cut[0] > was[0] + 0.2 && cut[1] === was[1], `the start moved (${was} to ${cut})`);
  step("dragging a bar moves the start");

  // Playing puts the bar away; Keep brings it back without reaching further.
  await page.evaluate(() => { sendMidi(0x90, 50, 70); });
  assert.ok(!(await page.locator("#bar").isVisible()), "playing puts the bar away");
  await page.evaluate(() => { sendMidi(0x80, 50, 0); });
  await page.waitForFunction(() => !window.flowstation.tracker.current);
  assert.equal(await page.locator('[data-panel="ideas"]').textContent(), "Pieces");
  await page.locator('[data-panel="ideas"]').click();
  await page.screenshot({ path: path.join(out, "4-ideas.png") });
  await page.evaluate(() => { const f = window.flowstation; document.querySelector('[data-panel="ideas"]').click(); f.bar.show(f.ideas.list[0], { work: true }); });
  assert.deepEqual(await ends(), cut);
  assert.ok(await page.evaluate(() => { const b = window.flowstation.bar; sendMidi(0x90, 50, 70); sendMidi(0x80, 50, 0); return b.working && !!b.idea; }), "opened, it's being worked on, and playing leaves it up");
  await page.waitForFunction(() => !window.flowstation.tracker.current); await page.evaluate(() => { document.body.classList.remove("playing"); const b = window.flowstation.bar; b.show(b.idea); });
  step("playing puts the bar away; the idea is on the shelf as it was left");

  // Saving goes to the folder, once chosen, without overwriting.
  assert.equal(await page.evaluate(async () => { const root = await navigator.storage.getDirectory(); window.dir = await root.getDirectoryHandle("Ableton", { create: true }); window.asked = 0; window.showDirectoryPicker = async () => { window.asked++; return window.dir; }; return window.flowstation.ideas.folder.can; }), true);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForFunction(() => !window.flowstation.bar.idea, null, { timeout: 60000 });
  await page.evaluate(() => { const f = window.flowstation; f.bar.show(f.ideas.list[0]); });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForFunction(() => !window.flowstation.bar.idea, null, { timeout: 60000 });
  const wrote = await page.evaluate(async () => { const o = {}, dirs = []; for await (const [d, dir] of window.dir.entries()) { dirs.push(d); for await (const [n, f] of dir.entries()) { const b = new Uint8Array(await (await f.getFile()).arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); o[n] = btoa(s); } } return { o, dirs, asked: window.asked }; });
  assert.equal(wrote.asked, 1);
  assert.deepEqual(wrote.dirs, ["Yamaha C5 Idea 1"], "saved twice, it's still one folder");
  assert.deepEqual(Object.keys(wrote.o).sort(), ["Yamaha C5 Idea 1 sound.json", "Yamaha C5 Idea 1.mid", "Yamaha C5 Idea 1.wav", "piece.json"]);
  const saved = {};
  for (const [n, d] of Object.entries(wrote.o)) { fs.writeFileSync(path.join(out, n), Buffer.from(d, "base64")); saved[path.extname(n)] = Buffer.from(d, "base64"); }
  assert.equal(await page.evaluate(() => window.flowstation.engine.worker), null, "the renderer goes away again");
  const wav = saved[".wav"], rate = wav.readUInt32LE(24), frames = (wav.length - 44) / 6;
  let peak = 0, first = -1;
  for (let i = 0; i < frames; i++) { const v = Math.abs(wav.readIntLE(44 + i * 6, 3)) / 8388608; if (v > peak) peak = v; if (first < 0 && v > 0.002) first = i; }
  assert.ok(peak > 0.01 && peak < 1, `WAV level (${peak})`);
  assert.ok(first / rate < 0.05, `the WAV starts on the first note (${first / rate}s)`);
  assert.equal(saved[".mid"].toString("latin1", 0, 4), "MThd");
  assert.equal(JSON.parse(Buffer.from(wrote.o["piece.json"], "base64")).tracks[0].instrument.synth, "piano"); assert.equal(JSON.parse(Buffer.from(wrote.o["Yamaha C5 Idea 1 sound.json"], "base64")).synth, "piano");
  step(`the files are good (${(frames / rate).toFixed(1)} s, peak ${peak.toFixed(2)}, first sound at ${((first / rate) * 1000).toFixed(0)} ms)`);

  // Kept ideas are still there after a reload.
  // Shortcuts, the metronome over playback, and playing over it.
  await page.evaluate(() => { const f = window.flowstation; f.bar.show(f.ideas.list[0]); window.hits = []; f.click.hit = (w, first) => window.hits.push(first); });
  await page.waitForFunction(() => window.flowstation.engine.other, null, { timeout: 60000 });
  await page.keyboard.press("ArrowDown"); assert.ok(await page.evaluate(() => document.getElementById("bar").classList.contains("slim") && document.querySelector(".strip").offsetHeight === 20));
  await page.screenshot({ path: path.join(out, "11-slim.png") });
  await page.keyboard.press("ArrowUp");
  // A piece with a known beat, from a MIDI file.
  await page.evaluate(async () => {
    const f = window.flowstation, v = (n) => (n > 127 ? [(n >> 7) | 128, n & 127] : [n]), ev = [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20]; let gap = 0;
    for (let i = 0; i < 120; i++) { ev.push(...v(gap), 0x90, 60 + (i % 8), 90, ...v(200), 0x80, 60 + (i % 8), 0); gap = 40; }
    ev.push(0, 0xff, 0x2f, 0); const m = new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, ev.length >> 8, ev.length & 255, ...ev]);
    f.bar.hide(); await f.openAll([["Two four.mid", m]]); f.bar.show(f.ideas.list[0]); window.midiBytes = m;
  });
  await page.waitForFunction(() => window.flowstation.bar.tempo?.bpm === 120);
  assert.equal(await page.evaluate(() => window.flowstation.bar.idea.name), "Two four");
  await page.keyboard.press("KeyR"); await page.keyboard.press("Space");
  await page.waitForFunction(() => window.hits.length >= 3, null, { timeout: 20000 });
  assert.equal(await page.evaluate(() => window.hits[0]), true, "the first beat of the bar");
  await page.keyboard.press("KeyQ"); assert.ok(await page.evaluate(() => window.flowstation.bar.heard === "steady" && !!window.flowstation.ideas.playing), "swapped without stopping");
  await page.keyboard.press("KeyQ");
  await page.evaluate(() => sendMidi(0x90, 72, 80));
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector("#bar .main")).opacity) < 0.05, null, { timeout: 15000 });
  const over = await page.evaluate(() => ({ going: !!window.flowstation.ideas.playing, strip: getComputedStyle(document.querySelector("#bar .tracks")).opacity, save: getComputedStyle(document.querySelector("#bar .main")).opacity, caught: window.flowstation.tracker.current?.events.length }));
  assert.ok(over.going && Number(over.strip) > 0.7 && Number(over.save) < 0.1 && over.caught === 1, JSON.stringify(over));
  await page.screenshot({ path: path.join(out, "12-over.png") });
  await page.evaluate(() => { sendMidi(0x80, 72, 0); document.body.classList.remove("playing"); });
  await page.keyboard.press("Space"); const paused = await head(); await page.waitForTimeout(150);
  assert.ok(await page.evaluate(() => !window.flowstation.ideas.playing) && paused > 0.3 && (await head()) === paused, `Space pauses where it is (${paused})`);
  await page.keyboard.press("ArrowLeft"); assert.ok(Math.abs((await head()) % 2) < 0.01, "back to a bar line");
  // Played over, then kept: it's a track of that idea, where it was heard.
  await page.evaluate(async () => {
    const f = window.flowstation, wait = (t) => new Promise((r) => setTimeout(r, t)); f.tracker.pause = 0.6; f.bar.strip.head(0); f.ideas.play(f.bar.idea, 0);
    await wait(1000); window.saw = []; for (const n of [84, 88]) { window.saw.push(f.ideas.time); sendMidi(0x90, n, 90); await wait(250); sendMidi(0x80, n, 0); await wait(150); }
  });
  await page.waitForFunction(() => !window.flowstation.tracker.current); await page.evaluate(() => window.flowstation.keep());
  const lay = await page.evaluate(() => { const f = window.flowstation, i = f.bar.idea, l = i.layers?.[0]; return { list: f.ideas.list.length, going: !!f.ideas.playing, at: l?.events.filter(([, b]) => b[0] === 0x90).map(([t]) => t), saw: window.saw, late: f.engine.ctx.outputLatency || 0 }; });
  assert.ok(lay.list === 2 && lay.going && lay.at.length === 2 && lay.at.every((t, k) => Math.abs(t + lay.late - lay.saw[k]) < 0.06), JSON.stringify(lay));
  await page.evaluate(() => window.flowstation.keep()); assert.equal(await page.evaluate(() => window.flowstation.bar.idea.layers.length), 1, "not twice");
  await page.evaluate(() => { document.body.classList.remove("playing"); window.flowstation.ideas.stop(); window.flowstation.tracker.pause = 2; });
  assert.equal(await page.locator("#bar .line").count(), 1); assert.equal(await page.getByText("Together").count(), 0);
  assert.equal(await page.evaluate(() => { const f = window.flowstation, i = f.bar.idea; f.ideas.play(i, 0); const n = (w) => f.ideas.playing.events.filter(([, b, who]) => who === w && b[0] === 0x90).length, a = [n(0), n(1)]; f.ideas.stop(); return a.join(); }), "120,2");
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, "14-tracks.png") });
  await page.evaluate(() => window.flowstation.bar.pop(true)); await page.waitForTimeout(200); await page.screenshot({ path: path.join(out, "15-metronome.png") });
  await page.evaluate(() => { const b = window.flowstation.bar; b.pop(false); });
  step("what's played over an idea and kept is a track of it");
  // A MIDI file dropped while it's open is heard against it.
  await page.evaluate(async () => { const m = window.midiBytes.slice(); m[29] = 100; await window.flowstation.openAll([["changed.mid", m]]); });
  assert.deepEqual(await page.evaluate(() => { const b = window.flowstation.bar; return [b.heard, b.ways(), window.flowstation.ideas.list.length]; }), ["file", ["mine", "steady", "file"], 2]);
  await page.evaluate(() => { const f = window.flowstation; f.bar.hide(); f.ideas.remove(f.ideas.list.find((i) => i.name === "Two four")); delete f.click.hit; f.ideas.clicking = false; localStorage.removeItem("flowstation:clicking"); localStorage.removeItem("flowstation:holdTempo"); });
  step("the window: shortcuts, metronome, playing over it, and a file to compare");
  // Working on it: it goes round, each time round is a take, and a take becomes a track.
  await page.evaluate(() => {
    const f = window.flowstation, s = f.ideas.list[0].sound, events = [36, 43, 48, 43, 36, 43, 48, 43].flatMap((n, i) => [[i / 2, [0x90, n, 90]], [i / 2 + 0.4, [0x80, n, 0]]]), idea = { events, before: [], starts: [0], from: 0, to: 3.9, length: 3.9, sound: s, given: Array.from({ length: 13 }, (_, i) => i / 2) };
    f.ideas.add(idea, { name: "Bass" }); f.bar.show(idea);
  });
  await page.screenshot({ path: path.join(out, "16-offer.png") });
  await page.getByRole("button", { name: "Play over it" }).click();
  await page.waitForFunction(() => window.flowstation.ideas.playing?.piece, null, { timeout: 30000 });
  assert.deepEqual(await page.evaluate(() => { const { bar } = window.flowstation; return [bar.idea.loop.bars, bar.idea.loop.times, bar.loop.cycle, bar.strip.idea.length]; }), [2, 45, 4, 180]);
  await page.getByLabel("Each take lasts").selectOption("1");
  await page.waitForFunction(() => window.flowstation.ideas.playing?.loop.take === 1);
  // Two rounds, a note at each quarter of the way, with the pedal down from the first on.
  const sung = await page.evaluate(async () => {
    const f = window.flowstation, wait = (t) => new Promise((r) => setTimeout(r, t)), I = f.ideas, until = async (n) => { while (I.time % 4 > 0.4 || Math.floor(I.time / 4) < n) await wait(5); }, first = Math.floor(I.time / 4) + 1;
    for (let k = 0; k < 2; k++) { await until(first + k); const top = performance.now() - (I.time % 4) * 1000; await wait(1900); if (!k) f.input.message([0xb0, 64, 127], top + 200); for (const [i, n] of [72, 76, 79].entries()) { const at = top + 300 + i * 580; f.input.message([0x90, n + k, 90], at); f.input.message([0x80, n + k, 0], at + 180); } }
    await until(first + 2); await wait(300 + 1000 * I.late); sendMidi(0xb0, 64, 0);
    const d = f.bar.idea.draft; return { n: d.takes.length, pick: d.pick, notes: d.takes.map((t) => t.notes), before: d.takes[1]?.before, at: d.takes.map((t) => t.events.find(([, b]) => b[0] === 0x90)[0]), keep: document.getElementById("keep").textContent, going: !!I.playing, up: !!f.bar.idea };
  });
  assert.ok(sung.n === 2 && sung.pick === "k2" && sung.notes.join() === "3,3" && sung.keep === "New track" && sung.going && sung.up && sung.at.every((t) => t < 1.6), JSON.stringify(sung));
  assert.ok(sung.before.some((b) => b[1] === 64 && b[2] === 127), "the pedal was down before the second take, so it starts with it down");
  await page.evaluate(() => document.body.classList.remove("playing")); await page.waitForTimeout(700); await page.screenshot({ path: path.join(out, "17-takes.png") });
  await page.getByRole("button", { name: "Merge takes" }).click();
  assert.deepEqual(await page.evaluate(() => { const f = window.flowstation, d = f.bar.idea.draft; return [d.takes.length, d.takes.at(-1).merged, d.pick === d.takes.at(-1).id, f.ideas.playing.on.has("draft")]; }), [3, true, true, true]);
  // The first take made it a piece, and the idea it came from is still an idea.
  assert.deepEqual(await page.evaluate(() => { const f = window.flowstation, p = f.bar.idea, i = f.ideas.list.find((x) => x.name === "Bass"); return [p.name, p.track, p.piece, !!i && !i.piece && !i.draft && i.id !== p.id, f.bar.title.value]; }), ["Bass piece", undefined, true, true, "Bass piece"]);
  await page.evaluate(() => window.flowstation.keep());
  const made = await page.evaluate(() => { const f = window.flowstation, i = f.bar.idea; return { tracks: i.layers.length, takes: i.layers[0].takes.length, on: [...f.ideas.playing.on.keys()], keep: document.getElementById("keep").textContent, looped: f.ideas.playing.events.filter(([, b, w]) => w === "t0" && b[0] === 0x90).length % 45 }; });
  assert.deepEqual(made, { tracks: 1, takes: 3, on: ["own", "t0"], keep: "Keep", looped: 0 });
  await page.keyboard.press("Space"); assert.equal(await page.evaluate(() => window.flowstation.ideas.playing), null);
  await page.locator('[data-panel="sound"]').click(); assert.ok(await page.locator("#bar").isVisible(), "another sound can be chosen without putting it away"); await page.waitForTimeout(300); await page.screenshot({ path: path.join(out, "18-sound.png") });
  await page.locator('[data-panel="sound"]').click();
  await page.locator(".which button").first().click(); assert.ok(await page.locator(".grip.from").isVisible()); await page.locator(".which button").last().click();
  // Something else played while it's stopped is an idea of its own.
  const count = await page.evaluate(() => { const f = window.flowstation; f.play([0x90, 90, 80]); f.play([0x80, 90, 0]); f.keep(); return [f.ideas.list.length, f.bar.idea.name]; }); assert.deepEqual(count, [4, "Bass piece"]);
  // Named, quantized by area, deleted, and all of it undone.
  await page.getByLabel("Name of Yamaha C5 2").fill("Melody"); await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => window.flowstation.bar.idea.layers[0].name), "Melody");
  await page.evaluate(() => { const b = window.flowstation.bar; b.idea.loop.times = 4; delete b.idea.loop.auto; b.ideas.touch(b.idea, "x"); b.tracks(); b.round(); });
  /* in one go: it's drawn again when the sound is ready */ const lane = await page.evaluate(() => { const { x, y, width, height } = document.querySelector("#bar .line .lane").getBoundingClientRect(); return { x, y, width, height }; }), px = (t) => lane.x + 14 + ((lane.width - 28) * t) / 16;
  await page.mouse.move(px(0.3), lane.y + 20); await page.mouse.down(); await page.mouse.move(px(1.2), lane.y + 20, { steps: 4 }); await page.mouse.up();
  assert.ok(await page.locator(".pop").getByText(/Quantize Melody, part of bar 1/).isVisible()); await page.locator(".pop").getByRole("button", { name: "1/4", exact: true }).click();
  const drawn = await page.evaluate(() => { const b = window.flowstation.bar, l = b.idea.layers[0], z = b.loop.zero, [r] = l.quant; const at = b.notes(b.all[1]).map((n) => n.t).filter((t) => t < 2); return { quant: [r.grid, r.from - z, r.to - z], at, raw: l.events.filter(([, x]) => x[0] === 0x90).map(([t]) => t - z), take: l.takes.find((x) => x.id === l.pick).quant?.length }; });
  assert.ok(drawn.quant.join() === "4,0,1.5" && drawn.take === 1 && drawn.at.filter((t) => t < 1.4).every((t) => Math.abs(t * 2 - Math.round(t * 2)) < 0.01) && drawn.raw.some((t) => Math.abs(t * 2 - Math.round(t * 2)) > 0.02), JSON.stringify(drawn));
  await page.waitForTimeout(300); await page.screenshot({ path: path.join(out, "19-quantize.png") });
  await page.keyboard.press("Escape"); assert.equal(await page.locator(".pop").count(), 0);
  await page.getByRole("button", { name: "Delete Melody" }).click(); assert.equal(await page.evaluate(() => window.flowstation.bar.idea.layers.length), 0);
  await page.keyboard.press("Control+z"); assert.equal(await page.evaluate(() => window.flowstation.bar.idea.layers[0]?.name), "Melody");
  await page.keyboard.press("Control+z"); assert.equal(await page.evaluate(() => window.flowstation.bar.idea.layers[0].quant), undefined);
  await page.keyboard.press("Control+Shift+z"); assert.equal(await page.evaluate(() => window.flowstation.bar.idea.layers[0].quant.length), 1);
  await page.getByRole("button", { name: "Delete Yamaha C5" }).click(); assert.deepEqual(await page.evaluate(() => { const b = window.flowstation.bar; return [b.all.map((t) => t.name).join(), b.loop.cycle]; }), ["Melody", 4]); await page.keyboard.press("Control+z"); assert.equal(await page.evaluate(() => window.flowstation.bar.all.length), 2);
  // A third track, with what's played drawn to the beat as it's caught.
  await page.evaluate(() => { const f = window.flowstation; f.ideas.setInput({ grid: "8", amount: 100, swing: 0, near: 0, ends: false }); f.bar.round(); document.body.classList.remove("playing"); });
  assert.ok(await page.getByText("Track 3", { exact: true }).isVisible()); await page.keyboard.press("Space"); await page.waitForFunction(() => window.flowstation.ideas.playing?.piece);
  await page.evaluate(async () => { const f = window.flowstation; for (const n of [84, 86, 88]) { sendMidi(0x90, n, 90); await new Promise((r) => setTimeout(r, 170)); sendMidi(0x80, n, 0); await new Promise((r) => setTimeout(r, 300)); } f.ideas.stop(); document.body.classList.remove("playing"); });
  await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, "20-third.png") });
  await page.getByRole("button", { name: "+ New track" }).click(); assert.deepEqual(await page.evaluate(() => { const i = window.flowstation.bar.idea, b = window.flowstation.bar; const on = b.notes(b.all[2]).map((n) => n.t); return [i.layers.length, i.layers[1].quant[0].grid, on.every((t) => Math.abs(t * 4 - Math.round(t * 4)) < 0.01)]; }), [2, "8", true]); assert.ok(await page.getByText("Track 4", { exact: true }).isVisible());
  await page.evaluate(() => window.flowstation.ideas.setInput(null));
  // A piece saves all the way through.
  const [plainly, lens] = await page.evaluate(async () => { const f = window.flowstation, i = f.bar.idea, folder = f.ideas.folder, write = folder.write; let got; i.loop.times = 2; i.layers.length = 1; folder.write = async (n, id, l) => { got = l.map(([m, b]) => [m, b.byteLength ?? b.length]); return ""; }; await f.ideas.save(i); const plain = got.map(([m]) => m); await f.ideas.export(i, { mix: true, tracks: true, midi: true }); folder.write = write; return [plain, got]; });
  assert.ok(lens.filter(([n]) => /wav$/.test(n)).length === 3 && lens.filter(([n]) => /wav$/.test(n)).every(([, b]) => b > 6 * 44100 * 6), JSON.stringify(lens));
  assert.deepEqual(plainly, ["piece.json"]); assert.equal(lens.filter(([n]) => /mid$/.test(n)).length, 4);
  await page.getByRole("button", { name: "Done" }).click(); await page.locator('[data-panel="ideas"]').click(); await page.screenshot({ path: path.join(out, "4-ideas.png") }); await page.locator('[data-panel="ideas"]').click(); assert.ok(!(await page.locator("#bar").isVisible()));
  // Latched, a pedal stays down until it's pressed again.
  assert.deepEqual(await page.evaluate(() => { const f = window.flowstation, sent = [], was = f.input.play; f.input.play = (b) => sent.push(b[2]); f.input.setLatch(true); for (const v of [30, 127, 0, 90, 0, 127, 0]) sendMidi(0xb0, 64, v); f.input.setLatch(false); f.input.play = was; return sent; }), [127, 0, 127, 0]);
  await page.evaluate(() => { const f = window.flowstation; for (const i of [...f.ideas.list]) if (i.name !== "Yamaha C5 Idea 1") f.ideas.remove(i); document.body.classList.remove("playing"); });
  step("going round: takes, merging, a new track, and the pedal from before");
  // Played to the metronome: its accent is beat one of what's kept, and the window's switch turns that same metronome off.
  const met = await page.evaluate(async () => {
    const f = window.flowstation, C = f.click, wait = (t) => new Promise((r) => setTimeout(r, t)), until = async (t) => { while (performance.now() / 1000 < t) await wait(4); };
    f.bar.hide(); C.starts = "now"; document.querySelector('[data-panel="sound"]').click(); C.setBpm(100); [...document.querySelectorAll("#panel button")].find((b) => b.getAttribute("aria-pressed") === "false" && b.textContent === "Off").click(); document.querySelector('[data-panel="sound"]').click();
    const b = C.beat, one = b.at + 4 * 0.6;
    // On beat one, a hair early, and in time after that.
    for (let k = 0; k < 8; k++) { const at = one + k * 0.6 - (k ? 0 : 0.05); await until(at); f.input.message([0x90, 60 + k, 80], at * 1000); await wait(100); f.input.message([0x80, 60 + k, 0], at * 1000 + 100); }
    f.keep(); await wait(100); const i = f.bar.idea, t = await f.ideas.tempo(i); document.body.classList.remove("playing");
    return { free: !!C.free, shown: document.querySelector("#bar .switch").getAttribute("aria-checked"), first: t.beats[0], onBar: i.onBar, name: i.name, track: f.bar.all[0].name };
  });
  assert.ok(met.free && met.shown === "true" && Math.abs(met.first - 0.05) < 0.01 && met.onBar && /^Yamaha C5 Idea \d+$/.test(met.name) && met.track === "Yamaha C5", JSON.stringify(met));
  await page.locator("#bar .switch").click(); assert.deepEqual(await page.evaluate(() => { const f = window.flowstation; return [f.click.free, f.bar.clicks, document.querySelector("#bar .switch").getAttribute("aria-checked")]; }), [null, false, "false"]);
  await page.locator("#bar .switch").click(); const accents = await page.evaluate(async () => { const f = window.flowstation, hits = []; f.click.hit = (w, first) => hits.push(first); f.ideas.play(f.bar.idea); await new Promise((r) => setTimeout(r, 3300)); f.ideas.stop(); delete f.click.hit; f.ideas.setClicking(false); f.ideas.remove(f.bar.idea); return hits.slice(0, 5); });
  assert.deepEqual(accents, [true, false, false, false, true]);
  step("one metronome, one switch, and its accent is beat one");
  // One that listens: silent until it's sure, then in time with the playing, and what's kept knows its beats.
  const ears = await page.evaluate(async () => {
    const f = window.flowstation, C = f.click, wait = (t) => new Promise((r) => setTimeout(r, t)), hits = [], o = {}, panel = document.querySelector('[data-panel="sound"]'), button = (name) => [...document.querySelectorAll("#panel button")].find((b) => b.textContent === name);
    f.bar.hide(); C.hit = (w, first) => hits.push([performance.now() / 1000 + w, first]); panel.click(); button("Follow me").click(); button("Off").click(); o.said = document.getElementById("hears").textContent;
    const p = 0.6, top = performance.now() / 1000 + 0.3, until = async (t) => { while (performance.now() / 1000 < t) await wait(4); };
    for (let k = 0; k < 32; k++) { const b = k / 2, at = top + b * p, notes = k % 2 ? [72] : [k % 8 === 0 ? 36 : k % 8 === 4 ? 43 : 60, 67]; await until(at); for (const n of notes) f.input.message([0x90, n, n < 50 ? 95 : 60], at * 1000); for (const n of notes) f.input.message([0x80, n, 0], at * 1000 + 90); if (k === 7) o.early = hits.length; }
    o.now = document.getElementById("hears").textContent; o.hits = hits.map(([t, first]) => [(t + C.late - top) / p, first]); o.running = C.running; o.past = C.ears.past.map(([, t]) => (t - top) / p); panel.click();
    f.keep(); await wait(150); const i = f.bar.idea, t = await f.ideas.tempo(i); o.bpm = t.bpm; o.onBar = i.onBar; o.first = t.beats[0]; o.on = document.querySelector("#bar .switch").getAttribute("aria-checked");
    // It listens again after the idea's been heard; the window's switch turns it off for good.
    f.ideas.play(i); o.during = C.running; await wait(200); f.ideas.stop(); o.after = !!C.ears && !C.free; document.querySelector("#bar .switch").click(); o.off = !C.running && !f.ideas.clicking;
    delete C.hit; C.setMode("set", 0); localStorage.removeItem("flowstation:clickMode"); f.ideas.remove(i); document.body.classList.remove("playing"); return o;
  });
  assert.ok(ears.early === 0 && /Listening/.test(ears.said) && /\d+ BPM/.test(ears.now) && ears.hits.length >= 1 && ears.past.length >= 5 && ears.past.every((b) => Math.abs(b - Math.round(b)) < 0.06) && ears.running, JSON.stringify(ears));
  assert.ok(ears.hits.every(([b, first]) => Math.abs(b - Math.round(b)) < 0.12 && first === (Math.round(b) % 4 === 0)), JSON.stringify(ears.hits));
  assert.ok(Math.abs(ears.bpm - 100) <= 2 && ears.onBar && Math.abs(ears.first) < 0.06 && ears.on === "true" && !ears.during && ears.after && ears.off, JSON.stringify(ears));
  await page.evaluate(() => { document.querySelector('[data-panel="sound"]').click(); [...document.querySelectorAll("#panel button")].find((b) => b.textContent === "Follow me").click(); }); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, "21-listens.png") });
  await page.evaluate(() => { [...document.querySelectorAll("#panel button")].find((b) => b.textContent === "Set the tempo").click(); document.querySelector('[data-panel="sound"]').click(); });
  step("a metronome that listens joins in on the beat");
  // Left alone it goes dark and stops painting; a note wakes it, and is kept.
  await page.evaluate(() => { const f = window.flowstation; f.sleep.after = 0.4; });
  await page.waitForFunction(() => !window.flowstation.painting, null, { timeout: 30000 });
  const asleep = await page.evaluate(async () => { const w = window.flowstation.world, t = w.time; await new Promise((r) => setTimeout(r, 600)); return { still: w.time === t, dark: getComputedStyle(document.body, "::after").opacity, dropped: window.flowstation.engine.ctx.state }; });
  assert.ok(asleep.still && Number(asleep.dark) > 0.8 && asleep.dropped === "running", JSON.stringify(asleep));
  await page.screenshot({ path: path.join(out, "9-asleep.png") });
  await page.evaluate(() => { const f = window.flowstation; f.sleep.after = 300; f.play([0x90, 64, 80]); setTimeout(() => f.play([0x80, 64, 0]), 200); });
  await page.waitForTimeout(700);
  assert.ok(await page.evaluate(() => { const f = window.flowstation; return f.painting && !document.body.classList.contains("asleep") && !!(f.tracker.current?.notes || f.tracker.phrases.at(-1)?.notes); }));
  step("left alone it sleeps; the note that wakes it is kept");
  await page.reload();
  await page.evaluate(() => window.flowstation.ideas.loaded);
  assert.equal(await page.evaluate(() => window.flowstation.ideas.list.length), 1);
  step("ideas survive a reload");
  // If reading the folder back ever took the page down, it's let go of and asked for again.
  const again = await page.evaluate(async () => { const f = window.flowstation.ideas.folder, name = f.name; localStorage.setItem("flowstation:recalling", "true"); await f.recall(); return [name, f.name, f.handle, localStorage.getItem("flowstation:recalling")]; });
  assert.deepEqual(again, ["Ableton", "", null, "false"]);
  const downloads = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  assert.ok(await page.evaluate(async () => { const f = window.flowstation; await f.ideas.folder.useDownloads(); return f.ideas.save(f.ideas.list[0]); }));
  for (let i = 0; i < 50 && downloads.length < 1; i++) await page.waitForTimeout(100);
  assert.deepEqual(downloads, ["Yamaha C5 Idea 1.zip"]);
  step("Downloads works without a folder");
  step("a saved folder is only read when saving, and let go of if that fails");
  // An idea with a beat that wanders and slows at the end: its tempo is found, and it can be held steady.
  await page.evaluate(() => {
    const f = window.flowstation, events = []; let t = 0;
    for (let i = 0; i <= 64; i++) {
      const beat = i / 2, ps = beat % 4 === 0 ? [36, 60, 67] : beat % 1 ? [62 + (i % 5) * 2] : [48, 64], v = beat % 4 === 0 ? 88 : beat % 1 ? 52 : 68;
      for (const p of ps) events.push([t, [0x90, p, v]], [t + 0.24, [0x80, p, 0]]);
      t += (60 / 96 / 2) * (1 + 0.035 * Math.sin(i / 7)) * (beat > 27 ? 1 + 0.12 * (beat - 27) : 1);
    }
    events.sort((a, b) => a[0] - b[0]);
    const idea = { events, before: [], starts: [0], from: 0, to: events.at(-1)[0], length: events.at(-1)[0], sound: f.ideas.list[0].sound };
    f.ideas.add(idea); f.bar.show(idea); window.swaying = idea;
  });
  await page.waitForFunction(() => /BPM/.test(document.querySelector(".tempo.beat").textContent), null, { timeout: 20000 });
  const row = await page.locator(".tempo.beat").textContent();
  assert.match(row, /^9[5-7] BPM/); assert.match(row, /slows at the end/);
  assert.equal(await page.getByRole("button", { name: "My timing" }).getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: "Steady", exact: true }).click();
  await page.waitForFunction(() => window.swaying.steady && document.querySelector('.tempo.beat [aria-pressed="true"]').textContent === "Steady");
  await page.screenshot({ path: path.join(out, "8-tempo.png") });
  const held = await page.evaluate(async () => {
    const { ideas } = window.flowstation, i = window.swaying, gaps = () => { const o = [...new Set(ideas.playing.events.filter(([, b]) => b[0] === 0x90).map(([t]) => t))]; return o.slice(1, 40).map((t, k) => t - o[k]); };
    ideas.play(i); const even = gaps(), n = ideas.playing.events.length; await new Promise((r) => setTimeout(r, 700)); const at = ideas.time; ideas.stop();
    i.steady = false; ideas.play(i); const own = gaps(); ideas.stop(); i.steady = true;
    return { even: Math.max(...even) - Math.min(...even), own: Math.max(...own) - Math.min(...own), n, at };
  });
  assert.ok(held.even < held.own * 0.55, JSON.stringify(held)); assert.ok(held.at > 0.3 && held.at < 6, `the playhead follows (${held.at})`);
  // Saved, it opens again as it was, with the saved file to hear against it.
  const files = await page.evaluate(async () => {
    const f = window.flowstation, i = window.swaying, folder = f.ideas.folder; let got = null;
    const write = folder.write; folder.write = async (n, id, l) => { got = l.map(([m, b]) => [`${n}/${m}`, b]); return ""; }; await f.ideas.save(i); folder.write = write;
    window.savedFiles = got; f.bar.hide(); f.ideas.remove(i); return got.map(([n]) => n);
  });
  assert.equal(files.length, 5); assert.ok(files.some((n) => / steady 9[5-7] BPM\.mid$/.test(n)) && files.some((n) => / steady 9[5-7] BPM\.wav$/.test(n)), files.join());
  await page.evaluate(() => { const { ideas } = window.flowstation; localStorage.removeItem("flowstation:holdTempo"); });
  step(`the tempo is found and held (${row.match(/\d+ BPM/)[0]}, unevenness ${(held.own * 1000).toFixed(0)} to ${(held.even * 1000).toFixed(0)} ms)`);
  const reopened = await page.evaluate(async () => {
    const f = window.flowstation, sound = f.ideas.list[0].sound, was = window.swaying, i = await f.ideas.open(window.savedFiles, { sound });
    f.bar.comparing = true; f.bar.show(i); await f.ideas.tempo(i); await new Promise((r) => setTimeout(r, 300));
    const out = { same: JSON.stringify(i.events) === JSON.stringify(was.events) && i.from === was.from && i.to === was.to && i.name === was.name, steady: i.steady, file: i.file?.file, ways: f.bar.ways(), list: f.ideas.list.length };
    const twice = await f.ideas.open(window.savedFiles, { sound }); out.once = twice === f.ideas.list.find((x) => x.id === twice.id) && f.ideas.list.length; return out;
  });
  assert.ok(reopened.same && reopened.steady && / steady /.test(reopened.file) && reopened.ways.length === 3, JSON.stringify(reopened));
  await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, "13-compare.png") });
  await page.evaluate(() => { const f = window.flowstation, i = f.bar.idea; f.bar.comparing = false; localStorage.removeItem("flowstation:comparing"); f.bar.hide(); while (f.ideas.list.length > 1) f.ideas.remove(f.ideas.list.find((x) => x.name.startsWith(i.name))); });
  step("a saved piece opens again just as it was");
  await page.setViewportSize({ width: 390, height: 780 });
  await page.waitForFunction(() => /ready/.test(document.getElementById("load").textContent), null, { timeout: 60000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, "6-phone.png") });
  // Every level paints, and melts into the next.
  const errorsBefore = errors.length;
  for (const l of ["medium", "high", "ultra", "light"]) await page.evaluate(async (l) => { const f = window.flowstation; f.detail.choose(l); f.world.draw(); if (f.world.gl.getError()) throw new Error(`WebGL error at ${l}`); }, l);
  assert.equal(errors.length, errorsBefore);
  step("every level of detail paints");
  // The photograph, and back. (Slow here: there's no graphics card.)
  await page.evaluate(() => window.flowstation.setLook("photo"));
  await page.waitForFunction(() => window.flowstation.world.ready && document.querySelectorAll("#world canvas").length === 1, null, { timeout: 280000 });
  await page.evaluate(() => { const f = window.flowstation; if (f.world.constructor.name !== "Photo") throw new Error("not the photograph"); f.world.note(60, 90, null, 1); if (f.world.ripples.some((r) => r.level > 0)) throw new Error("a splash with no rain");
    f.world.setMood("still"); f.world.now.day = 1; const was = f.world.sky; f.feel.pace = 1; for (let i = 0; i < 30; i++) f.world.step(0.1, f.feel); const fast = f.world.sky - was; if (!(fast > 0.02 && fast < 0.1)) throw new Error(`the sky turned ${fast}`); });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, "5-photo.png") });
  assert.equal(await page.evaluate(() => window.flowstation.world.gl.getError()), 0);
  await page.evaluate(() => window.flowstation.setLook("painted"));
  await page.waitForFunction(() => document.querySelectorAll("#world canvas").length === 1 && window.flowstation.world.ready, null, { timeout: 120000 });
  assert.deepEqual(errors, []);
  step("the photograph develops, and gives way to the painting again");
  // A note leaves dry water alone, in either look; a click, or a note in the rain, doesn't.
  await page.evaluate(() => {
    const w = window.flowstation.world, hit = (at, storm) => { for (const r of w.ripples) r.level = 0; w.now.storm = storm; w.note(60, 90, at, 1); return w.ripples.some((r) => r.level > 0); };
    if (hit(null, 0) || !hit({ x: 0.5, y: 0.2 }, 0) || !hit(null, 0.85)) throw new Error("the water answers the wrong things");
    w.now.storm = 0; for (const r of w.ripples) r.level = 0;
  });
  // The light can be put to the side, behind, or behind cloud, in either look.
  await page.evaluate(() => { const f = window.flowstation; for (const l of ["behind", "cloud", "ahead", "side"]) { f.world.settings.light = l; f.world.step(5, f.feel); f.world.draw(); } if (Math.abs(f.world.now.turn - 1) > 0.1) throw new Error("the light didn't move"); });
  // The aurora: played anywhere on the sky, and a note lights it where its pitch is.
  await page.evaluate(() => window.flowstation.setLook("aurora"));
  await page.waitForFunction(() => window.flowstation.world.ready && document.querySelectorAll("#world canvas").length === 1, null, { timeout: 200000 });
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
  await page.evaluate(() => window.flowstation.setLook("painted"));
  await page.waitForFunction(() => document.querySelectorAll("#world canvas").length === 1 && window.flowstation.world.ready, null, { timeout: 120000 });
  assert.deepEqual(errors, []);
  step("the aurora lights where the notes are");
  // Changing your mind before it's ready, and a card that can't do it, both leave the painting up.
  await page.evaluate(() => { const f = window.flowstation; f.was = f.world; f.setLook("photo"); f.setLook("painted"); if (f.world !== f.was) throw new Error("the painting was lost"); });
  await page.evaluate(() => {
    const f = window.flowstation, get = WebGL2RenderingContext.prototype.getExtension;
    WebGL2RenderingContext.prototype.getExtension = function (n) { return n === "EXT_color_buffer_float" ? null : get.call(this, n); };
    f.setLook("photo"); WebGL2RenderingContext.prototype.getExtension = get;
    if (f.world !== f.was || document.querySelectorAll("#world canvas").length !== 1) throw new Error("the painting was lost");
  });
  assert.equal(errors.filter((e) => !/can't draw the photograph/.test(e)).length, 0); errors.length = 0;
  step("the painting stays if the photograph can't be drawn");
  await page.getByRole("button", { name: /Still/ }).click();
  await page.waitForFunction(() => document.getElementById("welcome").classList.contains("gone"), null, { timeout: 60000 });
  await page.evaluate(() => { const f = window.flowstation; f.bar.show(f.ideas.list[0]); });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(out, "7-phone-kept.png") });
  // The lake gives way when the sound drops out.
  await page.waitForFunction(() => !window.flowstation.engine.making || (window.flowstation.engine.other && !(window.flowstation.engine.excused > 0)), null, { timeout: 60000 });   // the second piano's start is excused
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
  if (gave) { assert.ok(gave.more > 0 && gave.lighter, JSON.stringify(gave)); step("a dropout is noticed, and the lake paints less"); }
  assert.deepEqual(errors, []);
  step("no errors on the page");
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
