// Ideas as files, outside a project: saved, to open here again, or exported for use elsewhere. Each has a folder of its
// own, or they're all in one zip. (A project's are pieces.js's; what's in an idea's file is in piece.js.)
import { midiFile, wavFile } from "./files.js";
import { clean, ideaFile, onBeat, together } from "./piece.js";

const counted = (n) => (n === 1 ? "idea" : `${n} ideas`);

export class IdeaFiles {
  constructor({ ideas, engine, say }) { Object.assign(this, { ideas, engine, say }); }
  own(i) { return ["piece.json", new TextEncoder().encode(JSON.stringify(ideaFile(i)) + "\n")]; }
  save(list) { return this.write(list, async (i) => [this.own(i)], "Saved"); }
  // what: { audio, midi }. On its own instrument, as it's heard: quantized if it is. Its file goes along.
  export(list, what) {
    return this.write(list, async (i, name) => {
      await this.ideas.tempo(i); const h = this.ideas.heard(i, i.from, i.to), part = { events: h.events.map(([t, b]) => [t, b]), seconds: h.seconds }, files = [this.own(i)];
      if (what.midi) files.push([`${name}.mid`, midiFile(onBeat({ ...part, beats: h.beats }), name, { piece: i.id, track: 0, sound: i.sound, steady: !!i.steady })]);
      if (what.audio) { const s = await this.engine.render(part, i.sound.patch), none = { left: new Float32Array(1), right: new Float32Array(1), sampleRate: s.sampleRate }, { left, right } = together([s, none]); files.push([`${name}.wav`, wavFile(left, right, s.sampleRate)]); }
      return files;
    }, "Exported");
  }
  // make(idea, name): its files. They're written as they're made where there's a folder, so many of them never pile up.
  async write(list, make, how) {
    const F = this.ideas.folder; if (!list.length) return false;
    try {
      if (!(await F.ready())) return this.ideas.nowhere();   // first: the browser may ask, which it only does right after a click
      this.engine.hold(true); const zip = [], taken = new Set(); let where = "";
      for (const [k, i] of list.entries()) {
        if (how === "Exported") this.say(list.length > 1 ? `Exporting ${k + 1} of ${list.length}…` : `Exporting ${i.name}…`, 600000);
        const own = clean(i.name); let name = own; for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${own} ${n}`; taken.add(name.toLowerCase());
        const files = await make(i, name); if (F.handle) where = await F.write(name, i.id, files); else zip.push([name, files]);
      }
      if (zip.length) F.zip(zip.length === 1 ? zip[0][0] : counted(zip.length), zip);
      this.say(!where ? `${how} to your downloads, as a zip` : list.length === 1 ? `${how} to ${where}` : `${how} ${counted(list.length)} to ${F.name}, a folder each`, 4000); return true;
    } catch (err) { return this.ideas.unsaved(err); } finally { this.engine.hold(false); }
  }
}
