// Saving: straight into a folder chosen once (Chrome and Edge), else downloads.
import { download, store } from "./dom.js";
import { getKV, setKV } from "./shelf.js";

export class Folder {
  constructor() { this.can = typeof window.showDirectoryPicker === "function"; this.handle = null; this.name = store.get("folder", ""); this.plain = store.get("downloads", false); if (this.plain) this.name = "Downloads"; }
  // Chrome never opens the Downloads folder itself to a page, but it does download there.
  async useDownloads() { await this.forget(); this.plain = true; this.name = "Downloads"; store.set("downloads", true); }
  async choose() {
    this.handle = await window.showDirectoryPicker({ id: "flowstation", mode: "readwrite", startIn: "music" });
    this.name = this.handle.name; this.plain = false; store.set("downloads", false);
    store.set("folder", this.name);
    await setKV("folder", this.handle).catch(() => {});
  }
  async forget() { this.handle = null; this.name = ""; store.set("folder", ""); await setKV("folder", undefined).catch(() => {}); }
  // The folder from last time. Reading it back has crashed Chromium on one
  // system, so it's never read as the page opens, and a note is left first: if
  // the note is still there, the last try didn't survive, and it's asked for again.
  async recall() {
    if (this.handle || !this.name) return;
    if (store.get("recalling", false)) { store.set("recalling", false); await this.forget(); return; }
    store.set("recalling", true);
    this.handle = (await getKV("folder").catch(() => null)) || null;
    store.set("recalling", false);
  }
  // Call from the click: the browser may ask for the folder, or for leave to
  // write to it again. False if the player said no.
  async ready() {
    if (!this.can || this.plain) return true;
    try {
      await this.recall();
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
