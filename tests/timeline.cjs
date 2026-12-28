// A piece on a timeline, in headless Chromium: ideas are placed, moved and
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
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const exe = "/opt/pw-browsers/chromium", browser = await pw.chromium.launch({ ...(fs.existsSync(exe) ? { executablePath: exe } : { channel: "chromium" }), args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=user-gesture-required"] });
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
      // An idea on the shelf: a note on each of these beats, at a tempo.
      window.shelve = (name, bpm, beats, base, bend = 0) => { const sound = f.tracker.sound, T = [0]; for (let k = 1; k < 40; k++) T.push(T[k - 1] + (60 / bpm) * (1 + bend * Math.sin(k))); const at = (q) => T[Math.floor(q)] + (q % 1) * (T[Math.floor(q) + 1] - T[Math.floor(q)]), events = beats.flatMap((q, i) => [[at(q), [0x90, base + [0, 4, 7, 5, 2, 9, 7, 4][i % 8], 84]], [at(q + 0.8), [0x80, base + [0, 4, 7, 5, 2, 9, 7, 4][i % 8], 60]]]).sort((a, b) => a[0] - b[0]);
        const i = { events, before: [], starts: [0], from: 0, to: events.at(-1)[0], length: events.at(-1)[0], sound, given: T, onBar: true, meter: 4 }; f.ideas.add(i, { name }); return i.id; }; });
  };
  await enter();
  const W = (fn, a) => page.evaluate(fn, a), settled = () => page.waitForFunction(() => { const p = window.flowstation.pieces; return p.plan && p.plan.clips.every((c) => p.clips.has(c.key)); }, null, { timeout: 90000 });

  await W(() => { shelve("Theme", 92, [0, 1, 2, 3, 4, 5, 6, 7], 67, 0.06); shelve("Low line", 46, [0, 1, 2, 3], 38); shelve("Answer", 100, [0, 1, 2, 3, 4, 5, 6], 69); });
  await page.keyboard.press("Space"); await page.waitForFunction(() => window.flowstation.ideas.playing); await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Piece…" }).click(); await page.screenshot({ path: path.join(out, "t1-from-an-idea.png") });
  await page.getByRole("button", { name: /Save as a piece/ }).click();
  await page.waitForFunction(() => window.flowstation.pieces.list.length === 1); assert.ok(await page.locator("#bar").isVisible()); assert.equal(await page.locator("#work").isVisible(), false);
  step("an idea can be saved as a piece for later, without opening it");

  await page.getByRole("button", { name: "Ideas", exact: true }).click(); await page.getByRole("button", { name: "New piece" }).click();
  assert.equal(await page.locator("#bar").isVisible(), false); await page.screenshot({ path: path.join(out, "t2-empty.png") }); assert.equal(await W(() => window.flowstation.pieces.list.length), 1, "an empty one isn't kept");
  await page.getByRole("button", { name: "Add Theme at bar 1" }).click(); await page.waitForFunction(() => window.flowstation.work.piece.placed.length === 1);
  await page.getByRole("button", { name: "Add Low line at bar 1" }).click(); await page.waitForFunction(() => window.flowstation.work.piece.placed.length === 2);
  let got = await W(() => { const p = window.flowstation.work.piece; return { parts: p.parts.map((x) => x.name), leads: p.conductor.id === p.placed[0].id, times: p.placed[1].versions[0].times, bpm: p.conductor.bpm }; });
  assert.deepEqual([got.parts, got.leads, got.times], [["Melody", "Bass"], true, 2]);
  step(`the first conducts (${Math.round(got.bpm)} BPM), and one read at half speed is counted again`);

  // Dragged up from the tray, to before bar 1.
  for (let k = 0; k < 3; k++) await page.getByRole("button", { name: "Zoom out" }).click();
  const still = () => page.waitForFunction(() => { const r = window.flowstation.work.roll; return ["left", "ppb", "row", "up"].every((k) => r.view[k] === r.to[k]); }, null, { timeout: 30000 }); await still();
  const zoomed = await W(() => window.flowstation.work.roll.to.ppb); await page.setViewportSize({ width: 1290, height: 770 }); await page.waitForTimeout(400); assert.equal(await W(() => window.flowstation.work.roll.to.ppb), zoomed, "a window that changes size keeps the zoom"); await page.setViewportSize({ width: 1280, height: 760 }); await page.waitForTimeout(400); await still();
  const chip = page.locator(".chip", { hasText: "Answer" }).locator(".lift"), a = await chip.boundingBox(), roll = await page.locator(".roll").boundingBox(), spot = await W(() => window.flowstation.work.roll.x(-8));
  await page.mouse.move(a.x + 20, a.y + 10); await page.mouse.down(); await page.mouse.move(a.x + 40, a.y - 60, { steps: 4 }); await page.mouse.move(roll.x + spot, roll.y + 80, { steps: 5 }); await page.screenshot({ path: path.join(out, "t3-dragging.png") }); await page.mouse.up();
  await page.waitForFunction(() => window.flowstation.work.piece.placed.length === 3); assert.equal(await W(() => window.flowstation.work.piece.placed[2].at), -8);
  // Held at the edge, it scrolls, but not at once.
  got = await W(async () => { const r = window.flowstation.work.roll, b = r.el.getBoundingClientRect(), wait = (ms) => new Promise((y) => setTimeout(y, ms)), was = r.to.left; r.hold = { e: { clientX: b.left + 5 }, fn() {} }; r.frame(0.05); r.frame(0.05); const soon = r.to.left; for (let k = 0; k < 20; k++) r.frame(0.05); const then = r.to.left; r.hold = null; return [soon === was, then < was - 2]; }); assert.deepEqual(got, [true, true]);
  await settled(); await page.getByRole("button", { name: "Fit" }).click(); await page.waitForTimeout(900); await page.screenshot({ path: path.join(out, "t4-placed.png") });
  await page.waitForFunction(() => !window.flowstation.pieces.rendering); assert.equal(await W(() => window.flowstation.engine.worker), null, "the renderer goes away once everything's ready");
  step("dragged in, before bar 1");

  await page.keyboard.press("Escape"); await page.keyboard.press("Shift+Space"); await page.waitForFunction(() => window.flowstation.pieces.playing); assert.equal(await W(() => window.flowstation.pieces.playing.started), -8);
  let loud = 0; for (let k = 0; k < 20 && loud < 0.01; k++) { await page.waitForTimeout(100); loud = await W(() => window.peak()); } assert.ok(loud > 0.01, `it's heard (${loud})`);
  got = await W(async () => { const w = window.flowstation, wait = (ms) => new Promise((r) => setTimeout(r, ms)), mute = () => document.querySelector('[aria-label="Mute Melody"]').click(); w.work.go(-8); while (!(w.pieces.playing && w.pieces.beat > -7.6)) await wait(10); const on = window.peak(); mute(); await wait(500); const off = window.peak(), at = w.pieces.beat; mute(); await wait(400); return { on, off, at, back: window.peak() }; });
  assert.ok(got.at < -0.5 && got.on > 0.01 && got.off < got.on * 0.1 && got.back > 0.01, JSON.stringify(got));
  step(`it plays from the first thing there (peak ${loud.toFixed(2)}); a part is muted at once`);

  // What's played over it lands where it was heard.
  await W(() => { const w = window.flowstation; w.work.go(0); }); await page.waitForFunction(() => window.flowstation.pieces.playing && window.flowstation.pieces.beat > 0.5);
  // What puts the page back while it's played over, if anything does.
  await W(() => { const l = document.body.classList, was = l.remove.bind(l); window.put = []; l.remove = (...c) => { if (c.includes("playing") && l.contains("playing")) window.put.push(`${new Error().stack.split("\n").slice(2, 5).map((x) => x.trim()).join(" < ")} ${window.event ? `${window.event.type} ${window.event.movementX},${window.event.movementY} trusted ${window.event.isTrusted}` : ""} at beat ${window.flowstation.pieces.beat}`); was(...c); }; });
  const struck = await W(async () => { const f = window.flowstation, P = f.pieces, heard = []; for (const q of [2, 3, 4, 5]) { while (P.beat < q) await new Promise((r) => setTimeout(r, 2)); heard.push(P.plan.clock.beat(f.engine.ctx.currentTime - P.late - P.playing.base)); sendMidi(0x90, 84 + q, 90); await new Promise((r) => setTimeout(r, 150)); sendMidi(0x80, 84 + q, 60); } return heard; });
  await page.waitForTimeout(700); await page.screenshot({ path: path.join(out, "t5-played-over.png") });
  got = await W(() => [document.body.classList.contains("playing"), window.put]); assert.ok(got[0], `the page stays away: ${got[1].join("; ")}`); await page.keyboard.press("Enter"); await page.waitForFunction(() => window.flowstation.work.piece.placed.length === 4 || window.flowstation.work.piece.placed.some((i) => i.versions.length > 1), null, { timeout: 15000 });
  got = await W(() => { const w = window.flowstation.work, s = [...w.roll.shown.values()].find((x) => x.notes.some((n) => n.n === 86)); return s.notes.map((n) => s.item.at + n.q); }); got.forEach((q, k) => near(q, struck[k], 0.08, "it lands where it was heard"));
  step(`played over it, it lands where it was heard (${got.map((q) => q.toFixed(2)).join(", ")})`);

  // Moving, undoing, setting aside.
  await W(() => window.flowstation.pieces.stop()); await page.waitForTimeout(100);
  await page.locator(".idea", { hasText: "Low line" }).click(); const at = await W(() => window.flowstation.work.chosen.at); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Shift+ArrowRight"); assert.equal(await W(() => window.flowstation.work.chosen.at), at + 5);
  await page.keyboard.press("Control+z"); assert.equal(await W(() => window.flowstation.work.piece.placed.find((i) => i.versions[0].name === "Low line").at), at);
  await page.locator(".idea", { hasText: "Low line" }).click(); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, "t6-chosen.png") });
  await page.keyboard.press("Delete"); assert.deepEqual(await W(() => { const p = window.flowstation.work.piece; return [p.aside.length, p.parts.some((x) => x.name === "Bass")]; }), [1, false]); await page.screenshot({ path: path.join(out, "t7-aside.png") });
  await page.getByRole("button", { name: /^Add Low line/ }).first().click(); await page.waitForFunction(() => window.flowstation.work.piece.aside.length === 0);
  step("moved by keys, undone, set aside and put back");

  // Played while it's stopped, it waits with the piece.
  await W(async () => { for (const n of [60, 64, 67]) { sendMidi(0x90, n, 80); await new Promise((r) => setTimeout(r, 150)); sendMidi(0x80, n, 60); } }); await page.keyboard.press("Enter"); await page.waitForFunction(() => window.flowstation.work.piece.aside.length === 1, null, { timeout: 15000 });
  await page.keyboard.press("Enter"); assert.equal(await W(() => window.flowstation.work.piece.aside.length), 1, "only once");
  step("played while it's stopped, it waits with the piece until it has a place");

  // The roll: squeezed gaps, taller rows, and tracks that close up.
  const roll2 = () => W(() => { const r = window.flowstation.work.roll; r.lay(); return { row: r.view.row, thin: r.goal.filter((x) => x > 0 && x < 1).length, moving: r.goal.some((x, n) => x !== r.rows[n]) || r.view.row !== r.to.row, low: r.y(38), high: r.y(74), tall: r.el.clientHeight, over: r.over, stripes: r.stripes.length, up: r.to.up }; }), calm = () => page.waitForFunction(() => { const r = window.flowstation.work.roll; return !r.goal.some((x, n) => x !== r.rows[n]) && r.view.row === r.to.row; }, null, { timeout: 15000 });
  await calm(); const tight = await roll2(); assert.ok(tight.thin > 0, "the gap between bass and melody is squeezed"); assert.ok(tight.low < tight.tall && tight.high > 26 && tight.over < 1, "all of it is in view");
  await page.getByLabel("Squeeze gaps").selectOption("0"); assert.equal((await roll2()).thin, 0); await calm(); const loose = await roll2(); assert.ok(loose.row < tight.row, "without squeezing, every row is smaller"); await page.screenshot({ path: path.join(out, "t11-never.png") }); await page.getByLabel("Squeeze gaps").selectOption("7");
  await page.getByLabel("Row height").fill("0.7"); await calm(); const big = await roll2(); assert.ok(big.row > tight.row * 1.3 && big.over > 20, JSON.stringify(big)); const rb = await page.locator(".roll").boundingBox(); await page.mouse.move(rb.x + 300, rb.y + 150); await page.mouse.wheel(0, 5000); await page.waitForFunction((o) => Math.abs(window.flowstation.work.roll.to.up - o) < 1, big.over); await page.waitForTimeout(300); await page.screenshot({ path: path.join(out, "t12-tall.png") }); await page.getByLabel("Row height").fill("0");
  step("wide gaps are squeezed, and rows can be taller and scrolled");
  // Opening and closing takes a moment, and longer on a slow machine.
  const tall = (yes) => page.waitForFunction((y) => { const e = window.flowstation.work.roll.el; return e.getAnimations({ subtree: false }).length === 0 && e.parentElement.getAnimations().length === 0 && (y ? e.clientHeight > 150 : e.clientHeight < 70); }, yes, { timeout: 20000 });
  await page.getByRole("button", { name: "Ideas", exact: true }).last().click(); await tall(false); await page.screenshot({ path: path.join(out, "t13-ideas-open.png") }); assert.equal(await page.getByLabel("Row height").isVisible(), false);
  await page.getByRole("button", { name: "Combo", exact: true }).click(); await tall(true); await page.getByRole("button", { name: "Keep open" }).click(); await page.getByRole("button", { name: "Ideas", exact: true }).last().click(); await page.waitForTimeout(700); assert.ok((await roll2()).tall > 150, "kept open"); await page.screenshot({ path: path.join(out, "t14-both.png") });
  await page.getByRole("button", { name: "Ideas", exact: true }).last().click(); await page.getByRole("button", { name: "Combo", exact: true }).click(); await tall(false); await page.screenshot({ path: path.join(out, "t15-compact.png") }); const cb = await page.locator(".roll").boundingBox(); await page.mouse.click(cb.x + cb.width / 2, cb.y + 20); assert.ok(await W(() => window.flowstation.work.at !== 0)); await page.keyboard.press("ArrowUp"); await tall(true);
  // Two parts on the same note.
  await W(async () => { shelve("Unison", 91, [0, 1, 2, 3, 4, 5, 6, 7], 67); const w = window.flowstation.work, i = window.flowstation.ideas.list.find((x) => x.name === "Unison"), n = w.piece.placed.length; await w.bring(i, 0); const it = w.piece.placed.find((x) => x.versions.some((v) => v.name === "Unison")); if (it.versions.length > 1) { w.roll.pick(it.id); [...document.querySelectorAll("#work .bench button")].find((b) => b.textContent === "Layer").click(); } }); await page.keyboard.press("Escape"); await calm();
  assert.ok((await roll2()).stripes > 0); await page.screenshot({ path: path.join(out, "t16-shared.png") }); await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z"); assert.equal((await roll2()).stripes, 0);
  step("tracks close up and open, and a shared note is in both colours");

  // Going round, over the seam.
  await W(() => { const w = window.flowstation.work; w.piece.region = { from: 0, to: 4, on: true }; w.did("the loop"); w.toggle(3); }); await page.waitForFunction(() => window.flowstation.pieces.playing && window.flowstation.pieces.beat < 2, null, { timeout: 15000 });
  await page.waitForTimeout(300); assert.ok(await W(() => window.peak()) > 0.01); await W(() => window.flowstation.work.steady(true)); await page.waitForTimeout(150); assert.ok(await W(() => !!window.flowstation.pieces.playing), "My timing or Steady, without stopping");
  await page.keyboard.press("Space"); assert.equal(await W(() => window.flowstation.pieces.playing), null); await page.waitForTimeout(400); assert.ok(await W(() => window.peak()) < 0.01, "stopped, it's quiet");
  step("a stretch goes round");

  // Files, and coming back.
  let wait = page.waitForEvent("download", { timeout: 120000 }); await W(() => window.flowstation.pieces.export(window.flowstation.work.piece, { mix: true, tracks: true, midi: true })); const zip = fs.readFileSync(await (await wait).path()); fs.writeFileSync(path.join(out, "piece.zip"), zip);
  const { readZip, readMidi } = await import(require("url").pathToFileURL(path.resolve(__dirname, "../web/js/files.js")).href), l = await readZip(zip), names = l.map(([n]) => n.split("/").pop()); assert.equal(names.filter((n) => /\.mid$/.test(n)).length, await W(() => window.flowstation.work.piece.parts.length)); assert.ok(names.includes("piece.json"));
  const wavs = l.filter(([n]) => /\.wav$/.test(n)); assert.equal(wavs.length, names.filter((n) => /\.mid$/.test(n)).length + 1); for (const [n, b] of wavs) { const v = new DataView(b.buffer, b.byteOffset); let top = 0; for (let k = 44; k + 3 <= b.length; k += 303) top = Math.max(top, Math.abs(v.getInt8(k + 2))); assert.ok(top > 1, `${n} has sound in it`); }
  const m = readMidi(l.find(([n]) => /Melody.*\.mid$/.test(n))[1]); near(m.events.find(([, b]) => (b[0] & 0xf0) === 0x90)[0], 0, 0.02, "the files begin at the first bar with something in it");
  const was = await W(() => { const p = window.flowstation.work.piece; return JSON.stringify([p.name, p.placed.map((i) => [i.at, i.versions.length, i.versions[0].events.length]), p.conductor]); });
  await enter(); await page.waitForFunction(() => window.flowstation.pieces.list.length === 2); await page.getByRole("button", { name: "Ideas", exact: true }).click(); await page.screenshot({ path: path.join(out, "t8-list.png") }); await page.locator(".shelf .open").first().click();
  const is = () => W(() => { const p = window.flowstation.work.piece; return JSON.stringify([p.name, p.placed.map((i) => [i.at, i.versions.length, i.versions[0].events.length]), p.conductor]); }); assert.equal(await is(), was);
  await W((b) => window.flowstation.openAll([["a.zip", new Uint8Array(b)]]), [...zip]); await page.waitForFunction(() => window.flowstation.pieces.list.length === 3); assert.equal(JSON.parse(await is())[1].length, JSON.parse(was)[1].length);
  step("it's there after a reload, and opens from its file");
  // The live page's own database is as it was: same version, same stores.
  assert.deepEqual(await W(() => new Promise((y) => { const r = indexedDB.open("flowstation"); r.onsuccess = () => y([r.result.version, [...r.result.objectStoreNames]]); })), [1, ["ideas", "kv"]]); step("the live page's storage is untouched");

  // A looped piece, onto a timeline.
  await W(() => { const f = window.flowstation; f.work.hide(); shelve("Riff", 120, [0, 1, 2, 3], 64); f.bar.show(f.ideas.list[0], { work: true }); }); await page.waitForFunction(() => window.flowstation.bar.loop); await page.getByRole("button", { name: "Timeline", exact: true }).click();
  await page.waitForFunction(() => window.flowstation.work.piece?.name === "Riff"); assert.deepEqual(await W(() => window.flowstation.work.piece.region), { from: 0, to: 4, on: true }); await settled(); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, "t9-looped.png") });
  step("a looped piece opens on a timeline");
  await page.setViewportSize({ width: 960, height: 560 }); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, "t10-small.png") });
  assert.deepEqual(errors, []); step("no errors on the page");
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
