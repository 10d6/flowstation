// A piece on its four tracks, in headless Chromium: ideas are placed, moved and
// heard where they should be, one conducts, and it's saved and opened again.
//   node tests/timeline.cjs [dist] [test-out]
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
    for (const [k, v] of [["detail", '"light"'], ["look", '"painted"'], ["windowOpen", "true"]]) if (!localStorage.getItem(`flowstation:${k}`)) localStorage.setItem(`flowstation:${k}`, v);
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
        const i = f.scratch.take({ start: events[0][0], end: events.at(-1)[0], before: [], events, sound, beats: { beats: T, meter: 4 } }); if (name) i.name = name; f.work.panel.update(); return i.id; }; });
  };
  await enter();
  const W = (fn, a) => page.evaluate(fn, a), settled = () => page.waitForFunction(() => { const p = window.flowstation.pieces; return p.plan && p.plan.clips.every((c) => p.clips.has(c.key)); }, null, { timeout: 90000 });

  await W(() => { shelve("Theme", 92, [0, 1, 2, 3, 4, 5, 6, 7], 67, 0.06); shelve("Low line", 46, [0, 1, 2, 3], 38); shelve("Answer", 100, [0, 1, 2, 3, 4, 5, 6], 69); });
  const row = (name) => page.locator(".clip", { hasText: name }).first(), pick = (name) => row(name).locator(".take").click(), add = async (name) => { await pick(name); await page.locator(".does .main").click(); }, placed = (n) => page.waitForFunction((k) => window.flowstation.work.piece.placed.length === k, n, { timeout: 15000 });
  // A blank piece is there from the start, its tracks closed up; Space hears what was just played.
  assert.deepEqual(await W(() => [window.flowstation.work.piece.name, document.getElementById("keep").hidden, window.flowstation.work.roll.talls.join(), localStorage.getItem("flowstation:pieceCount")]), ["Piece 1", true, "26,26,26,26", null]); await page.waitForTimeout(400); await page.screenshot({ path: path.join(out, "t2-empty.png") });
  // All in one go: the idea's only four seconds long.
  assert.ok(await W(() => { const f = window.flowstation; document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " ", bubbles: true })); const b = document.querySelector(".stop"), name = f.ideas.playing?.idea.name, r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("button"); top.click(); return name === "Answer" && top === b && b.getAttribute("aria-label") === "Pause Answer" && !f.ideas.playing && !document.querySelector(".stop"); }), "what's heard says so, and stops there"); await page.keyboard.press("Escape");
  { const n = await W(() => window.flowstation.tracker.phrases.length + (window.flowstation.tracker.current ? 1 : 0)); await page.mouse.click(600, 420); assert.equal(await W(() => window.flowstation.tracker.phrases.length + (window.flowstation.tracker.current ? 1 : 0)), n, "clicking the picture plays nothing"); }
  assert.equal(await W(() => window.flowstation.pieces.list.length), 0, "an empty piece isn't kept");
  // Going through by ear, with the arrows.
  await pick("Answer"); await page.waitForFunction(() => window.flowstation.ideas.playing?.idea.name === "Answer"); await page.keyboard.press("ArrowDown"); await page.waitForFunction(() => window.flowstation.ideas.playing?.idea.name === "Low line"); let level = 0; for (let k = 0; k < 20 && level < 0.01; k++) { await page.waitForTimeout(80); level = await W(() => window.peak()); } assert.ok(level > 0.01, `it's heard (${level})`); await page.screenshot({ path: path.join(out, "t1-scratch.png") });
  await page.getByRole("button", { name: "Save as piece" }).click(); await page.waitForFunction(() => window.flowstation.pieces.list.length === 1); assert.equal(await W(() => window.flowstation.work.piece.placed.length), 0); await page.keyboard.press("Escape"); assert.equal(await W(() => window.flowstation.ideas.playing), null);
  step("scratch is gone through by ear, and an idea can be saved as a piece for later");

  // Removing: one, several, and back.
  await W(() => { for (const n of ["One", "Two", "Three"]) shelve(n, 100, [0, 1], 60); }); const count = () => W(() => window.flowstation.scratch.list.length); assert.equal(await count(), 6);
  await row("Two").hover(); await page.getByRole("button", { name: "Remove Two" }).click(); assert.equal(await count(), 5); await page.keyboard.press("Control+z"); assert.equal(await count(), 6);
  await pick("Three"); await row("One").locator(".take").click({ modifiers: ["Shift"] }); await page.screenshot({ path: path.join(out, "t12-several.png") }); await page.keyboard.press("Delete"); assert.equal(await count(), 3); await page.keyboard.press("Escape");
  step("one or several are removed at once, and undone");

  await add("Theme"); await placed(1); assert.equal(await W(() => window.flowstation.pieces.list.length), 2, "the first idea on a track starts the piece");
  await add("Low line"); await placed(2);
  const names = () => W(async () => { const T = await import(new URL(document.querySelector("script[type=module]").src.replace("main.js", "timeline.js"))), p = window.flowstation.work.piece; return p.parts.map((x) => T.nameOf(p, x)); }), P = () => W(() => { const p = window.flowstation.work.piece, on = (id) => p.parts.findIndex((x) => x.id === id) + 1; return { tempo: p.tempo, steady: p.steady, aside: p.aside.map((i) => i.versions[0].name), placed: p.placed.map((i) => [i.versions[0].name, on(i.part), i.at, i.versions.length]) }; });
  const C5 = await W(() => window.flowstation.tracker.sound.name); assert.deepEqual(await names(), [C5, `${C5} 2`, "Track 3", "Track 4"]);
  let got = await P(); assert.deepEqual(got.placed, [["Theme", 1, 0, 1], ["Low line", 2, 0, 1]]); assert.equal(got.steady, true); assert.equal(await W(() => window.flowstation.work.piece.placed[1].versions[0].times), 2);
  step(`Add fills the first empty track; the first idea sets the tempo (${got.tempo} BPM), and one read at half speed is counted again`);

  // Dragged across from the list, to a track, before bar 1.
  for (let k = 0; k < 3; k++) await page.getByRole("button", { name: "Zoom out" }).click();
  // The view eases to where it's going, and takes longer on a slow machine. Nothing's measured until it's there.
  const still = () => page.waitForFunction(() => { const r = window.flowstation.work.roll; return Object.keys(r.to).every((k) => r.view[k] === r.to[k]) && [...r.shown.values()].every((s) => s.at === s.to && s.y === s.lane); }, null, { timeout: 30000 }); await still();
  const drag = async (name, beat, lane, pic) => { const a = await row(name).locator(".take").boundingBox(), roll = await page.locator(".roll").boundingBox(), o = await W(([q, l]) => { const r = window.flowstation.work.roll; return [r.x(q), r.top(l) + r.talls[l] / 2]; }, [beat, lane]); await page.mouse.move(a.x + 20, a.y + 10); await page.mouse.down(); await page.mouse.move(a.x - 40, a.y + 20, { steps: 4 }); await page.mouse.move(roll.x + o[0], roll.y + o[1], { steps: 5 }); if (pic) await page.screenshot({ path: path.join(out, pic) }); await page.mouse.up(); await page.waitForTimeout(100); };
  await drag("Answer", -8, 2, "t3-dragging.png");
  await page.waitForFunction(() => window.flowstation.work.piece.placed.length === 3); assert.deepEqual((await P()).placed, [["Theme", 1, 8, 1], ["Low line", 2, 8, 1], ["Answer", 3, 0, 1]], "what was put before bar 1 is bar 1 now");
  await page.keyboard.press("Control+z"); assert.deepEqual((await P()).placed.map((x) => x[2]), [0, 0], "and that's undone in one go"); await page.keyboard.press("Control+Shift+z"); assert.equal((await P()).placed.length, 3);
  await settled(); await page.getByRole("button", { name: "Fit" }).click(); await still(); await page.screenshot({ path: path.join(out, "t4-placed.png") });
  await page.waitForFunction(() => !window.flowstation.pieces.rendering); assert.equal(await W(() => window.flowstation.engine.worker), null, "the renderer goes away once everything's ready");
  step("dragged onto a track before bar 1, everything else moves along");

  await page.keyboard.press("Escape"); await page.keyboard.press("Shift+Space"); await page.waitForFunction(() => window.flowstation.pieces.playing); assert.ok(Math.abs(await W(() => window.flowstation.pieces.playing.started)) < 0.1);
  let loud = 0; for (let k = 0; k < 20 && loud < 0.01; k++) { await page.waitForTimeout(100); loud = await W(() => window.peak()); } assert.ok(loud > 0.01, `it's heard (${loud})`);
  got = await W(async (name) => { const w = window.flowstation, wait = (ms) => new Promise((r) => setTimeout(r, ms)), mute = () => document.querySelector(`[aria-label="Mute ${name}"]`).click(); w.work.go(0); while (!(w.pieces.playing && w.pieces.beat > 0.4)) await wait(10); const on = window.peak(); mute(); await wait(500); const off = window.peak(), at = w.pieces.beat; mute(); await wait(400); return { on, off, at, back: window.peak() }; }, `${C5} 3`);
  assert.ok(got.at < 7.5 && got.on > 0.01 && got.off < got.on * 0.1 && got.back > 0.01, JSON.stringify(got));
  step(`it plays from bar 1 (peak ${loud.toFixed(2)}); a track is muted at once`);

  // What's played over it lands where it was heard.
  await W(() => { const w = window.flowstation; w.work.go(8); }); await page.waitForFunction(() => window.flowstation.pieces.playing && window.flowstation.pieces.beat > 8.5);
  // What puts the page back while it's played over, if anything does.
  await W(() => { const l = document.body.classList, was = l.remove.bind(l); window.put = []; l.remove = (...c) => { if (c.includes("playing") && l.contains("playing")) window.put.push(`${new Error().stack.split("\n").slice(2, 5).map((x) => x.trim()).join(" < ")} ${window.event ? `${window.event.type} ${window.event.movementX},${window.event.movementY} trusted ${window.event.isTrusted}` : ""} at beat ${window.flowstation.pieces.beat}`); was(...c); }; });
  const struck = await W(async () => { const f = window.flowstation, P = f.pieces, heard = []; for (const q of [10, 11, 12, 13]) { while (P.beat < q) await new Promise((r) => setTimeout(r, 2)); heard.push(P.plan.clock.beat(f.engine.ctx.currentTime - P.late - P.playing.base)); sendMidi(0x90, 76 + q, 90); await new Promise((r) => setTimeout(r, 150)); sendMidi(0x80, 76 + q, 60); } return heard; });
  // Looked at before the picture is taken: that can take longer than the six seconds until the page comes back by itself.
  got = await W(() => [document.body.classList.contains("playing"), window.put]); assert.ok(got[0], `the page stays away: ${got[1].join("; ")}`);
  await page.waitForTimeout(700); await page.screenshot({ path: path.join(out, "t5-played-over.png") });
  await page.keyboard.press("Enter"); await page.waitForFunction(() => window.flowstation.work.piece.placed.length === 4, null, { timeout: 15000 });
  got = await W(() => { const w = window.flowstation.work, s = [...w.roll.shown.values()].find((x) => x.notes.some((n) => n.n === 86)); return s.notes.map((n) => s.item.at + n.q); }); got.forEach((q, k) => near(q, struck[k], 0.08, "it lands where it was heard")); assert.equal((await P()).placed[3][1], 4);
  step(`played over it, it lands where it was heard (${got.map((q) => q.toFixed(2)).join(", ")})`);

  // Moving, undoing, setting aside.
  await W(() => window.flowstation.pieces.stop()); await page.waitForTimeout(100);
  await page.locator(".idea", { hasText: "Low line" }).click(); const at = await W(() => window.flowstation.work.chosen.at); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Shift+ArrowRight"); assert.equal(await W(() => window.flowstation.work.chosen.at), at + 5);
  const low = () => W(() => window.flowstation.work.piece.placed.find((i) => i.versions[0].name === "Low line").at);
  await page.keyboard.press("Control+z"); if ((await low()) !== at) await page.keyboard.press("Control+z");   // one step if they were pressed close together, or else two
  assert.equal(await low(), at);
  await page.locator(".idea", { hasText: "Low line" }).click(); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, "t6-chosen.png") });
  await page.keyboard.press("Delete"); got = await P(); assert.deepEqual(got.aside, ["Low line"]); assert.equal((await names())[1], "Track 2"); await page.screenshot({ path: path.join(out, "t7-aside.png") });
  await add("Low line"); await page.waitForFunction(() => window.flowstation.work.piece.aside.length === 0); assert.equal((await P()).placed.at(-1)[1], 2);
  step("moved by keys, undone, taken off and put back");

  // A chosen track; one with something there; and on top of another.
  await W(() => window.flowstation.work.go(24)); await page.getByRole("button", { name: `Choose ${C5} 3` }).click(); await pick("Theme"); assert.equal(await page.locator(".does .main").textContent(), `Add to ${C5} 3 at bar 7`); await page.locator(".does .main").click(); await placed(5); assert.deepEqual((await P()).placed.at(-1), ["Theme", 3, 24, 1], "Add uses the chosen track");
  await add("Answer"); await page.waitForTimeout(300); assert.equal((await P()).placed.length, 5, "there's something there and no empty track, so it asks"); assert.match(await page.locator("#toast").textContent(), /something there already/);
  await page.keyboard.press("Escape"); await page.getByRole("button", { name: "Fit" }).click(); await still(); const before = await W(() => window.flowstation.work.roll.shown.get(window.flowstation.work.piece.placed.at(-1).id).notes.length); await drag("Answer", 24, 2); await page.waitForFunction(() => window.flowstation.work.piece.placed.some((i) => i.versions[0].merged)); assert.equal((await P()).placed.length, 5); assert.equal(await W(() => window.flowstation.work.roll.shown.get(window.flowstation.work.piece.placed.at(-1).id).notes.length), before + 7, "every note of both"); await page.waitForTimeout(300); await page.screenshot({ path: path.join(out, "t11-merged.png") });
  // Along to another track with the mouse, back by key, and an end drawn in.
  const from = await page.locator(".idea", { hasText: "+ 1 more" }).boundingBox(); await page.mouse.move(from.x + 40, from.y + 40); await page.mouse.down(); await page.mouse.move(from.x + 42, from.y + 60, { steps: 4 }); await page.mouse.move(from.x + 40, from.y + 40 + await W(() => window.flowstation.work.roll.top(3) - window.flowstation.work.roll.top(2)), { steps: 4 }); await page.mouse.up(); assert.deepEqual((await P()).placed.at(-1).slice(1, 3), [4, 24]); await page.keyboard.press("ArrowUp"); assert.equal((await P()).placed.at(-1)[1], 3); await still();
  const edge = await page.locator(".idea", { hasText: "+ 1 more" }).boundingBox(); await page.mouse.move(edge.x + edge.width - 3, edge.y + 40); await page.mouse.down(); await page.mouse.move(edge.x + edge.width * 0.6, edge.y + 40, { steps: 5 }); await page.screenshot({ path: path.join(out, "t13-trimming.png") }); await page.mouse.up(); const cut = await W(() => window.flowstation.work.roll.shown.get(window.flowstation.work.piece.placed.at(-1).id).notes.length); assert.ok(cut < before + 7 && cut > 3, `trimmed to ${cut}`); await page.keyboard.press("Control+z"); assert.equal(await W(() => window.flowstation.work.roll.shown.get(window.flowstation.work.piece.placed.at(-1).id).notes.length), before + 7);
  await page.locator(".idea", { hasText: "+ 1 more" }).click(); await page.keyboard.press("Delete"); await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
  step("a chosen track, no room, merged when dropped on top, and trimmed by an edge");

  // One instrument for a track, and a typed tempo.
  const sel = page.getByLabel(`Instrument of ${C5}`, { exact: true }); await sel.focus(); const other = await sel.locator("option").nth(3).textContent(); await sel.selectOption({ label: other }); assert.equal((await names())[0], other); await settled(); assert.ok(await W((n) => window.flowstation.pieces.plan.clips.some((c) => c.sound.name === n), other));
  await page.getByLabel("Tempo in BPM").fill("120"); await page.keyboard.press("Enter"); assert.equal((await P()).tempo, 120); near(await W(() => window.flowstation.pieces.plan.clock.at(4)), 2, 1e-6, "four beats at 120"); await page.keyboard.press("Control+z"); assert.notEqual((await P()).tempo, 120); await settled();
  // An idea from another instrument goes by the track's, and says so.
  await W(() => shelve("Bells", 90, [0, 1, 2], 72, 0, { ...window.flowstation.tracker.sound, name: "Bells", patch: { ...window.flowstation.tracker.sound.patch, name: "Bells" } })); await drag("Bells", 32, 1); await placed(5); assert.equal(await page.locator(".told").textContent(), `Switching to this track's instrument: ${C5}`); await page.waitForTimeout(500); assert.ok(await W(() => { const a = document.querySelector(".told").getBoundingClientRect(), b = document.querySelector(".roll").getBoundingClientRect(); return a.right <= b.right && a.left >= b.left; }), "all of it can be read"); await page.screenshot({ path: path.join(out, "t14-switching.png") }); await page.keyboard.press("Delete");
  step(`a whole track changes instrument (${other}), and the tempo can be typed`);

  // Played while it's stopped, it's in scratch under its own name; Enter puts it on a track, once.
  await W(() => window.flowstation.work.go(40)); const had = await count(), on = (await P()).placed.length; await W(async () => { for (const n of [60, 64, 67]) { sendMidi(0x90, n, 80); await new Promise((r) => setTimeout(r, 150)); sendMidi(0x80, n, 60); } }); await page.waitForFunction((n) => window.flowstation.scratch.list.length === n + 1, had, { timeout: 15000 });
  assert.match(await W(() => window.flowstation.scratch.list[0].name), new RegExp(`^${C5} \\d+/\\d+ \\d+:\\d\\d[ap]m( \\d+)?$`)); await page.getByRole("button", { name: `Choose ${C5}`, exact: true }).click(); await page.keyboard.press("Enter"); await placed(on + 1); await page.keyboard.press("Enter"); await page.waitForTimeout(200); assert.equal((await P()).placed.length, on + 1, "only once");
  assert.deepEqual(await W(() => window.flowstation.scratch.sessions.map((s) => [!!s.piece, s.ideas.length > 0])), [[true, true], [false, true]], "the piece has a session of its own");
  step("what's played is in scratch, in the piece's own session, and Enter adds it");

  // The metronome with nothing playing: silent until the first note, which is beat one, and quiet again after the last.
  got = await W(async () => {
    const f = window.flowstation, C = f.click, wait = (ms) => new Promise((r) => setTimeout(r, ms)), hits = [], o = {}, paint = f.world.draw; f.world.draw = () => {};   /* with no graphics card a frame takes half a second, and no beat can be on time */ C.hit = (w, first) => hits.push([performance.now() / 1000 + w + C.late, first]);
    document.querySelector("#work .switch").click(); o.said = document.getElementById("toast").textContent; await wait(700); o.early = hits.length; const t = performance.now() / 1000, p = 60 / f.work.piece.tempo;
    for (let k = 0; k < 5; k++) { while (performance.now() / 1000 < t + k * p) await wait(3); f.input.message([0x90, 60 + k, 80], (t + k * p) * 1000); await wait(80); f.input.message([0x80, 60 + k, 0], (t + k * p) * 1000 + 80); }
    while (f.tracker.current) await wait(20); const i = f.scratch.list[0], z = i.events.find(([, b]) => b[0] === 0x90)[0], tempo = await f.ideas.tempo(i); o.off = hits.map(([at, first], k) => [Math.abs((at - t) / p - k - 1), first]); o.bpm = tempo.bpm; o.first = tempo.beats[0] - z; const n = hits.length; await wait(900); o.after = hits.length - n; o.on = f.ideas.clicking;
    // Right away, if that's what's chosen; and not on top of what's playing.
    C.starts = "now"; f.work.keepTime(); await wait(500); o.now = hits.length - n; f.work.toggle(0); while (!f.pieces.playing) await wait(5); o.over = !!C.free; f.pieces.stop(); o.again = !!C.free; C.starts = "play"; f.work.keepTime(); document.querySelector("#work .switch").click(); o.quiet = !C.free && !C.armed; delete C.hit; f.world.draw = paint; f.scratch.remove([i]); return o;
  });
  assert.ok(/starts when you play/.test(got.said) && got.early === 0 && got.off.length >= 5 && got.off.every(([d, first], k) => d < 0.03 && first === (k % 4 === 3)) && Math.abs(got.first) < 0.03 && got.after === 0 && got.on && got.now > 0 && !got.over && got.again && got.quiet, JSON.stringify(got)); near(got.bpm, (await P()).tempo, 0.01, "what's played to it is at its tempo");
  step("the metronome begins with the playing, and rests with it");

  // Going round, over the seam.
  await W(() => { const w = window.flowstation.work; w.piece.region = { from: 8, to: 12, on: true }; w.did("the loop"); w.toggle(11); }); await page.waitForFunction(() => window.flowstation.pieces.playing && window.flowstation.pieces.beat < 10, null, { timeout: 15000 });
  await page.waitForTimeout(300); assert.ok(await W(() => window.peak()) > 0.01); await W(() => window.flowstation.work.steady(false)); await page.waitForTimeout(150); assert.ok(await W(() => !!window.flowstation.pieces.playing), "followed or steady, without stopping"); await W(() => window.flowstation.work.steady(true));
  await page.keyboard.press("Space"); assert.equal(await W(() => window.flowstation.pieces.playing), null); await page.waitForTimeout(400); assert.ok(await W(() => window.peak()) < 0.01, "stopped, it's quiet");
  // Each time round is an idea of its own.
  const rounds = await count(); await W(async () => { const f = window.flowstation, P = f.pieces, wait = (ms) => new Promise((r) => setTimeout(r, ms)); f.work.toggle(8); for (let k = 0; k < 2; k++) { while (!(P.playing && P.beat > 8.3 && P.beat < 9.5)) await wait(5); for (const n of [70, 72, 74]) { sendMidi(0x90, n + k, 80); await wait(120); sendMidi(0x80, n + k, 60); } while (P.beat < 10.5) await wait(5); while (P.beat > 10.4) await wait(5); } await wait(100); P.stop(); }); await page.waitForFunction((n) => window.flowstation.scratch.list.length === n + 2, rounds, { timeout: 15000 }); assert.deepEqual(await W(() => window.flowstation.scratch.list.slice(0, 2).map((i) => i.spot.at)), [8, 8]);
  step("a stretch goes round, and each time round is an idea of its own");

  // Files, and coming back.
  // Done puts it away and there's a blank one, with a number of its own once it's used.
  await page.getByRole("button", { name: "Done", exact: true }).click(); await page.waitForFunction(() => window.flowstation.work.piece?.name === "Piece 2"); assert.deepEqual(await W(() => [window.flowstation.work.piece.placed.length, window.flowstation.pieces.list.length]), [0, 2]); assert.equal(await page.getByRole("button", { name: "Done", exact: true }).count(), 0, "a blank one has nothing to be done with"); await W(() => { const f = window.flowstation; f.work.hide(); f.work.show(f.pieces.list.find((p) => p.name === "Piece 1")); });
  step("Done closes a piece and starts a blank one");
  let wait = page.waitForEvent("download", { timeout: 120000 }); await W(() => window.flowstation.pieces.export(window.flowstation.work.piece, { mix: true, tracks: true, midi: true })); const zip = fs.readFileSync(await (await wait).path()); fs.writeFileSync(path.join(out, "piece.zip"), zip);
  const { readZip, readMidi } = await import(require("url").pathToFileURL(path.resolve(__dirname, "../web/js/files.js")).href), l = await readZip(zip), files2 = l.map(([n]) => n.split("/").pop()); assert.equal(files2.filter((n) => /\.mid$/.test(n)).length, 4); assert.ok(files2.includes("piece.json"));
  const wavs = l.filter(([n]) => /\.wav$/.test(n)); assert.equal(wavs.length, 5); for (const [n, b] of wavs) { const v = new DataView(b.buffer, b.byteOffset); let top = 0; for (let k = 44; k + 3 <= b.length; k += 303) top = Math.max(top, Math.abs(v.getInt8(k + 2))); assert.ok(top > 1, `${n} has sound in it`); }
  const m = readMidi(l.filter(([n]) => /\.mid$/.test(n))[2][1]); near(m.events.find(([, b]) => (b[0] & 0xf0) === 0x90)[0], 0, 0.02, "the files begin at bar 1");
  const was = await W(() => { const p = window.flowstation.work.piece; return JSON.stringify([p.name, p.placed.map((i) => [i.at, i.versions.length, i.versions[0].events.length]), p.conductor]); });
  const scratched = await count(); await enter(); await page.waitForFunction((n) => window.flowstation.scratch.list.length === n, scratched); await page.waitForFunction(() => window.flowstation.pieces.list.length === 2); assert.equal(await count(), scratched, "scratch is all there too"); await page.getByRole("button", { name: "Pieces", exact: true }).click(); await page.screenshot({ path: path.join(out, "t8-list.png") }); await page.locator(".shelf .open", { hasText: "Piece 1" }).click();
  const is = () => W(() => { const p = window.flowstation.work.piece; return JSON.stringify([p.name, p.placed.map((i) => [i.at, i.versions.length, i.versions[0].events.length]), p.conductor]); }); assert.equal(await is(), was);
  await W((b) => window.flowstation.openAll([["a.zip", Uint8Array.from(atob(b), (c) => c.charCodeAt(0))]]), zip.toString("base64")); await page.waitForFunction(() => window.flowstation.pieces.list.length === 3); assert.equal(JSON.parse(await is())[1].length, JSON.parse(was)[1].length);
  step("it's there after a reload, and opens from its file");
  // The live page's own database is as it was: same version, same stores.
  assert.deepEqual(await W(() => new Promise((y) => { const r = indexedDB.open("flowstation"); r.onsuccess = () => y([r.result.version, [...r.result.objectStoreNames]]); })), [1, ["ideas", "kv"]]); step("the live page's storage is untouched");

  // A looped piece, onto a timeline.
  await W(() => { const f = window.flowstation; f.work.hide(); shelve("Riff", 120, [0, 1, 2, 3], 64); const { id, session, name, ...i } = f.scratch.list[0]; f.ideas.add(i, { name }); f.bar.show(i, { work: true }); }); await page.waitForFunction(() => window.flowstation.bar.loop); await page.getByRole("button", { name: "Tracks", exact: true }).click();
  await page.waitForFunction(() => window.flowstation.work.piece?.name === "Riff"); assert.deepEqual(await W(() => window.flowstation.work.piece.region), { from: 0, to: 4, on: true }); await settled(); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, "t9-looped.png") });
  step("a looped piece opens on the tracks");
  await page.setViewportSize({ width: 960, height: 320 }); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, "t10-small.png") });
  got = await W(() => { const w = document.getElementById("work").getBoundingClientRect(), d = document.querySelector("#work .desk"), f = document.querySelector("#work .foot").getBoundingClientRect(); return [w.bottom <= innerHeight, f.bottom <= w.bottom + 1, d.scrollHeight > d.clientHeight]; }); assert.deepEqual(got, [true, true, true], "in a short window, the tracks scroll");
  assert.deepEqual(errors, []); step("no errors on the page");
  await browser.close(); server.close();
})().catch(async (e) => { console.error(e); await browser?.close().catch(() => {}); process.exit(1); });
