// Saving: straight into a folder chosen once (Chrome and Edge), else downloads.
import { download } from "./dom.js";
import { getKV, setKV } from "./shelf.js";

export class Folder {
  constructor() { this.can = typeof window.showDirectoryPicker === "function"; this.handle = null; }
  async load() { if (this.can) this.handle = (await getKV("folder").catch(() => null)) || null; }
  get name() { return this.handle?.name || ""; }
  async choose() {
    this.handle = await window.showDirectoryPicker({ id: "flowstation", mode: "readwrite", startIn: "music" });
    await setKV("folder", this.handle).catch(() => {});
  }
  async forget() { this.handle = null; await setKV("folder", undefined).catch(() => {}); }
  // Call from the click: the browser may ask for the folder, or for leave to
  // write to it again. False if the player said no.
  async ready() {
    if (!this.can) return true;
    try {
      if (!this.handle) { await this.choose(); return true; }
      const ask = { mode: "readwrite" };
      return !this.handle.queryPermission || (await this.handle.queryPermission(ask)) === "granted" || (await this.handle.requestPermission(ask)) === "granted";
    } catch (err) { if (err.name === "AbortError") return false; throw err; }
  }
  // files: [[bytes, type, extension]…], all under one name nothing there has yet.
  async write(name, files) {
    if (!this.handle) {
      // A little apart: some browsers drop downloads started at the same moment.
      for (const [bytes, type, ext] of files) { download(bytes, type, name + ext); await new Promise((r) => setTimeout(r, 250)); }
      return "";
    }
    const taken = async (n) => { for (const [, , ext] of files) try { await this.handle.getFileHandle(n + ext); return true; } catch (err) { if (err.name !== "NotFoundError") throw err; } return false; };
    let free = name;
    for (let k = 2; await taken(free); k++) free = `${name} ${k}`;
    for (const [bytes, , ext] of files) { const w = await (await this.handle.getFileHandle(free + ext, { create: true })).createWritable(); await w.write(bytes); await w.close(); }
    return this.handle.name;
  }
}
