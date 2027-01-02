// Where everything's stored: one record each in this browser's databases, so keeping the hundredth costs no
// more than the first. "flowstation" has the ideas and looped pieces from before, what's been opened from files, and the
// folder that's saved to. Pieces and scratch have one each. Without a database, things last until the page closes.
//
// Every preview is at the same address as the live page, so they share this with
// it. Never raise the version of "flowstation" or change what's in it: a page that's
// a version behind couldn't open it.
const database = (name, make) => { let opening; return () => (opening ??= new Promise((resolve, reject) => {
  const r = indexedDB.open(name, 1);
  r.onupgradeneeded = () => make(r.result);
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
})); };
const open = database("flowstation", (d) => { d.createObjectStore("ideas", { keyPath: "id" }); d.createObjectStore("kv"); });
const openPieces = database("flowstation-timeline", (d) => { d.createObjectStore("pieces", { keyPath: "id" }); });
const openScratch = database("flowstation-scratch", (d) => { d.createObjectStore("scratch", { keyPath: "id" }); });
// The person's own presets (own-presets.js).
const openPresets = database("flowstation-presets", (d) => { d.createObjectStore("presets", { keyPath: "id" }); });
const run = async (name, mode, fn) => {
  const tx = (await ({ pieces: openPieces, scratch: openScratch, presets: openPresets }[name] || open)()).transaction(name, mode), req = fn(tx.objectStore(name));
  return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(req.result); tx.onerror = tx.onabort = () => reject(tx.error || new Error("Storage failed")); });
};

export const putIdea = (idea) => run("ideas", "readwrite", (s) => s.put(JSON.parse(JSON.stringify(idea))));
export const dropIdea = (id) => run("ideas", "readwrite", (s) => s.delete(id));
export async function loadIdeas() {
  // Ideas from the first version were in localStorage.
  let old = null;
  try { old = JSON.parse(localStorage.getItem("flowstation:ideas")); } catch { /* nothing usable */ }
  if (Array.isArray(old)) {
    for (const i of old) { delete i.lantern; await putIdea(i); }
    localStorage.removeItem("flowstation:ideas");
  }
  return (await run("ideas", "readonly", (s) => s.getAll())).sort((a, b) => b.created - a.created);
}
export const getKV = (k) => run("kv", "readonly", (s) => s.get(k));
export const setKV = (k, v) => run("kv", "readwrite", (s) => (v === undefined ? s.delete(k) : s.put(v, k)));
export const putPiece = (piece) => run("pieces", "readwrite", (s) => s.put(JSON.parse(JSON.stringify(piece))));
export const dropPiece = (id) => run("pieces", "readwrite", (s) => s.delete(id));
export const loadPieces = async () => (await run("pieces", "readonly", (s) => s.getAll())).sort((a, b) => b.created - a.created);
export const putScratch = (idea) => run("scratch", "readwrite", (s) => s.put(JSON.parse(JSON.stringify(idea))));
export const dropScratch = (id) => run("scratch", "readwrite", (s) => s.delete(id));
export const loadScratch = () => run("scratch", "readonly", (s) => s.getAll());
export const putPreset = (p) => run("presets", "readwrite", (s) => s.put(JSON.parse(JSON.stringify(p))));
export const dropPreset = (id) => run("presets", "readwrite", (s) => s.delete(id));
export const loadPresets = () => run("presets", "readonly", (s) => s.getAll());
