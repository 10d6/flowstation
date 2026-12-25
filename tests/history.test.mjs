import test from "node:test";
import assert from "node:assert/strict";
import { History } from "../web/js/history.js";

test("back and forward, sharing what was played", () => {
  let t = 0; const h = new History(() => t), ev = [[0, [0x90, 60, 80]]], i = { id: "a", name: "One", events: ev, from: 0, to: 4, saved: 5 }; h.settle(i);
  assert.equal(h.note(i, "nothing"), false);
  i.layers = [{ name: "L", events: ev }]; h.note(i, "a new track"); i.layers[0].name = "Bass"; h.note(i, "the name"); i.layers.splice(0, 1); h.note(i, "deleting a track");
  assert.equal(h.undo().what, "deleting a track"); assert.equal(i.layers[0].name, "Bass"); assert.equal(i.layers[0].events, ev);
  h.undo(); assert.equal(i.layers[0].name, "L"); h.undo(); assert.equal(i.layers, undefined); assert.equal(h.undo(), null);
  h.redo(); h.redo(); assert.equal(i.layers[0].name, "Bass"); assert.equal(i.saved, 5);
  i.name = "Two"; h.note(i, "the name"); assert.equal(h.redo(), null, "a new step is the end of what was undone");
});
test("a slider moving is one step, and it never grows without end", () => {
  let t = 0; const h = new History(() => t), i = { name: "x", quant: [{ amount: 100 }], events: [] }; h.settle(i);
  for (const a of [90, 80, 70]) { t += 100; i.quant = [{ amount: a }]; h.note(i, "quantizing", "q"); } t += 5000; i.quant = [{ amount: 10 }]; h.note(i, "quantizing", "q");
  h.undo(); assert.equal(i.quant[0].amount, 70); h.undo(); assert.equal(i.quant[0].amount, 100);
  for (let k = 0; k < 300; k++) { i.name = `n${k}`; h.note(i); } assert.equal(h.past.length, 100);
});
