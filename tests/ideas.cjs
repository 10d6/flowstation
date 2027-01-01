// The ideas' display, in headless Chromium: what's next, what was played, all of it by pages, and choosing instruments.
//   node tests/ideas.cjs [dist] [test-out]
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
  let waiting = null;   // what's looked at before the first click
  const enter = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/preview/`);
    await page.waitForFunction(() => /ready/.test(document.getElementById("load").textContent), null, { timeout: 60000 }); await waiting?.();
    await page.locator("#begin").click(); await page.waitForFunction(() => document.getElementById("welcome").classList.contains("gone") && window.midiReady(), null, { timeout: 60000 });
    await page.evaluate(() => { const f = window.flowstation, a = f.engine.ctx.createAnalyser(); a.fftSize = 8192; f.engine.out.connect(a); window.peak = () => { const d = new Float32Array(8192); a.getFloatTimeDomainData(d); return Math.max(...d.map(Math.abs)); };
      // An idea in scratch: a note on each of these beats, at a tempo.
      window.shelve = (name, bpm, beats, base, bend = 0, sound = f.tracker.sound) => { const T = [100]; for (let k = 1; k < 40; k++) T.push(T[k - 1] + (60 / bpm) * (1 + bend * Math.sin(k))); const at = (q) => T[Math.floor(q)] + (q % 1) * (T[Math.floor(q) + 1] - T[Math.floor(q)]), n = (i) => base + [0, 4, 7, 5, 2, 9, 7, 4][i % 8], events = beats.flatMap((q, i) => [[at(q), [0x90, n(i), 84]], [at(q + 0.8), [0x80, n(i), 60]]]).sort((a, b) => a[0] - b[0]);
        const i = f.scratch.take({ start: events[0][0], end: events.at(-1)[0], before: [], events, sound, beats: { beats: T, meter: 4, follow: bend > 0 } }); if (name) i.name = name; f.work.panel.update(); return i.id; }; });
  };
  // It's there from the start, faint, and nothing in it can be pressed: a click there begins, like anywhere else.
  const faint = (foot) => async () => { await page.waitForFunction((t) => document.querySelector("#recent .foot").textContent.trim() === t || (!t && document.querySelector("#recent .foot").hidden), foot); await page.waitForTimeout(1200); assert.deepEqual(await page.evaluate(() => { const r = document.getElementById("recent"), b = r.querySelector(".next").getBoundingClientRect(); return [r.hidden, Number(getComputedStyle(r).opacity) < 0.5, r.inert, document.elementFromPoint(b.x + 60, b.y + 15).closest("button")?.id, r.querySelectorAll(".lines .line").length]; }), [false, true, true, "begin", 0]); assert.match(await page.locator("#recent .next").textContent(), /Next idea.*Yamaha C5/); await page.screenshot({ path: path.join(out, foot ? "i0-waiting-again.png" : "i0-waiting.png") }); };
  waiting = faint(""); await enter(); assert.equal(await page.evaluate(() => document.getElementById("recent").inert), false);
  const W = (fn, a) => page.evaluate(fn, a), settled = () => page.waitForFunction(() => { const p = window.flowstation.pieces; return p.plan && p.plan.clips.every((c) => p.clips.has(c.key)); }, null, { timeout: 90000 });
  await W(() => { window.flowstation.world.draw = () => {}; });
  const key = (k) => page.keyboard.press(k), shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: path.join(out, name) }); }, line = (k) => page.locator("#recent .lines .line").nth(k), names = () => page.locator("#recent .lines input.name").evaluateAll((l) => l.map((e) => e.value)), B = (name) => page.getByRole("button", { name, exact: true }), sound = () => W(() => [window.flowstation.tracker.sound.name, window.flowstation.engine.patch.name]), preset = (name) => page.locator("#chooser .grid button", { hasText: new RegExp(`^${name}$`) });
  // Nothing yet: only what's next, on the piano.
  assert.equal(await page.locator("#recent .lines .line").count(), 0); assert.equal(await page.locator("#recent .foot").isVisible(), false); assert.match(await page.locator("#recent .next").textContent(), /Next idea.*Yamaha C5/); await shot("i1-empty.png");
  await W(() => { for (let k = 1; k <= 47; k++) shelve(`Idea ${k}`, 100, [0, 1, 2, 3, 4, 5, 6, 7].slice(0, 3 + (k % 6)), 40 + (k % 5) * 7); window.flowstation.recent.update(); }); assert.deepEqual(await names(), ["Idea 47", "Idea 46", "Idea 45"]); await shot("i2-three.png");

  // All of them, twenty to a page.
  await B("Show more").click(); assert.equal((await names()).length, 20); assert.equal(await page.locator("#recent .range").textContent(), "1–20 of 47"); assert.equal(await B("Newer ideas").isDisabled(), true); assert.ok(await W(() => { const r = document.getElementById("recent").getBoundingClientRect(), l = document.querySelector("#recent .lines"); return r.top >= 60 && r.bottom <= innerHeight && l.scrollHeight > l.clientHeight; }), "it scrolls, and leaves the menu alone"); await shot("i3-all.png");
  await B("Older ideas").click(); await B("Older ideas").click(); assert.equal(await page.locator("#recent .range").textContent(), "41–47 of 47"); assert.equal(await B("Older ideas").isDisabled(), true); assert.deepEqual((await names()).slice(-1), ["Idea 1"]);
  await page.getByLabel("Ideas on a page").selectOption("50"); assert.equal((await names()).length, 47); await page.getByLabel("Ideas on a page").selectOption("20"); await B("Show less").click(); assert.equal((await names()).length, 3); step("the last three, or all of them by pages");

  // Heard, by button, by its notes and by keys. Only what's sounding says so.
  await B("Play Idea 46").click(); assert.equal(await W(() => window.flowstation.ideas.playing?.idea.name), "Idea 46"); await shot("i4-heard.png"); await B("Pause Idea 46").click(); assert.equal(await W(() => window.flowstation.ideas.playing), null);
  await key("ArrowDown"); assert.equal(await W(() => window.flowstation.ideas.playing?.idea.name), "Idea 45"); await key("ArrowUp"); assert.equal(await W(() => window.flowstation.ideas.playing?.idea.name), "Idea 46"); await key("Space"); assert.equal(await W(() => window.flowstation.ideas.playing), null);
  // Renamed in place, undone; removed, and brought back. Typing is only typing.
  await page.getByLabel("Name of Idea 47").fill("Hook ari"); assert.equal(await W(() => window.flowstation.tracker.current), null); await key("Enter"); assert.deepEqual((await names())[0], "Hook ari"); await key("Control+z"); assert.equal((await names())[0], "Idea 47");
  await B("Remove Idea 46").click(); assert.deepEqual(await names(), ["Idea 47", "Idea 45", "Idea 44"]); await key("Control+z"); assert.deepEqual(await names(), ["Idea 47", "Idea 46", "Idea 45"]); step("heard, renamed and removed");

  // An idea on another instrument: heard as it's chosen, the one for playing left as it was.
  await page.getByRole("button", { name: "Instrument of Idea 47: Yamaha C5" }).click(); assert.equal(await page.locator("#chooser h2").textContent(), "Instrument for Idea 47"); await shot("i5-chooser.png"); assert.ok(await page.locator("#chooser").evaluate((e) => { const r = e.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - innerWidth / 2) < 2 && Math.abs(r.top + r.height / 2 - innerHeight / 2) < 2 && r.width > 900; }), "in the middle, and large");
  await preset("Felt Mute").click(); assert.equal(await W(() => window.flowstation.ideas.playing?.idea.name), "Idea 47"); assert.deepEqual(await sound(), ["Felt Mute", "Felt Mute"], "what's played meanwhile is heard on it too"); assert.equal(await preset("Felt Mute").getAttribute("aria-pressed"), "true");
  await page.getByLabel("Find a preset").fill("stein b"); assert.ok((await page.locator("#chooser .grid button").allTextContents()).every((t) => /steinway b/i.test(t))); await page.getByLabel("Find a preset").fill("zzz"); assert.match(await page.locator("#chooser .presets").textContent(), /No preset by that name/); await page.getByLabel("Find a preset").fill("");
  await key("Escape"); assert.equal(await page.locator("#chooser").isVisible(), false); await page.waitForFunction(() => window.flowstation.tracker.sound.name === "Yamaha C5"); assert.deepEqual(await sound(), ["Yamaha C5", "Init"]); assert.equal(await W(() => window.flowstation.ideas.playing), null); assert.equal(await W(() => window.flowstation.scratch.list[0].sound.name), "Felt Mute"); await key("Control+z"); assert.equal(await W(() => window.flowstation.scratch.list[0].sound.name), "Yamaha C5"); await key("Control+Shift+z");
  // What's next: it's what's played on from now on.
  await page.getByRole("button", { name: "Instrument of the next idea: Yamaha C5" }).click(); await preset("Kawai Grand").click(); await page.mouse.click(5, 5); assert.equal(await page.locator("#chooser").isVisible(), false); await page.waitForFunction(() => !window.flowstation.chooser.for); assert.deepEqual(await sound(), ["Kawai Grand", "Kawai Grand"]);
  await W(async () => { window.flowstation.tracker.pause = 0.6; sendMidi(0x90, 60, 90); await new Promise((r) => setTimeout(r, 200)); sendMidi(0x80, 60, 0); }); await page.waitForFunction(() => window.flowstation.scratch.list.length === 48, null, { timeout: 15000 }); assert.equal(await W(() => window.flowstation.scratch.list[0].sound.name), "Kawai Grand"); await W(() => document.body.classList.remove("playing")); step("instruments are chosen by ear, for an idea or for what's next");

  // The metronome and the volume are on the top row.
  await page.getByLabel("Overall volume").evaluate((e) => { e.value = 0.5; e.dispatchEvent(new Event("input", { bubbles: true })); }); assert.equal(await W(() => window.flowstation.engine.volume), 0.5);
  await page.getByLabel("Tempo in BPM").fill("120"); await key("Enter"); assert.equal(await W(() => window.flowstation.click.bpm), 120); await B("Metronome").click(); assert.ok(await page.locator("#recent .pop").evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight; })); await shot("i6-metronome.png"); await B("Follow me").click(); assert.equal(await page.getByLabel("Tempo in BPM").inputValue(), ""); assert.equal(await page.getByLabel("Tempo in BPM").evaluate((e) => e.readOnly), true); await B("Set the tempo").click(); assert.equal(await page.getByLabel("Tempo in BPM").inputValue(), "120"); await key("Escape"); assert.equal(await page.locator("#recent .pop").count(), 0); step("the metronome and the volume are on the top row");

  // Into a project, with its name and its instrument; the next one is called by its number.
  await B("Add Idea 47 to a new project").click(); await page.waitForFunction(() => window.flowstation.work.piece?.placed.length === 1); assert.equal(await page.locator("#work").getByLabel("Name of Idea 47").getAttribute("placeholder"), "Idea 47"); assert.equal(await page.locator("#work").getByRole("button", { name: "Instrument of Idea 47: Felt Mute" }).count(), 1); assert.equal(await page.getByRole("button", { name: "Instrument of Track 2: none yet" }).count(), 1); await shot("i7-project.png");
  await page.locator("#work .met .small").click(); assert.ok(await page.locator("#work .pop").evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })); await shot("i8-project-metronome.png"); await key("Escape");
  await W(() => { const w = window.flowstation.work; w.chords.place({ root: 0, notes: [0, 4, 7] }); });
  await page.getByRole("button", { name: /^Instrument of the chords: / }).click(); assert.equal(await preset("Arp Cascade").count(), 0, "one that's an arpeggio is no use for chords"); await preset("Mellow").click(); await key("Escape"); assert.equal(await W(() => window.flowstation.work.piece.chordTrack.sound.name), "Mellow"); step("an idea starts a project with its name and its instrument");

  // Opened again: only what's next, and what was played before is a press away. The button says more once there are three.
  await W(() => window.flowstation.setLive(window.flowstation.work.plain())); waiting = faint("Show previous ideas"); await enter(); await page.waitForFunction(() => getComputedStyle(document.getElementById("recent")).opacity === "1"); await shot("i13-opened-again.png"); await key("Space"); assert.match(await page.locator("#toast").textContent(), /Play something first/); await key("Enter"); assert.equal(await W(() => window.flowstation.work.piece), null);
  await B("Show previous ideas").click(); assert.equal((await names()).length, 20); await B("Show less").click(); assert.equal((await names()).length, 0);
  for (const [k, says] of [[1, "Show previous ideas"], [2, "Show previous ideas"], [3, "Show more"]]) { await W((k) => { shelve(`New ${k}`, 100, [0, 1, 2], 60); window.flowstation.recent.update(); }, k); assert.equal((await names()).length, k); assert.equal(await page.locator("#recent .foot .small").first().textContent(), says); }
  await key("Enter"); await page.waitForFunction(() => window.flowstation.work.piece?.placed[0]?.versions[0].name === "New 3"); step("opened again, it begins with what's next; Enter starts a project with the latest");

  await W(() => window.flowstation.menu.play()); await page.setViewportSize({ width: 390, height: 780 }); await shot("i9-phone.png"); await B("Show more").click(); await shot("i10-phone-all.png"); assert.ok(await W(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#recent .line > *")].every((e) => e.getBoundingClientRect().right <= innerWidth))); await page.getByRole("button", { name: "Instrument of the next idea: Yamaha C5" }).click(); await shot("i11-phone-chooser.png"); await key("Escape"); await W(() => window.flowstation.blank()); await shot("i12-phone-project.png"); step("and it fits a phone");
  assert.deepEqual(errors, []); step("no errors on the page"); await browser.close(); server.close();
})().catch((e) => { console.error(e); browser?.close(); server.close(); process.exitCode = 1; });
