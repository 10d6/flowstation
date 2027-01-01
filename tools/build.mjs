// Puts the page together in dist/. No bundler: the browser loads the modules
// as they are. Files that change get a name that changes with them, so a
// preview never mixes an old script with a new one (GitHub Pages caches).
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";

const root = path.resolve(import.meta.dirname, ".."), at = (...p) => path.join(root, ...p);
const kit = at("instruments/piano/synthkit/web/shell"), dist = at("dist");
const hash = (...bufs) => bufs.reduce((h, b) => h.update(b), crypto.createHash("sha256")).digest("hex").slice(0, 10);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])).sort();

const wasm = fs.readFileSync(at("build/piano.wasm"));
const wasi = fs.readFileSync(path.join(kit, "js/wasi.js"), "utf8");
const worklet = `${wasi}\n${fs.readFileSync(path.join(kit, "worklet.js"), "utf8")}`;
const render = fs.readFileSync(at("web/engine/render.js"), "utf8"), tick = fs.readFileSync(at("web/engine/tick.js"), "utf8");

// The instrument's presets, read from the module itself.
const { SkWasm, skImports } = vm.runInThisContext(`${wasi};({ SkWasm, skImports })`);
let memory = null;
const { instance } = await WebAssembly.instantiate(wasm, skImports(() => memory, console.error));
memory = instance.exports.memory;
const w = new SkWasm(instance), info = w.json(w.x.sk_info());
const piano = JSON.stringify({ id: info.synth.id, name: info.synth.name, presets: info.presets.filter((p) => p.patch).map((p) => ({ id: path.basename(p.path, ".json"), patch: p.patch })) });

fs.rmSync(dist, { recursive: true, force: true });
const engine = `engine-${hash(wasm, worklet, render, tick, piano)}`;
fs.mkdirSync(path.join(dist, engine), { recursive: true });
for (const [name, data] of Object.entries({ "piano.wasm": wasm, "wasi.js": wasi, "worklet.js": worklet, "render.js": render, "tick.js": tick, "piano.json": piano })) fs.writeFileSync(path.join(dist, engine, name), data);

const app = `app-${hash(...walk(at("web/js")).map((f) => fs.readFileSync(f)), fs.readFileSync(at("web/style.css")), fs.readFileSync(at("web/still.jpg")))}`;
fs.cpSync(at("web/js"), path.join(dist, app), { recursive: true });
for (const f of ["style.css", "still.jpg"]) fs.copyFileSync(at("web", f), path.join(dist, app, f));
fs.writeFileSync(path.join(dist, "index.html"), fs.readFileSync(at("web/index.html"), "utf8").replaceAll("{{APP}}", app).replaceAll("{{ENGINE}}", engine).replaceAll("{{WASM_SIZE}}", String(wasm.length)));
console.log(`dist: ${app}, ${engine} (${(wasm.length / 1e6).toFixed(1)} MB piano, ${JSON.parse(piano).presets.length} sounds)`);
