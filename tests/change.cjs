// Changing an idea's notes, in headless Chromium: transposed, by octaves, and to the chords.
//   node tests/change.cjs [dist] [test-out]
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
  const keys = () => W(() => { const w = window.flowstation.work; return w.roll.shown.get(w.piece.placed[0].id).notes.map((n) => n.n); }), key = (k) => page.keyboard.press(k), press = (group, name) => page.locator(`.pop [aria-label="${group}"]`).getByRole("button", { name, exact: true }).click(), said = () => page.locator(".pop p").first().textContent();
  // While the key's a guess, moving an idea may change it. The idea goes on in the one it was moved in first.
  const inKey = () => W(() => { const k = window.flowstation.work.piece.placed[0].versions[0].change.key; return `${k.home} ${k.scale}`; }); await key("Shift+ArrowUp"); const first = await inKey(); for (let k = 0; k < 5; k++) { await key("Shift+ArrowUp"); assert.equal(await inKey(), first); } for (let k = 0; k < 6; k++) await key("Shift+ArrowDown"); assert.deepEqual(await keys(), [60, 64, 67, 65]); await W(() => window.flowstation.work.chords.setKey({ home: 0, scale: "major" }));
  assert.deepEqual(await keys(), [60, 64, 67, 65]); await page.locator("#work .bench").getByRole("button", { name: "Change" }).click(); await press("Transpose", "Transpose up"); await press("Transpose", "Transpose up"); assert.deepEqual(await keys(), [64, 67, 71, 69]); assert.equal(await said(), "Up 2 steps in C major."); assert.equal(await W(() => document.activeElement.className), "", "the buttons let go, so Space plays");
  await press("Transpose by", "Exactly"); assert.deepEqual(await keys(), [64, 68, 71, 69], "a third is still a third"); assert.equal(await said(), "Up 4 semitones."); await press("Transpose by", "In the key"); assert.deepEqual(await keys(), [64, 67, 71, 69]); await press("Octave", "Octave down"); assert.deepEqual(await keys(), [52, 55, 59, 57]); step("transposed in the key or exactly, and by octaves");
  await key("Control+z"); assert.equal(await page.locator(".pop").isVisible(), true, "it stays open, and shows how it is now"); assert.equal(await page.locator('.pop [aria-label="Octave"] output').textContent(), "0"); await page.locator(".pop").getByRole("button", { name: "As played" }).click(); assert.deepEqual(await keys(), [60, 64, 67, 65]); assert.equal(await W(() => { const w = window.flowstation.work; return w.piece.placed[0].versions[0].change; }), undefined);
  await key("Shift+ArrowUp"); assert.deepEqual(await keys(), [62, 65, 69, 67]); await key("Shift+ArrowDown"); await key("Shift+ArrowDown"); assert.deepEqual(await keys(), [59, 62, 65, 64]); await key("Shift+ArrowUp"); assert.equal(await W(() => window.flowstation.work.piece.placed[0].part === window.flowstation.work.piece.parts[0].id), true, "it's still on its track"); step("by keys too, and back as it was played");
  // To the chords. C is there: only the F isn't in it. Then the chord changes, and the melody goes along.
  await press("Snap to chords", "All notes"); assert.deepEqual(await keys(), [60, 64, 67, 64]); assert.match(await page.locator('.pop p[role="status"]').textContent(), /^1 of 4 notes is moved/); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, "g1-change.png") });
  const heard = () => W(async () => { const P = window.flowstation.pieces; while (!P.plan.clips.every((c) => P.clips.has(c.key))) await new Promise((r) => setTimeout(r, 30)); return P.plan.clips.find((c) => c.part === window.flowstation.work.piece.parts[0].id).events.filter(([, b]) => b[0] === 0x90).map(([, b]) => b[1]); }); assert.deepEqual(await heard(), [60, 64, 67, 64], "it's what is played");
  await W(() => { const w = window.flowstation.work; w.chords.choose(w.piece.chords[0].id); w.chords.place({ root: 5, notes: [0, 4, 7] }); }); assert.deepEqual(await keys(), [60, 65, 65, 65]); assert.deepEqual(await heard(), [60, 65, 65, 65]);
  // The map goes by the notes as they'd be without that, or the chord that's there would always suit them best.
  await W(() => { const w = window.flowstation.work; w.chords.clear(); w.chords.show(true); w.chords.aimAt({ at: 0, length: 4 }); }); assert.deepEqual(await W(() => { const w = window.flowstation.work; return w.chords.all.filter((n) => n.i === w.piece.placed[0]).map((n) => n.n); }), [60, 64, 67, 65]); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, "g2-snapped.png") }); await key("Control+z"); assert.deepEqual(await keys(), [60, 64, 67, 64]); step("to the chords, and along with them when they change");
  // Setting the key changes no note; and with none, it's by semitones.
  await W(() => { const w = window.flowstation.work; w.chords.show(false); w.roll.pick(w.piece.placed[0].id); w.change(w.chosen, { snap: undefined, steps: 1 }); w.chords.setKey({ home: 3, scale: "major" }); }); assert.deepEqual(await keys(), [62, 65, 69, 67]); await W(() => { const w = window.flowstation.work; delete w.piece.placed[0].versions[0].change; w.chords.setKey({ none: true }); w.roll.pick(null); w.roll.pick(w.piece.placed[0].id); }); await key("Shift+ArrowUp"); assert.deepEqual(await keys(), [61, 65, 68, 66]); step("the key changes no note, and without one it's by semitones");
  assert.deepEqual(errors, []); step("no errors on the page");
  await browser.close(); server.close();
})().catch(async (e) => { console.error(e); await browser?.close().catch(() => {}); process.exit(1); });
