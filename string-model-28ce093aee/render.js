// A worker that plays an idea's notes through its own copy of the instrument,
// faster than real time. wasi.js is synthkit's (copied in by tools/build.mjs).
importScripts("wasi.js");

const BLOCK = 128, TAIL = 10, QUIET = 0.0003;   // the same tail rule as synthkit's recorder: about -70 dB for half a second
let module = null, log = "";
const note = (m) => { log += m + "\n"; };

function render({ events, seconds, patch, sampleRate }) {
  let memory = null;
  log = "";
  const inst = new WebAssembly.Instance(module, skImports(() => memory, note));
  memory = inst.exports.memory;
  const w = new SkWasm(inst), x = w.x;
  w.withStrings([patch], (p) => (JSON.parse(patch).format === "sk.multi" ? x.sk_multi_load(p) : x.sk_load_patch(p)));   // a multi is several voices at once
  x.sk_prepare(sampleRate, BLOCK);
  const max = Math.ceil((seconds + TAIL) * sampleRate / BLOCK) * BLOCK, stop = Math.ceil(seconds * sampleRate);
  const L = new Float32Array(max), R = new Float32Array(max);
  const list = events.map(([t, b]) => [Math.round(t * sampleRate), b]);
  let at = 0, i = 0, quiet = 0;
  for (; at < max; at += BLOCK) {
    for (; i < list.length && list[i][0] < at + BLOCK; i++) x.sk_midi(Math.max(0, list[i][0] - at), list[i][1][0], list[i][1][1], list[i][1][2]);
    x.sk_process(BLOCK, 120, 0, 0, 4, 4, 0);
    const l = new Float32Array(memory.buffer, x.sk_left(), BLOCK), r = new Float32Array(memory.buffer, x.sk_right(), BLOCK);
    L.set(l, at); R.set(r, at);
    if (at < stop) continue;
    let peak = 0;
    for (let k = 0; k < BLOCK; k++) peak = Math.max(peak, Math.abs(l[k]), Math.abs(r[k]));
    quiet = peak < QUIET ? quiet + BLOCK : 0;
    if (quiet >= sampleRate / 2) { at += BLOCK; break; }
  }
  const n = Math.min(at, max), fade = Math.min(n, Math.round(sampleRate * 0.02));
  for (let k = 0; k < fade; k++) { const g = k / fade; L[n - 1 - k] *= g; R[n - 1 - k] *= g; }
  return { left: L.slice(0, n), right: R.slice(0, n), sampleRate };
}

onmessage = async ({ data }) => {
  try {
    module ??= new WebAssembly.Module(await (await fetch("synth.wasm")).arrayBuffer());
    const out = render(data);
    postMessage({ id: data.id, ...out }, [out.left.buffer, out.right.buffer]);
  } catch (err) { postMessage({ id: data.id, error: `${err.message}${log ? `: ${log.trim()}` : ""}` }); }
};
