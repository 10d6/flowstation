// Plays the built page in headless Chromium: sound comes out, phrases form,
// Keep keeps the right one, it plays back and its files are good.
//   node tests/browser.cjs [dist] [test-out]
const http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert/strict");
let pw; try { pw = require("playwright"); } catch { pw = require("/opt/npm-tools/node_modules/playwright"); }
const dist = path.resolve(process.argv[2] || "dist"), out = path.resolve(process.argv[3] || "test-out");
fs.mkdirSync(out, { recursive: true });
const types = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json" };
const server = http.createServer((q, r) => {
  const f = path.join(dist, decodeURI(q.url.split("?")[0]).replace(/^\/preview\//, "/").replace(/\/$/, "/index.html"));
  fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { "content-type": types[path.extname(f)] || "application/octet-stream" }); r.end(e ? "" : d); });
});
const step = (s) => console.log("·", s);
(async () => {
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/preview/`;   // in a folder, as on Pages
  const exe = "/opt/pw-browsers/chromium";
  const browser = await pw.chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=user-gesture-required"] });
  const page = await browser.newPage({ viewport: { width: 960, height: 560 }, acceptDownloads: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.text())) errors.push(m.text()); });
  // A MIDI keyboard to play.
  await page.addInitScript(() => {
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
    window.phrase = async (notes, len = 220, gap = 260) => { for (const n of notes) { sendMidi(0x90, n, 88); await new Promise((r) => setTimeout(r, len)); sendMidi(0x80, n, 60); await new Promise((r) => setTimeout(r, gap - len)); } }; f.tracker.pause = 0.8; });
  await page.evaluate(() => { sendMidi(0x90, 60, 100); sendMidi(0x90, 64, 100); sendMidi(0x90, 67, 100); });
  let live = 0;
  for (let i = 0; i < 20 && live <= 0.01; i++) { await page.waitForTimeout(100); live = await page.evaluate(() => window.peak()); }
  assert.ok(live > 0.01, `sound comes out (peak ${live})`);
  assert.ok(await page.evaluate(() => document.body.classList.contains("playing")), "the controls step aside");
  await page.screenshot({ path: path.join(out, "2-playing.png") });
  await page.evaluate(() => { for (const n of [60, 64, 67]) sendMidi(0x80, n, 60); });
  step(`sound comes out (peak ${live.toFixed(2)})`);

  await page.waitForFunction(() => window.flowstation.tracker.phrases.length === 1, null, { timeout: 15000 });
  await page.evaluate(() => window.phrase([48, 50, 52]));
  await page.waitForFunction(() => window.flowstation.tracker.phrases.length === 2, null, { timeout: 15000 });
  await page.evaluate(() => window.phrase([72, 74, 76, 79]));
  await page.keyboard.press("Space");
  let got = await page.evaluate(() => { const i = window.flowstation.ideas.list; return { n: i.length, notes: i[0]?.events.filter(([t, b]) => (b[0] & 0xf0) === 0x90 && t >= i[0].from - 1e-3).map(([, b]) => b[1]) }; });
  assert.deepEqual(got, { n: 1, notes: [72, 74, 76, 79] });
  step("Keep takes the last phrase and nothing before it");
  await page.keyboard.press("Space");
  got = await page.evaluate(() => { const i = window.flowstation.ideas.list; return { n: i.length, notes: i[0].events.filter(([t, b]) => (b[0] & 0xf0) === 0x90 && t >= i[0].from - 1e-3).map(([, b]) => b[1]) }; });
  assert.deepEqual(got, { n: 1, notes: [48, 50, 52, 72, 74, 76, 79] });
  step("Keep again reaches back a phrase");

  // From its lantern: plays back, and can be trimmed.
  await page.waitForTimeout(1500);
  await page.locator(".lantern", { hasText: "Idea 1" }).dispatchEvent("click");
  await page.waitForFunction(() => window.flowstation.ideas.playing?.handle, null, { timeout: 60000 });
  await page.waitForTimeout(700);
  const back = await page.evaluate(() => window.peak());
  assert.ok(back > 0.01, `the idea is heard (peak ${back})`);
  await page.screenshot({ path: path.join(out, "3-idea.png") });
  step(`it plays back (peak ${back.toFixed(2)})`);
  await page.getByRole("slider", { name: "Start" }).press("ArrowRight");
  assert.ok(await page.evaluate(() => { const i = window.flowstation.ideas.list[0]; return i.starts.every((s) => Math.abs(s - i.from) > 0.01); }), "the start moves to the next note");
  await page.waitForTimeout(900);

  const files = [];
  page.on("download", (d) => files.push(d));
  await page.getByRole("button", { name: "Save all" }).click();
  for (let i = 0; i < 300 && files.length < 3; i++) await page.waitForTimeout(100);
  const saved = {};
  for (const d of files) { const f = path.join(out, d.suggestedFilename()); await d.saveAs(f); saved[path.extname(f)] = fs.readFileSync(f); }
  assert.deepEqual(Object.keys(saved).sort(), [".json", ".mid", ".wav"]);
  const wav = saved[".wav"], rate = wav.readUInt32LE(24), frames = (wav.length - 44) / 6;
  let peak = 0, first = -1;
  for (let i = 0; i < frames; i++) { const v = Math.abs(wav.readIntLE(44 + i * 6, 3)) / 8388608; if (v > peak) peak = v; if (first < 0 && v > 0.002) first = i; }
  assert.ok(peak > 0.01 && peak < 1, `WAV level (${peak})`);
  assert.ok(first / rate < 0.05, `the WAV starts on the first note (${first / rate}s)`);
  assert.equal(saved[".mid"].toString("latin1", 0, 4), "MThd");
  assert.equal(JSON.parse(saved[".json"]).synth, "piano");
  step(`the files are good (${(frames / rate).toFixed(1)} s, peak ${peak.toFixed(2)}, first sound at ${((first / rate) * 1000).toFixed(0)} ms)`);

  // Kept ideas are still there after a reload.
  await page.reload();
  assert.equal(await page.evaluate(() => window.flowstation.ideas.list.length), 1);
  step("ideas survive a reload");
  await page.setViewportSize({ width: 390, height: 780 });
  await page.waitForFunction(() => /ready/.test(document.getElementById("load").textContent), null, { timeout: 60000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, "4-phone.png") });
  assert.deepEqual(errors, []);
  step("no errors on the page");
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
