import test from "node:test";
import assert from "node:assert/strict";
import { Detail } from "../web/js/detail.js";
const make = (o) => { const seen = []; const d = new Detail((l) => seen.push(l), o); return { d, seen }; };
const run = (d, secs, gap, gpu) => { for (let t = 0; t < secs * 1000; t += gap) d.frame(gap, 16.7, gpu); };

test("with time to spare it works up to ultra", () => { const { d, seen } = make(); run(d, 20, 16.7, 1); assert.deepEqual(seen, [1, 2, 3]); });
test("a busy graphics card stays where it is", () => { const { d } = make(); run(d, 30, 16.7, 6); assert.equal(d.level, 1); });
test("late frames bring it down, and it doesn't try that level again", () => {
  const { d } = make({ start: 3 }); run(d, 5, 33, 30); assert.ok(d.level < 3); const at = d.top;
  run(d, 60, 16.7, 1); assert.equal(d.level, at);
});
test("a dropout brings it down a level", () => { const { d } = make({ start: 2 }); d.dropout(); assert.equal(d.level, 1); run(d, 30, 16.7, 1); assert.equal(d.level, 1); });
test("one long frame is nothing", () => { const { d } = make({ start: 2 }); run(d, 2, 16.7, 6); d.frame(200, 16.7, 6); run(d, 5, 16.7, 6); assert.equal(d.level, 2); });
test("a level chosen by hand stays", () => { const { d } = make({ choice: "ultra" }); run(d, 20, 60, 50); d.dropout(); assert.equal(d.level, 3); });
