// Where kept ideas live: one record each in this browser's database, so
// keeping the hundredth costs no more than the first. Also remembers the
// folder ideas are saved to. Without a database, ideas last until the page closes.
const NAME = "flowstation";
let opening;
const open = () => (opening ??= new Promise((resolve, reject) => {
  const r = indexedDB.open(NAME, 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("ideas", { keyPath: "id" }); r.result.createObjectStore("kv"); };
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
}));
const run = async (name, mode, fn) => {
  const tx = (await open()).transaction(name, mode), req = fn(tx.objectStore(name));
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
