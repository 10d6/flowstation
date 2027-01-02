import test from "node:test";
import assert from "node:assert/strict";
import { OwnPresets } from "../web/js/own-presets.js";
import { History } from "../web/js/history.js";
import { find, presetsOf, synthFrom } from "../web/js/instruments.js";

const make = () => { const kept = new Map(), history = new History(); let t = 100; return { kept, history, o: new OwnPresets({ put: (p) => kept.set(p.id, p), drop: (id) => kept.delete(id), history, changed: () => {}, now: () => t++ }) }; };
const patch = { synth: "horn", name: "Heroic", params: { a: 1 } };

test("saved as another, with a name of its own", () => {
  const { o, kept } = make(), a = o.save({ synth: "horn", name: "Heroic", patch, taken: ["Heroic"] }); assert.equal(a.name, "Heroic 2"); assert.equal(a.patch.name, "Heroic 2"); assert.equal(patch.name, "Heroic"); assert.equal(kept.size, 1);
  assert.equal(o.save({ synth: "horn", name: " heroic 2 ", patch }).name, "heroic 2 2"); assert.equal(o.save({ synth: "flute", name: "Heroic 2", patch }).name, "Heroic 2"); assert.equal(o.save({ synth: "horn", name: " ", patch }).name, "My preset"); assert.equal(o.of("horn").length, 3);
});
test("saved over, what was on it before keeps what it had", () => {
  const { o, kept } = make(), a = o.save({ synth: "horn", name: "Mine", patch }), used = a.patch, b = o.save({ synth: "horn", name: "Mine", patch: { ...patch, params: { a: 2 } }, over: a });
  assert.equal(b.id, a.id); assert.equal(b.name, "Mine"); assert.deepEqual(used.params, { a: 1 }); assert.deepEqual(kept.get(a.id).patch.params, { a: 2 }); assert.equal(o.list.length, 1); assert.equal(o.save({ synth: "horn", name: "Other", patch, over: b }).name, "Other"); assert.equal(o.list.length, 1);
});
test("deleted, and brought back where it was", () => {
  const { o, kept, history } = make(), [a, b, c] = ["A", "B", "C"].map((name) => o.save({ synth: "horn", name, patch })); o.remove(b); assert.deepEqual(o.list, [a, c]); assert.equal(kept.has(b.id), false); history.undo(); assert.deepEqual(o.list, [a, b, c]); assert.ok(kept.has(b.id)); history.redo(); assert.deepEqual(o.list, [a, c]);
});
test("they're the first group of their synth, and found with the rest", () => {
  const { o } = make(), p = o.save({ synth: "horn", name: "Foggy", patch }), s = synthFrom({ id: "horn", name: "Horn", presets: [{ id: "horn/init", patch: { name: "Init" } }] }, o.of("horn")); assert.deepEqual(s.groups.map((g) => g.name), ["Yours", "Presets"]); assert.deepEqual(presetsOf(s)[0], { id: p.id, own: p, sound: { name: "Foggy", patch: p.patch } }); assert.equal(find([s], "fog")[0].presets.length, 1);
  assert.deepEqual(synthFrom({ id: "horn", name: "Horn", presets: [{ id: "horn/init", patch: { name: "Init" } }] }).groups.map((g) => g.name), ["Presets"]);
});
