// The synths, in headless Chromium: each is fetched when it's first chosen, sounds, and is played, rendered and kept.
//   node tests/synths.cjs [dist] [test-out]
const http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert/strict");
let pw; try { pw = require("playwright"); } catch { pw = require("/opt/npm-tools/node_modules/playwright"); }
const dist = path.resolve(process.argv[2] || "dist"), out = path.resolve(process.argv[3] || "test-out");
fs.mkdirSync(out, { recursive: true });
const types = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json" };
const files = new Map(fs.readdirSync(dist, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath ?? e.path, e.name)).map((f) => [`/preview/${path.relative(dist, f).split(path.sep).join("/")}`, f]));
files.set("/preview/", path.join(dist, "index.html"));
const server = http.createServer((q, r) => { const f = files.get(q.url.split("?")[0]); if (!f) return r.writeHead(404).end(); r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }).end(fs.readFileSync(f)); });
const step = (s) => console.log("·", s), near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a}, not ${b}`);
let browser;
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const exe = "/opt/pw-browsers/chromium"; browser = await pw.chromium.launch({ ...(fs.existsSync(exe) ? { executablePath: exe } : { channel: "chromium" }), args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=user-gesture-required"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, acceptDownloads: true }), errors = [];
  page.on("pageerror", (e) => { errors.push(e.message); console.error(e.stack); }); page.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(() => {
    for (const [k, v] of [["detail-aurora", '"light"']]) if (!localStorage.getItem(`flowstation:${k}`)) localStorage.setItem(`flowstation:${k}`, v);
    const port = { id: "test", name: "Test keyboard", state: "connected", onmidimessage: null };
    window.sendMidi = (...d) => port.onmidimessage({ data: new Uint8Array(d), timeStamp: performance.now() }); window.midiReady = () => !!port.onmidimessage;
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([["test", port]]), onstatechange: null }); delete window.showDirectoryPicker;
  });
  const asked = []; page.on("request", (r) => { const m = /([a-z-]+)-[0-9a-f]{10}\/synth\.wasm/.exec(r.url()); if (m && r.frame()) asked.push(m[1]); });
  const enter = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/preview/`);
    await page.waitForFunction(() => /ready/.test(document.getElementById("load").textContent), null, { timeout: 60000 });
    await page.locator("#begin").click(); await page.waitForFunction(() => document.getElementById("welcome").classList.contains("gone") && window.midiReady(), null, { timeout: 90000 });
    // How loud one synth is, by itself, over the next while: its loudest moment.
    await page.evaluate(() => { const f = window.flowstation; f.world.draw = () => {}; f.tracker.pause = 0.6;
      window.loudest = async (id, until = 0.01) => { const x = f.engine.live.get(id); x.ear ??= (() => { const a = x.ctx.createAnalyser(); a.fftSize = 8192; x.out.connect(a); return a; })(); const d = new Float32Array(8192); let m = 0; for (let k = 0; k < 200 && m < until; k++) { await new Promise((r) => setTimeout(r, 50)); x.ear.getFloatTimeDomainData(d); m = Math.max(m, ...d.map(Math.abs)); } return m; };
      window.still = async (id) => { const x = f.engine.live.get(id), d = new Float32Array(8192); for (let k = 0; k < 400; k++) { await new Promise((r) => setTimeout(r, 50)); x.ear.getFloatTimeDomainData(d); if (Math.max(...d.map(Math.abs)) < 0.001) return true; } return false; };
      window.peakOf = (s) => { let m = 0; for (const c of [s.left, s.right]) for (const v of c) m = Math.max(m, Math.abs(v)); return m; }; });
  };
  await enter();
  const W = (fn, a) => page.evaluate(fn, a), B = (name) => page.getByRole("button", { name, exact: true }), key = (k) => page.keyboard.press(k), shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: path.join(out, name) }); }, preset = (name) => page.locator("#chooser .grid button", { hasText: new RegExp(`^${name}$`) }), on = () => W(() => window.flowstation.engine.on.id), side = (name) => page.locator("#chooser .synths button", { hasText: new RegExp(`^${name}$`) });
  const choose = async (synth, name, id) => { await page.getByRole("button", { name: /^Instrument of the next idea: / }).click(); await side(synth).click(); await preset(name).click(); await page.waitForFunction((id) => window.flowstation.engine.on.id === id, id, { timeout: 60000 }); };
  assert.deepEqual([...new Set(asked)], ["piano"], "only the piano comes by itself"); assert.deepEqual(await W(() => window.flowstation.engine.synths.map((s) => s.name)), ["Piano", "String Model", "Concert Flute", "French Horn", "Reed Organ"]);

  // Chosen for the first time, with a key held: what was sounding is let go of, and the next is what's heard and kept.
  await W(() => sendMidi(0x90, 48, 100)); assert.ok(await W(() => loudest("piano")) > 0.01); await choose("Concert Flute", "Concert Flute", "concert-flute"); await shot("s1-chooser.png"); assert.ok(await W(() => still("piano")), "nothing's left ringing on the one before");
  assert.equal(await page.locator("#chooser .note").textContent(), ""); await W(() => { sendMidi(0x80, 48, 0); sendMidi(0x90, 72, 90); }); assert.ok(await W(() => loudest("concert-flute")) > 0.01, "the flute sounds"); assert.ok(await W(() => still("piano"))); await W(() => sendMidi(0x80, 72, 0)); await key("Escape"); await page.waitForFunction(() => !window.flowstation.chooser.for);
  assert.equal(await on(), "concert-flute"); await page.waitForFunction(() => window.flowstation.scratch.list[0]?.sound.patch.synth === "concert-flute", null, { timeout: 20000 }); assert.equal(asked.filter((x) => x === "concert-flute").length, 1, "fetched once"); step("the flute is fetched when it's chosen, and is what's heard and kept");

  // Every one of them, live and rendered. No more than three are kept running, and the piano's always one.
  for (const [synth, name, id] of [["String Model", "Violin Arco", "string-model"], ["French Horn", "Heroic", "french-horn"], ["Reed Organ", "Parlor", "reed-organ"]]) {
    await choose(synth, name, id); await W(() => sendMidi(0x90, 64, 100)); const live = await W((id) => loudest(id), id); await W(() => sendMidi(0x80, 64, 0)); await key("Escape"); await page.waitForFunction(() => !window.flowstation.chooser.for);
    const made = await W(async (id) => { const e = window.flowstation.engine, s = e.synths.find((x) => x.id === id), r = await e.render({ events: [[0, [0x90, 64, 100]], [1, [0x80, 64, 0]]], seconds: 1.2 }, s.presets.find((p) => p.id === `${id}/init`).patch); return [peakOf(r), e.worker]; }, id);
    assert.ok(live > 0.01 && made[0] > 0.01 && made[0] <= 1 && !made[1], `${id}: ${live}, ${made}`); console.log(`  ${id}: ${live.toFixed(2)} live, ${made[0].toFixed(2)} rendered`);
  }
  const kept = await W(() => [...window.flowstation.engine.live.keys()]); assert.equal(kept.length, 3); assert.ok(kept.includes("piano") && kept.includes("reed-organ")); step("each of them sounds, live and rendered");

  // One that isn't heard stops working once it has rung out, and goes on when it's wanted again.
  const other = kept.find((x) => x !== "piano" && x !== "reed-organ"); await page.waitForFunction((id) => window.flowstation.engine.live.get(id).ctx.state === "suspended", other, { timeout: 60000 }); assert.equal(await W(() => window.flowstation.engine.ctx.state), "running");
  // An idea that was played on one that's been let go of is heard on it again, then what's for playing comes back.
  const i = await W(() => window.flowstation.scratch.list.findIndex((x) => x.sound.patch.synth === "concert-flute")); assert.equal(await W(() => window.flowstation.engine.has({ synth: "concert-flute" })), false);
  await W((i) => window.flowstation.ideas.play(window.flowstation.scratch.list[i]), i); await page.waitForFunction(() => window.flowstation.ideas.playing, null, { timeout: 60000 }); assert.equal(await on(), "concert-flute"); await page.waitForFunction(() => !window.flowstation.ideas.playing, null, { timeout: 60000 }); assert.equal(await on(), "reed-organ"); assert.equal(asked.filter((x) => x === "concert-flute").length, 1);
  // Stopped before it's here, it doesn't begin after all.
  await W(async () => { const f = window.flowstation, x = { ...f.scratch.list[0], sound: { name: "Heroic", patch: f.engine.synths.find((s) => s.id === "french-horn").presets[0].patch } }; f.ideas.play(x); f.ideas.stop(); await f.engine.bring(x.sound.patch); await new Promise((r) => setTimeout(r, 200)); }); assert.equal(await W(() => window.flowstation.ideas.playing), null); step("they rest when they aren't heard, and come back");

  // Tracks and chords: a chord has all its notes on a flute too, which otherwise plays one at a time.
  const chord = await W(async () => {
    const f = window.flowstation, { struckTogether } = await import(`./${document.body.dataset.app}/chords.js`), sound = { name: "Concert Flute", patch: f.engine.synths.find((s) => s.id === "concert-flute").presets.find((p) => p.id === "concert-flute/init").patch }, hz = (n) => 440 * 2 ** ((n - 69) / 12), ev = [60, 64, 67].flatMap((n) => [[0, [0x90, n, 90]], [2, [0x80, n, 0]]]).sort((a, b) => a[0] - b[0]);
    const strong = (s, n) => { let a = 0, b = 0; const from = s.sampleRate, N = s.sampleRate / 2; for (let k = 0; k < N; k++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N), v = s.left[from + k] * w, p = (2 * Math.PI * hz(n) * k) / s.sampleRate; a += v * Math.cos(p); b += v * Math.sin(p); } return (Math.hypot(a, b) / N) * 4; };
    const all = []; for (const s of [sound, struckTogether(sound)]) { const r = await f.engine.render({ events: ev, seconds: 2.2 }, s.patch); all.push([60, 64, 67].map((n) => strong(r, n) > 0.003)); } return all; });
  assert.ok(chord[0].filter(Boolean).length < 3, `by itself it plays one: ${chord[0]}`); assert.deepEqual(chord[1], [true, true, true]);
  await W(async () => { const f = window.flowstation, i = f.scratch.list.find((x) => x.sound.patch.synth === "concert-flute"); f.begin(i); const w = f.work; w.chords.place({ root: 0, notes: [0, 4, 7] }); w.piece.chordTrack.sound = { name: "Parlor", patch: f.engine.synths.find((s) => s.id === "reed-organ").presets.find((p) => p.id.endsWith("/Parlor") || p.patch.name === "Parlor").patch }; w.did("the chords' instrument"); });
  await page.waitForFunction(() => { const p = window.flowstation.pieces; return p.plan?.clips.length >= 2 && p.plan.clips.every((c) => p.clips.has(c.key)); }, null, { timeout: 120000 }); assert.ok(await W(() => { const p = window.flowstation.pieces; return p.plan.clips.every((c) => p.clips.get(c.key).getChannelData(0).some((v) => Math.abs(v) > 0.005)); }), "each track has sound in it"); await shot("s2-project.png"); step("tracks and chords are played on them");

  // What's played live is as loud as its track, whichever that is, and what's on the others isn't touched by it.
  const quiet = (id) => W(async (id) => { const x = window.flowstation.engine.live.get(id), a = (x.ear2 ??= (() => { const a = x.ctx.createAnalyser(); a.fftSize = 16384; x.own.connect(a); return a; })()), d = new Float32Array(16384); for (let k = 0; k < 200; k++) { await new Promise((r) => setTimeout(r, 100)); a.getFloatTimeDomainData(d); if (d.every((v) => Math.abs(v) < 3e-5)) return true; } return false; }, id), live = async (id, v) => { await quiet(id); await page.locator("#work .part .level input").nth(2).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, v); await page.waitForFunction((id) => { const x = window.flowstation.engine.live.get(id); return Math.abs(x.own.gain.value - (x.to ?? 1)) < 0.0005; }, id); await W(() => sendMidi(0x90, 64, 90)); const r = await W(async (id) => { const x = window.flowstation.engine.live.get(id), a = x.ear2, d = new Float32Array(16384); let m = 0; for (let k = 0; k < 12; k++) { await new Promise((r) => setTimeout(r, 120)); a.getFloatTimeDomainData(d); m = Math.max(m, Math.sqrt(d.reduce((t, v) => t + v * v, 0) / d.length)); } return m; }, id); await W(() => sendMidi(0x80, 64, 0)); return r; }, arm = (k) => W((k) => { const w = window.flowstation.work, id = w.piece.parts[k].id; if (w.armed !== id) w.arm(id); }, k);
  for (const [id, n] of [["french-horn", "french-horn/init"], ["piano", "init"]]) {
    await W(([id, n]) => { const f = window.flowstation, x = f.work.piece.parts[2]; x.sound = { name: id, patch: f.engine.synths.find((s) => s.id === id).presets.find((p) => p.id === n).patch }; x.picked = true; f.work.did("an instrument"); }, [id, n]); await arm(2); await page.waitForFunction((id) => window.flowstation.engine.on.id === id, id, { timeout: 60000 });
    const loud = await live(id, 0.8), less = await live(id, 0.4), down = 20 * Math.log10(less / loud); assert.ok(down < -18 && down > -30, `${id}: ${down} dB, for 24 down`); assert.ok((await live(id, 0)) < loud / 300, "silent"); console.log(`  ${id}, live on track 3: ${down.toFixed(1)} dB for 24 down`);
  }
  await live("piano", 0.5); const level = (id) => W((id) => { const e = window.flowstation.engine; return [e.live.get(id).to ?? 1, e.out.gain.value.toFixed(2), e.volume.toFixed(2)]; }, id), [own, tracks, all] = await level("piano"); near(own, 10 ** (-18 / 20), 0.001, "the piano's own level"); assert.equal(tracks, all, "the tracks go past it"); await arm(0); assert.equal(await W(() => window.flowstation.work.level), 1, "another track, another level"); await arm(2); await W(() => window.flowstation.menu.play()); assert.equal(await W(() => (window.flowstation.engine.lentLevel || window.flowstation.engine.level)()), 1); assert.equal(await W(() => window.flowstation.engine.on.to ?? 1), 1, "outside a project, as it's played"); step("what's played live is as loud as its track");

  // Opened again on what was played last. If it can't be had, the piano's there instead, and it's said.
  await W(() => window.flowstation.menu.play()); assert.equal(await on(), "reed-organ"); await enter(); assert.equal(await on(), "reed-organ"); assert.match(await page.locator("#recent .next").textContent(), /Parlor/); await W(() => sendMidi(0x90, 60, 90)); assert.ok(await W(() => loudest("reed-organ")) > 0.005); await W(() => sendMidi(0x80, 60, 0));
  const had = errors.length; await page.route("**/french-horn-*/synth.wasm", (r) => r.fulfill({ status: 503, body: "" })); await page.getByRole("button", { name: /^Instrument of the next idea: / }).click(); await side("French Horn").click(); await preset("Heroic").click(); await page.waitForFunction(() => /couldn't be brought in/.test(document.getElementById("toast").textContent), null, { timeout: 30000 }); assert.equal(await on(), "reed-organ"); await key("Escape");
  await enter(); assert.equal(await on(), "piano"); await page.waitForFunction(() => /The French Horn couldn't be brought in, so this is the piano/.test(document.getElementById("toast").textContent), null, { timeout: 15000 }); assert.match(await page.locator("#recent .next").textContent(), /Yamaha C5/); assert.ok(errors.slice(had).every((e) => /503|synth\.wasm/.test(e)), JSON.stringify(errors)); errors.length = had; await page.unroute("**/french-horn-*/synth.wasm"); await choose("French Horn", "Heroic", "french-horn"); await key("Escape"); step("it opens on what was played last, or on the piano if that can't be had");
  await B("Menu").click(); await B("About").click(); const said = await page.locator("#about").textContent(); for (const x of ["Versilian Studios", "Kamila Borowiak", "Universitat Pompeu Fabra", "Chatziioannou", "Terrien"]) assert.ok(said.includes(x), x); await key("Escape");
  assert.deepEqual(errors, []); step("no errors on the page"); await browser.close(); server.close();
})().catch((e) => { console.error(e); browser?.close(); server.close(); process.exitCode = 1; });
