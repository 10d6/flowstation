// Puts the page together in dist/. No bundler: the browser loads the modules
// as they are. Files that change get a name that changes with them, so a
// preview never mixes an old script with a new one (GitHub Pages caches).
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { SYNTHS } from "./synths.mjs";

const root = path.resolve(import.meta.dirname, ".."), at = (...p) => path.join(root, ...p), dist = at("dist");
const hash = (...bufs) => bufs.reduce((h, b) => h.update(b), crypto.createHash("sha256")).digest("hex").slice(0, 10);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])).sort();
const put = (dir, files) => { fs.mkdirSync(path.join(dist, dir), { recursive: true }); for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(dist, dir, name), data); };
const render = fs.readFileSync(at("web/engine/render.js"), "utf8"), tick = fs.readFileSync(at("web/engine/tick.js"), "utf8");

// Each synth has a folder of its own, so a browser only fetches again what changed. What plays it is from its own
// synthkit, and what it has to offer is read from the module itself. A preset's folder is its group, if it doesn't say.
async function synth({ dir }) {
  const kit = at("instruments", dir, "synthkit/web/shell"), wasm = fs.readFileSync(at("build", `${dir}.wasm`)), wasi = fs.readFileSync(path.join(kit, "js/wasi.js"), "utf8"), recorder = path.join(kit, "recorder-worklet.js");   // newer kits' worklets have this too
  const worklet = [wasi, ...(fs.existsSync(recorder) ? [fs.readFileSync(recorder, "utf8")] : []), fs.readFileSync(path.join(kit, "worklet.js"), "utf8")].join("\n");
  const { SkWasm, skImports } = vm.runInThisContext(`(() => { ${wasi}; return { SkWasm, skImports }; })()`); let memory = null;
  const { instance } = await WebAssembly.instantiate(wasm, skImports(() => memory, console.error)); memory = instance.exports.memory;
  const w = new SkWasm(instance), { synth: { id, name }, presets } = w.json(w.x.sk_info()), { categories = [] } = JSON.parse(fs.readFileSync(at("instruments", dir, "synth.json"), "utf8"));
  const base = `${id}-${hash(wasm, worklet, render)}`, files = { "synth.wasm": wasm, "wasi.js": wasi, "worklet.js": worklet, "render.js": render };
  return { files, info: { id, name, base, size: wasm.length, categories, presets: presets.filter((p) => p.patch).map(({ path: p, patch }) => { const in_ = p.replace(/^presets\//, "").replace(/\.json$/, ""); return { id: id === "piano" ? path.basename(in_) : `${id}/${in_}`, ...(patch.category || in_.includes("/") ? { category: patch.category || in_.split("/")[0] } : {}), patch }; }) } };
}
const all = []; for (const s of SYNTHS) all.push(await synth(s));

fs.rmSync(dist, { recursive: true, force: true });
for (const { info, files } of all) put(info.base, files);
const synths = JSON.stringify(all.map((s) => s.info)), engine = `engine-${hash(tick, synths)}`; put(engine, { "tick.js": tick, "synths.json": synths });

const app = `app-${hash(...walk(at("web/js")).map((f) => fs.readFileSync(f)), fs.readFileSync(at("web/style.css")), fs.readFileSync(at("web/still.jpg")))}`;
fs.cpSync(at("web/js"), path.join(dist, app), { recursive: true });
for (const f of ["style.css", "still.jpg"]) fs.copyFileSync(at("web", f), path.join(dist, app, f));
fs.writeFileSync(path.join(dist, "index.html"), fs.readFileSync(at("web/index.html"), "utf8").replaceAll("{{APP}}", app).replaceAll("{{ENGINE}}", engine));
console.log(`dist: ${app}, ${engine}`); for (const { info: s } of all) console.log(`  ${s.name}: ${(s.size / 1e6).toFixed(1)} MB, ${s.presets.length} sounds`);
