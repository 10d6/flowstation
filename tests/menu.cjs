// The menu, in headless Chromium: what's in it, the projects used last, opening one, and About.
//   node tests/menu.cjs [dist] [test-out]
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
  const enter = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/preview/`);
    await page.waitForFunction(() => /ready/.test(document.getElementById("load").textContent), null, { timeout: 60000 });
    await page.locator("#begin").click(); await page.waitForFunction(() => document.getElementById("welcome").classList.contains("gone") && window.midiReady(), null, { timeout: 60000 });
    await page.evaluate(() => { const f = window.flowstation, a = f.engine.ctx.createAnalyser(); a.fftSize = 8192; f.engine.out.connect(a); window.peak = () => { const d = new Float32Array(8192); a.getFloatTimeDomainData(d); return Math.max(...d.map(Math.abs)); };
      // An idea in scratch: a note on each of these beats, at a tempo.
      window.shelve = (name, bpm, beats, base, bend = 0, sound = f.tracker.sound) => { const T = [100]; for (let k = 1; k < 40; k++) T.push(T[k - 1] + (60 / bpm) * (1 + bend * Math.sin(k))); const at = (q) => T[Math.floor(q)] + (q % 1) * (T[Math.floor(q) + 1] - T[Math.floor(q)]), n = (i) => base + [0, 4, 7, 5, 2, 9, 7, 4][i % 8], events = beats.flatMap((q, i) => [[at(q), [0x90, n(i), 84]], [at(q + 0.8), [0x80, n(i), 60]]]).sort((a, b) => a[0] - b[0]);
        const i = f.scratch.take({ start: events[0][0], end: events.at(-1)[0], before: [], events, sound, beats: { beats: T, meter: 4, follow: bend > 0 } }); if (name) i.name = name; f.work.panel.update(); return i.id; }; });
  };
  await enter();
  const W = (fn, a) => page.evaluate(fn, a), settled = () => page.waitForFunction(() => { const p = window.flowstation.pieces; return p.plan && p.plan.clips.every((c) => p.clips.has(c.key)); }, null, { timeout: 90000 });
  await W(() => { window.flowstation.world.draw = () => {}; });
  const menu = page.getByRole("button", { name: "Menu", exact: true }), item = (name) => page.locator("#menus").getByRole("button", { name, exact: true }), files = async () => { await menu.click(); await item("Files").click(); }, shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: path.join(out, name) }); }, key = (k) => page.keyboard.press(k), last = () => page.locator("#files .last b").allTextContents();

  // Only the button shows, until it's pressed.
  assert.equal(await page.locator("#controls button:visible").count(), 1); await menu.click();
  assert.deepEqual(await page.locator("#menus button:visible").allTextContents(), ["Files", "Background", "Setup", "About"]); await key("Escape"); assert.equal(await page.locator("#menus").isVisible(), false);
  await menu.click(); await page.mouse.click(900, 300); assert.equal(await page.locator("#menus").isVisible(), false, "a click elsewhere puts it away");
  await menu.click(); await item("Background").click(); assert.equal(await page.locator("#panel h2").textContent(), "Background"); assert.equal(await page.locator("#menus").isVisible(), false); await shot("m1-background.png"); await key("Escape"); assert.equal(await page.locator("#panel").isVisible(), false);
  step("one button, and what's under it");

  // With nothing played there's nothing to save, and no projects yet.
  await files(); assert.deepEqual(await page.locator("#files button").allTextContents(), ["Open…", "New project", "New idea", "Save idea", "Export idea…"]); assert.ok(await item("Save idea").isDisabled() && await item("Export idea…").isDisabled()); await item("New project").click(); await page.waitForFunction(() => window.flowstation.work.piece); assert.equal(await W(() => window.flowstation.work.piece.name), "Project 1");
  await files(); assert.ok(await item("Save").isDisabled(), "an empty one isn't kept, so it can't be saved"); await key("Escape"); assert.ok(await W(() => !!window.flowstation.work.piece), "Esc closes the menu, and nothing else");
  // Twelve of them: the last ten are there, newest first, and opening an old one brings it up.
  await W(async () => { const f = window.flowstation; f.ideas.setClicking(false); const id = shelve("Tune", 100, [0, 1, 2, 3], 60), i = f.scratch.list.find((x) => x.id === id); f.work.hide(); for (let k = 1; k <= 12; k++) { const p = f.pieces.fresh(); f.work.show(p); await f.work.bring(i, { at: 0, part: p.parts[0].id }); p.name = `Song ${k}`; f.work.did("the name"); f.work.hide(); await new Promise((r) => setTimeout(r, 5)); } });
  await files(); assert.deepEqual(await last(), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3].map((n) => `Song ${n}`)); assert.equal(await page.locator("#files .last span").first().textContent(), "Today"); await shot("m2-files.png");
  await item("Open…").click(); assert.equal(await page.locator("#opener .open").count(), 12); await shot("m3-open.png"); await page.locator("#opener .open", { hasText: "Song 1" }).last().click(); await page.waitForFunction(() => window.flowstation.work.piece?.name === "Song 1"); assert.equal(await page.locator("#opener").isVisible(), false);
  await files(); assert.deepEqual((await last()).slice(0, 2), ["Song 1", "Song 12"]); assert.equal(await page.locator("#files [aria-current]").textContent(), "Song 1Today"); await shot("m4-in-a-project.png"); await page.locator("#files .last", { hasText: "Song 5" }).click(); await page.waitForFunction(() => window.flowstation.work.piece?.name === "Song 5"); step("the last ten projects, by when they were used");

  // Save and Export are for the one that's open.
  await files(); await item("Export…").click(); assert.deepEqual(await page.locator("#export .setting > div > div").allTextContents(), ["The whole project", "Each track", "MIDI"]); assert.equal(await page.locator("#export .whose").textContent(), "Song 5"); await shot("m5-export.png"); await key("Escape"); assert.equal(await page.locator("#export").isVisible(), false); assert.ok(await W(() => !!window.flowstation.work.piece));
  const wait = page.waitForEvent("download", { timeout: 60000 }); await files(); await item("Save").click(); assert.match((await wait).suggestedFilename(), /^Song 5\.zip$/);
  // New idea puts it away, kept, and goes back to playing. The keys mean what they did.
  await files(); await item("New idea").click(); assert.deepEqual(await W(() => [window.flowstation.work.piece, document.getElementById("recent").hidden, window.flowstation.pieces.list.length, document.activeElement === document.body]), [null, false, 12, true]); assert.match(await page.locator("#toast").textContent(), /Song 5 is under Files/); step("saved, exported, and put away");

  // Deleting asks once, and can be undone. Nothing under the window hears its keys.
  await files(); await item("Open…").click(); const gone = page.getByRole("button", { name: "Delete Song 7", exact: true }); await gone.click(); assert.equal(await gone.textContent(), "Really?"); await gone.click(); assert.equal(await page.locator("#opener .open").count(), 11); await key("Enter"); await page.mouse.click(5, 5); assert.equal(await page.locator("#opener").isVisible(), false); assert.equal(await W(() => window.flowstation.work.piece), null);
  await key("Control+z"); assert.equal(await W(() => window.flowstation.pieces.list.length), 12); assert.match(await page.locator("#toast").textContent(), /Undid deleting Song 7/); step("one is deleted, and brought back");

  // About says what the licences ask.
  await menu.click(); await item("About").click(); const said = await page.locator("#about").textContent(); for (const x of ["Alexander Holm", "Daniel Trueman", "Kurt James Werner", "University of Iowa", "Simon Dalzell", "Olaf Frohn", "Google Inc.", "Apple Inc.", "Rich Felker", "Redistributions in binary form"]) assert.ok(said.includes(x), x);
  assert.equal(await page.locator("#about a").evaluateAll((l) => l.filter((a) => a.target !== "_blank" || !a.href.startsWith("https://")).length), 0); await shot("m6-about.png"); await key("Escape"); assert.equal(await page.locator("#about").isVisible(), false); step("About has the credits");

  // Playing still puts it away, and on a phone it fits.
  await W(async () => { sendMidi(0x90, 60, 80); await new Promise((r) => setTimeout(r, 100)); sendMidi(0x80, 60, 0); }); await page.waitForFunction(() => getComputedStyle(document.getElementById("controls")).opacity === "0", null, { timeout: 8000 }); await W(() => document.body.classList.remove("playing"));
  await page.setViewportSize({ width: 390, height: 780 }); await files(); await shot("m7-phone.png"); assert.ok(await item("About").evaluate((e) => e.getBoundingClientRect().bottom <= e.parentElement.getBoundingClientRect().bottom), "nothing is squeezed out"); assert.ok(await page.locator("#menus").evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })); await key("Escape"); step("playing puts it away, and it fits a phone");

  // What was used last is still known after a reload.
  await page.setViewportSize({ width: 1280, height: 760 }); await enter(); await page.waitForFunction(() => window.flowstation.pieces.list.length === 12); await files(); assert.deepEqual((await last()).slice(0, 3), ["Song 5", "Song 1", "Song 12"]); step("and it's all there after a reload");
  assert.deepEqual(errors, []); step("no errors on the page"); await browser.close(); server.close();
})().catch((e) => { console.error(e); browser?.close(); server.close(); process.exitCode = 1; });
