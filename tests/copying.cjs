// Copying on the tracks, in headless Chromium: ideas, chords and bars, by keys, buttons and dragging.
//   node tests/copying.cjs [dist] [test-out]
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
    for (const [k, v] of [["detail", '"light"'], ["look", '"painted"']]) if (!localStorage.getItem(`flowstation:${k}`)) localStorage.setItem(`flowstation:${k}`, v);
    const port = { id: "test", name: "Test keyboard", state: "connected", onmidimessage: null };
    window.sendMidi = (...d) => port.onmidimessage({ data: new Uint8Array(d), timeStamp: performance.now() }); window.midiReady = () => !!port.onmidimessage;
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([["test", port]]), onstatechange: null }); delete window.showDirectoryPicker;
  });
  const enter = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/preview/`);
    await page.waitForFunction(() => /ready/.test(document.getElementById("load").textContent), null, { timeout: 60000 });
    await page.getByRole("button", { name: /Soothing/ }).click(); await page.waitForFunction(() => document.getElementById("welcome").classList.contains("gone") && window.midiReady(), null, { timeout: 60000 });
    await page.evaluate(() => { const f = window.flowstation, a = f.engine.ctx.createAnalyser(); a.fftSize = 8192; f.engine.out.connect(a); window.peak = () => { const d = new Float32Array(8192); a.getFloatTimeDomainData(d); return Math.max(...d.map(Math.abs)); };
      // An idea in scratch: a note on each of these beats, at a tempo.
      window.shelve = (name, bpm, beats, base, bend = 0, sound = f.tracker.sound) => { const T = [100]; for (let k = 1; k < 40; k++) T.push(T[k - 1] + (60 / bpm) * (1 + bend * Math.sin(k))); const at = (q) => T[Math.floor(q)] + (q % 1) * (T[Math.floor(q) + 1] - T[Math.floor(q)]), n = (i) => base + [0, 4, 7, 5, 2, 9, 7, 4][i % 8], events = beats.flatMap((q, i) => [[at(q), [0x90, n(i), 84]], [at(q + 0.8), [0x80, n(i), 60]]]).sort((a, b) => a[0] - b[0]);
        const i = f.scratch.take({ start: events[0][0], end: events.at(-1)[0], before: [], events, sound, beats: { beats: T, meter: 4, follow: bend > 0 } }); if (name) i.name = name; f.work.panel.update(); return i.id; }; });
  };
  await enter();
  const W = (fn, a) => page.evaluate(fn, a), settled = () => page.waitForFunction(() => { const p = window.flowstation.pieces; return p.plan && p.plan.clips.every((c) => p.clips.has(c.key)); }, null, { timeout: 90000 });

  // Painting's left out, except for pictures: it says nothing here, and it's slow without a graphics card.
  await W(async () => { const f = window.flowstation, w = f.work, p = f.pieces.fresh(); f.world.draw = () => {}; f.ideas.setClicking(false); w.show(p); const T = shelve("Tune", 100, [0, 1, 2, 3], 60), L = shelve("Low", 100, [0, 2], 40); for (const [k, id] of [T, L].entries()) await w.bring(f.scratch.list.find((i) => i.id === id), { at: 0, part: p.parts[k].id, drop: true }); w.chords.place({ root: 0, notes: [0, 4, 7] }, { at: 0, length: 4 }); w.roll.pick(p.placed[0].id); w.go(0); });
  const at = () => W(() => { const p = window.flowstation.work.piece; return p.placed.map((i) => [p.parts.findIndex((x) => x.id === i.part), i.at]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); }), chords = () => W(() => window.flowstation.work.piece.chords.map((c) => [c.root, c.at, c.length])), key = (k) => page.keyboard.press(k);
  assert.deepEqual(await at(), [[0, 0], [1, 0]]); await key("Control+d"); await key("Control+d"); assert.deepEqual(await at(), [[0, 0], [0, 4], [0, 8], [1, 0]]); assert.equal(await W(() => window.flowstation.work.chosen.at), 8, "the new one's chosen"); await page.getByRole("button", { name: "Duplicate" }).click(); assert.equal((await at()).length, 5); for (let k = 0; k < 3; k++) await key("Control+z"); assert.deepEqual(await at(), [[0, 0], [1, 0]]); step("Ctrl D puts another right after, by key or button, and it's undone");
  await W(() => { const w = window.flowstation.work; w.roll.pick(w.piece.placed.find((i) => i.at === 0).id); w.go(8); }); await key("Control+c"); assert.equal((await at()).length, 2); await key("Control+v"); await key("Control+v"); assert.deepEqual(await at(), [[0, 0], [0, 8], [0, 12], [1, 0]]); assert.equal(await W(() => window.flowstation.work.at), 16, "the playhead goes on");
  await W(() => { const w = window.flowstation.work; w.go(0); w.choose(null); w.choose(w.piece.parts[2].id); }); await key("Control+v"); assert.deepEqual((await at()).at(-1), [2, 0], "on a track that's chosen"); await key("Control+x"); assert.equal((await at()).length, 4); await W(() => { const w = window.flowstation.work; w.go(4); }); await key("Control+v"); assert.deepEqual((await at()).at(-1), [2, 4]); step("copied, cut and pasted at the playhead");
  // Words left selected somewhere, by typing a name or a tempo, don't get in the way.
  for (const [what, press] of [["#work .title", 2], ["#work input[type=number]", 2], ["#work .part", 2]]) for (const k of ["c", "x"]) {
    await W(() => { window.flowstation.work.clip = null; }); await page.locator(what).first().click({ clickCount: press }); await page.locator("#work .roll .idea").first().click(); const n = (await at()).length; await key(`Control+${k}`); assert.equal(await W(() => !!window.flowstation.work.clip), true, `${k} after ${what}`); assert.equal((await at()).length, n - (k === "x" ? 1 : 0)); if (k === "x") await key("Control+z");
  }
  await page.locator("#work .title").click({ clickCount: 3 }); await W(() => { window.flowstation.work.clip = null; }); await key("Control+c"); assert.equal(await W(() => window.flowstation.work.clip), null, "in a name, it's the words"); await page.locator("#work .roll .idea").first().click(); await key("Control+c"); await W(() => { const w = window.flowstation.work; w.choose(null); w.go(4); }); step("words left selected don't stop it");
  // Dragged with Alt.
  await W(() => { const w = window.flowstation.work; w.roll.fit(true); w.roll.draw(); }); await page.waitForTimeout(500); const box = async (lane, q) => { const b = await page.locator("#work .roll").boundingBox(), [x, y] = await W(([l, q]) => { const r = window.flowstation.work.roll; return [r.x(q), r.top(l) + r.talls[l] / 2]; }, [lane, q]); return [b.x + x, b.y + y]; }, drag = async (a, b, shot) => { await page.keyboard.down("Alt"); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(a[0] + 9, a[1]); await page.mouse.move(...b, { steps: 4 }); await page.waitForTimeout(300); if (shot) await page.screenshot({ path: path.join(out, shot) }); await page.mouse.up(); await page.keyboard.up("Alt"); await page.waitForTimeout(300); };
  await drag(await box(1, 1), await box(3, 9), "c1-alt.png"); assert.deepEqual((await at()).filter(([l]) => l === 1 || l === 3), [[1, 0], [3, 8]], "the one it's from stays"); await key("Control+z"); assert.equal((await at()).filter(([l]) => l === 3).length, 0);
  // On top of another they're one.
  const n = (await at()).length; await drag(await box(1, 1), await box(0, 1)); assert.equal((await at()).length, n); assert.equal(await W(() => { const w = window.flowstation.work; return w.roll.shown.get(w.piece.placed.find((i) => i.part === w.piece.parts[0].id && i.at === 0).id).notes.length; }), 6); await key("Control+z"); step("dragged with Alt, a copy goes there");
  // A chord.
  await page.locator("#work .chord").first().click(); await key("Control+d"); assert.deepEqual(await chords(), [[0, 0, 4], [0, 4, 4]]); { const b = await page.locator("#work .lane").boundingBox(), x = (q) => W((q) => window.flowstation.work.roll.x(q), q); await drag([b.x + (await x(1)), b.y + 12], [b.x + (await x(13)), b.y + 12]); } assert.deepEqual(await chords(), [[0, 0, 4], [0, 4, 4], [0, 12, 4]]); await key("Control+z"); await key("Control+z"); assert.deepEqual(await chords(), [[0, 0, 4]]); step("chords too");
  // Bars, on every track.
  await key("Escape"); await key("Escape"); await key("Escape"); await W(() => { const w = window.flowstation.work, p = w.piece; p.placed = p.placed.filter((i) => i.at === 0); w.did("clearing"); w.roll.stretch(0, 4); }); assert.equal(await page.locator("#work .bench b").textContent(), "Bar 1"); await page.waitForTimeout(400); await page.screenshot({ path: path.join(out, "c2-bars.png") });
  await key("Control+d"); await key("Control+d"); assert.deepEqual(await at(), [[0, 0], [0, 4], [0, 8], [1, 0], [1, 4], [1, 8]]); assert.deepEqual(await chords(), [[0, 0, 4], [0, 4, 4], [0, 8, 4]]); assert.deepEqual(await W(() => { const r = window.flowstation.work.piece.region; return [r.from, r.to, r.on]; }), [8, 12, true]); await key("Control+z"); assert.equal((await at()).length, 4); assert.deepEqual(await W(() => window.flowstation.work.piece.region.from), 4, "all of it's one step");
  await key("Control+c"); await W(() => window.flowstation.work.go(16)); await page.getByRole("button", { name: "Paste" }).click(); assert.deepEqual((await at()).filter(([, q]) => q === 16), [[0, 16], [1, 16]]); assert.equal((await chords()).at(-1)[1], 16);
  const heard = await W(async () => { const f = window.flowstation, P = f.pieces, wait = (ms) => new Promise((r) => setTimeout(r, ms)); while (!P.plan.clips.every((c) => P.clips.has(c.key))) await wait(30); f.work.round(false); f.work.toggle(16); let m = 0; while (!P.playing) await wait(10); while (P.playing && P.beat < 18) { await wait(20); m = Math.max(m, window.peak()); } P.stop(); return { m, keys: new Set(P.plan.clips.map((c) => c.key)).size, clips: P.plan.clips.length }; }); assert.ok(heard.m > 0.01 && heard.keys <= 3 && heard.clips === 9, `copies are heard, and share their audio: ${JSON.stringify(heard)}`); step("a stretch of bars is copied on every track, with its chords, and heard");
  // Into another piece; and typing isn't copying.
  await W(() => { const f = window.flowstation; f.work.hide(); f.work.show(f.pieces.fresh()); }); await key("Control+v"); assert.deepEqual(await at(), [[0, 0], [1, 0]]); assert.equal((await chords()).length, 1); await page.locator("#work .title").focus(); await key("Control+a"); await key("Control+c"); assert.equal((await at()).length, 2); step("into another piece");
  assert.deepEqual(errors, []); step("no errors on the page");
  await browser.close(); server.close();
})().catch(async (e) => { console.error(e); await browser?.close().catch(() => {}); process.exit(1); });
