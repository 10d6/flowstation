// Puts the page together in dist/. No bundler: the browser loads the modules
// as they are. Files that change get a name that changes with them, so a
// preview never mixes an old script with a new one (GitHub Pages caches).
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { SYNTHS } from "./synths.mjs";

const root = path.resolve(import.meta.dirname, ".."), at = (...p) => path.join(root, ...p), dist = at("dist");
const hash = (...bufs) => bufs.reduce((h, b) => h.update(b), crypto.createHash("sha256")).digest("hex").slice(0, 10);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])).sort();
const put = (dir, files) => { fs.mkdirSync(path.join(dist, dir), { recursive: true }); for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(dist, dir, name), data); };
const render = fs.readFileSync(at("web/engine/render.js"), "utf8"), tick = fs.readFileSync(at("web/engine/tick.js"), "utf8");

// A synth's own page, for editing its sounds: packed by its own synthkit as for a plugin's window, where something else makes
// the sound (web/js/editor.js does). Its WebAssembly is handed to it, so it isn't in there twice.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "flow-")), blank = path.join(tmp, "blank.wasm"), inFrame = fs.readFileSync(at("web/engine/edit.js"), "utf8"), look = fs.readFileSync(at("web/engine/edit.css"), "utf8"); fs.writeFileSync(blank, "-");
function editPage(dir) {
  const out = path.join(tmp, `${dir}.html`); execFileSync("python3", ["-I", at("instruments", dir, "synthkit/web/pack.py"), "--wasm", blank, "--synth-dir", at("instruments", dir), "--out", out], { stdio: ["ignore", "ignore", "inherit"] });
  const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error(`${dir}'s page has changed: ${a}`); return s.replace(a, () => b); };
  let s = fs.readFileSync(out, "utf8").replace(/<link[^>]*fonts\.g[^>]*>\n?/g, "");   // nothing's fetched from anywhere else
  s = swap(s, "skBase64ToBytes(data.wasm)", "window.__skWasm"); return swap(s, "</head>", `<script>\n${inFrame}</script>\n<style>\n${look}</style>\n</head>`);
}

// Each synth has a folder of its own, so a browser only fetches again what changed. What plays it is from its own
// synthkit, and what it has to offer is read from the module itself. A preset's folder is its group, if it doesn't say.
async function synth({ dir }) {
  const kit = at("instruments", dir, "synthkit/web/shell"), wasm = fs.readFileSync(at("build", `${dir}.wasm`)), wasi = fs.readFileSync(path.join(kit, "js/wasi.js"), "utf8"), recorder = path.join(kit, "recorder-worklet.js");   // newer kits' worklets have this too
  const worklet = [wasi, ...(fs.existsSync(recorder) ? [fs.readFileSync(recorder, "utf8")] : []), fs.readFileSync(path.join(kit, "worklet.js"), "utf8")].join("\n");
  const { SkWasm, skImports } = vm.runInThisContext(`(() => { ${wasi}; return { SkWasm, skImports }; })()`); let memory = null;
  const { instance } = await WebAssembly.instantiate(wasm, skImports(() => memory, console.error)); memory = instance.exports.memory;
  const w = new SkWasm(instance), { synth: { id, name }, presets, multis = [] } = w.json(w.x.sk_info()), { categories = [] } = JSON.parse(fs.readFileSync(at("instruments", dir, "synth.json"), "utf8"));
  // A multi is listed as it's saved once it's been opened: with all of its voices' sounds, not the names of presets that could change.
  const many = multis.filter((m) => m.multi).map(({ path: p, multi }) => { const r = w.json(w.withStrings([JSON.stringify(multi)], (x) => w.x.sk_multi_load(x))); if (!r.ok || r.warnings?.length) throw new Error(`${dir}/${p}: ${r.error || r.warnings}`); return { id: `${id}/${p.replace(/\.json$/, "")}`, category: "Multis", patch: JSON.parse(w.str(w.withStrings([multi.name], (x) => w.x.sk_multi_save(x)))) }; });
  const page = editPage(dir), base = `${id}-${hash(wasm, worklet, render, page)}`, files = { "edit.html": page, "synth.wasm": wasm, "wasi.js": wasi, "worklet.js": worklet, "render.js": render };
  return { files, info: { id, name, base, size: wasm.length, categories, presets: [...presets.filter((p) => p.patch).map(({ path: p, patch }) => { const in_ = p.replace(/^presets\//, "").replace(/\.json$/, ""); return { id: id === "piano" ? path.basename(in_) : `${id}/${in_}`, ...(patch.category || in_.includes("/") ? { category: patch.category || in_.split("/")[0] } : {}), patch }; }), ...many] } };
}
const all = []; for (const s of SYNTHS) all.push(await synth(s));
fs.rmSync(tmp, { recursive: true });

fs.rmSync(dist, { recursive: true, force: true });
for (const { info, files } of all) put(info.base, files);
const synths = JSON.stringify(all.map((s) => s.info)), engine = `engine-${hash(tick, synths)}`; put(engine, { "tick.js": tick, "synths.json": synths });

const app = `app-${hash(...walk(at("web/js")).map((f) => fs.readFileSync(f)), fs.readFileSync(at("web/style.css")), fs.readFileSync(at("web/still.jpg")))}`;
fs.cpSync(at("web/js"), path.join(dist, app), { recursive: true });
for (const f of ["style.css", "still.jpg"]) fs.copyFileSync(at("web", f), path.join(dist, app, f));
fs.writeFileSync(path.join(dist, "index.html"), fs.readFileSync(at("web/index.html"), "utf8").replaceAll("{{APP}}", app).replaceAll("{{ENGINE}}", engine));
console.log(`dist: ${app}, ${engine}`); for (const { info: s } of all) console.log(`  ${s.name}: ${(s.size / 1e6).toFixed(1)} MB, ${s.presets.length} sounds`);
