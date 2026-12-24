// Kept ideas: the shelf they're on, playing one back, and saving it.
import { store } from "./dom.js";
import { slice } from "./phrases.js";
import { wavFile, midiFile } from "./files.js";
import { loadIdeas, putIdea, dropIdea } from "./shelf.js";
import { Folder } from "./folder.js";

const isOn = (b) => (b[0] & 0xf0) === 0x90 && b[2] > 0, isOff = (b) => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && !b[2]);

export const NOT_THERE = "No folder chosen. Chrome won't open Desktop or Downloads themselves: pick a folder inside one, or use Downloads in Setup.";

export class Ideas {
  constructor({ engine, say, changed, playNote, stopNotes }) {
    Object.assign(this, { engine, say, changed, playNote, stopNotes });
    this.list = [];           // newest first
    this.playing = null;
    this.folder = new Folder();
    this.loaded = loadIdeas().then((l) => { this.list = [...this.list, ...l]; this.changed(); }).catch((err) => { console.error(err); this.lost(); });
  }
  lost() { this.say("This browser isn't storing ideas. Save the ones you want before you close the page.", 8000); }

  has(idea) { return this.list.includes(idea); }
  add(idea) {
    if (this.has(idea)) return;
    const n = store.get("count", 0) + 1;
    store.set("count", n);
    Object.assign(idea, { id: `i${Date.now().toString(36)}${n}`, name: `Idea ${n}`, created: Date.now(), saved: 0 });
    this.list.unshift(idea);
    this.touch(idea);
  }
  touch(idea) { if (this.has(idea)) putIdea(idea).catch((err) => { console.error(err); this.lost(); }); this.changed(); }
  remove(idea) {
    if (this.playing?.idea === idea) this.stop();
    this.list = this.list.filter((i) => i !== idea);
    dropIdea(idea.id).catch(console.error);
    this.changed();
  }

  // ---- playing back --------------------------------------------------------
  // Through the piano itself, from any point, so it starts at once and nothing
  // is rendered. It stops where the idea ends (or, from beyond that, at the
  // end of what was played).
  play(idea, from = idea.from) {
    this.stop(true);
    const to = from < idea.to - 0.02 ? idea.to : idea.length;
    if (from >= to - 0.02) from = idea.from;
    const part = slice({ ...idea, from, to });
    this.engine.borrow(idea.sound.patch);
    this.playing = { idea, from, seconds: part.seconds, events: part.events, at: 0, t0: performance.now() / 1000 + 0.02, down: new Set() };
    this.engine.ticking(() => this.tick());
    this.changed();
  }
  get time() { const p = this.playing; return p ? p.from + Math.max(0, performance.now() / 1000 - p.t0) : 0; }
  tick() {
    const p = this.playing;
    if (!p) return;
    const t = performance.now() / 1000 - p.t0;
    for (; p.at < p.events.length && p.events[p.at][0] <= t; p.at++) {
      const b = p.events[p.at][1];
      if (isOn(b)) p.down.add(b[1]); else if (isOff(b)) p.down.delete(b[1]);
      this.engine.midi(b); this.playNote(b);
    }
    if (t >= p.seconds) this.stop();
  }
  stop(quiet) {
    const p = this.playing;
    if (!p) return;
    this.playing = null;
    this.engine.ticking(null);
    for (const n of p.down) this.engine.midi([0x80, n, 64]);
    for (const c of [64, 66, 67]) this.engine.midi([0xb0, c, 0]);
    this.stopNotes();
    this.engine.giveBack();
    if (!quiet) this.changed();
  }

  // ---- saving --------------------------------------------------------------
  fileName(idea) { const d = new Date(idea.created || Date.now()), z = (n) => String(n).padStart(2, "0"); return `${idea.name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").trim() || "Idea"} ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; }
  // The audio, the MIDI and the piano's preset. True once they're written.
  async save(idea) {
    try {
      if (!(await this.folder.ready())) { this.say(NOT_THERE, 8000); return false; }
      this.say("Saving…", 20000);
      const part = slice(idea), s = await this.engine.render(part, idea.sound.patch);
      const where = await this.folder.write(this.fileName(idea), [
        [wavFile(s.left, s.right, s.sampleRate), "audio/wav", ".wav"],
        [midiFile(part, idea.name), "audio/midi", ".mid"],
        [JSON.stringify(idea.sound.patch, null, 2) + "\n", "application/json", ".json"],
      ]);
      idea.saved = Date.now();
      this.touch(idea);
      this.say(where ? `Saved to ${where}` : "Saved to your downloads");
      return true;
    } catch (err) {
      console.error(err);
      if (err.name === "NotFoundError") { await this.folder.forget(); this.say("That folder is gone. Press Save to choose another.", 6000); } else this.say(`Couldn't save it. ${err.message}`, 6000);
      return false;
    }
  }
}
