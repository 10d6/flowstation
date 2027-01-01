import test from "node:test";
import assert from "node:assert/strict";
import { find, presetsOf, same, synthFrom, synthOf } from "../web/js/instruments.js";

const P = (synth, id, name, category) => ({ id, category, patch: { synth, name, params: { [id]: 1 } } });
const piano = synthFrom({ id: "piano", name: "Piano", presets: [P("piano", "arp", "Arp"), P("piano", "felt-mute", "Felt Mute"), P("piano", "init", "Init"), P("piano", "steinway-d", "Steinway D")] });
const horn = synthFrom({ id: "horn", name: "French Horn", presets: [P("horn", "echo", "Echo Horn", "Hand"), P("horn", "close", "Close", "Solo"), P("horn", "init", "Init", "Solo")] });
const names = (l) => l.map((p) => p.sound.name);

test("the piano's are in order, pianos first, and every one's there once", () => {
  assert.deepEqual(piano.groups.map((g) => [g.name, names(g.presets)]), [["Pianos and rooms", ["Yamaha C5", "Steinway D", "Felt Mute"]], ["Stranger", ["Arp"]]]); assert.equal(presetsOf(piano).length, 4);
});
test("another synth's are by their own groups, and as it is it has its own name", () => {
  assert.deepEqual(horn.groups.map((g) => [g.name, names(g.presets)]), [["Solo", ["French Horn", "Close"]], ["Hand", ["Echo Horn"]]]);
  assert.deepEqual(synthFrom({ id: "x", name: "X", presets: [P("x", "a", "A")] }).groups.map((g) => g.name), ["Presets"]);
});
test("a sound knows its synth, and one from before is a piano's", () => {
  const all = [piano, horn]; assert.equal(synthOf(all, presetsOf(horn)[0].sound), horn); assert.equal(synthOf(all, { name: "Old", patch: {} }), piano); assert.equal(synthOf(all, { name: "?", patch: { synth: "gone" } }), null);
  assert.ok(same({ name: "a", patch: { x: 1 } }, { name: "b", patch: { x: 1 } })); assert.ok(!same(null, null));
});
test("found by any words of its name, its group or its synth", () => {
  const all = [piano, horn], got = (q) => find(all, q).map((g) => [g.name, names(g.presets)]);
  assert.deepEqual(got("steinway"), [["Piano", ["Steinway D"]]]); assert.deepEqual(got("horn solo"), [["French Horn", ["French Horn", "Close"]]]); assert.deepEqual(got("  ECHO "), [["French Horn", ["Echo Horn"]]]); assert.deepEqual(got("zither"), []);
});
