// Saving: straight into a folder chosen once (Chrome and Edge), else a zip in downloads.
import { download, store } from "./dom.js";
import { zipFile } from "./files.js";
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
  // Downloaded, as one zip with a folder for each: [[name, files]…].
  zip(name, list) { download(zipFile(list.flatMap(([d, files]) => files.map(([n, b]) => [`${d}/${n}`, b]))), "application/zip", `${name}.zip`); }
  // A piece's own folder: files is [[name, bytes]…]. The same piece saved again
  // goes back into its own; another of the same name gets a new one.
  async write(name, id, files) {
    if (!this.handle) { this.zip(name, [[name, files]]); return ""; }
    const whose = async (n) => {
      let d; try { d = await this.handle.getDirectoryHandle(n); } catch (err) { if (err.name === "NotFoundError") return null; if (err.name === "TypeMismatchError") return "taken"; throw err; }
      try { return JSON.parse(await (await (await d.getFileHandle("piece.json")).getFile()).text()).id || "taken"; } catch { return "taken"; }
    };
    let free = name;
    for (let k = 2, w; (w = await whose(free)) && w !== id; k++) free = `${name} ${k}`;
    const dir = await this.handle.getDirectoryHandle(free, { create: true });
    for (const [n, bytes] of files) { const w = await (await dir.getFileHandle(n, { create: true })).createWritable(); await w.write(bytes); await w.close(); }
    return `${this.handle.name}, in ${free}`;
  }
}
