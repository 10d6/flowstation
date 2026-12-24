import test from "node:test";
import assert from "node:assert/strict";
import { Detail } from "../web/js/detail.js";
const make = (o) => { const seen = []; const d = new Detail((l) => seen.push(l), o); return { d, seen }; };
const run = (d, secs, gap, gpu) => { for (let t = 0; t < secs * 1000; t += gap) d.frame(gap, 16.7, gpu); };

test("with time to spare it works up to ultra", () => { const { d, seen } = make(); run(d, 20, 16.7, 1); assert.deepEqual(seen, [1, 2, 3]); });
test("a busy graphics card stays where it is", () => { const { d } = make(); run(d, 30, 16.7, 15); assert.equal(d.level, 1); });
test("too much for every refresh is painted steadily at every other", () => {
  const { d } = make({ choice: "ultra" }); run(d, 4, 22, 20); assert.equal(d.skip, 2); run(d, 30, 33.4, 20); assert.equal(d.skip, 2); assert.equal(d.level, 3);
});
test("thirty frames a second is enough for Auto", () => { const { d } = make({ start: 3 }); run(d, 60, 33.4, 24); assert.equal(d.level, 3); assert.equal(d.skip, 2); });
test("a passing busy moment is forgiven once", () => {
  const { d } = make({ start: 3 }); run(d, 4, 25, 5); assert.equal(d.skip, 2); run(d, 4, 33.4, 5); assert.equal(d.skip, 1); run(d, 4, 25, 5); run(d, 30, 33.4, 5); assert.equal(d.skip, 2);
});
test("late frames bring it down, and it doesn't try that level again", () => {
  const { d } = make({ start: 3 }); run(d, 5, 60, 55); assert.ok(d.level < 3); const at = d.top;
  run(d, 200, 16.7, 1); assert.equal(d.level, at);
});
test("a dropout brings it down a level", () => { const { d } = make({ start: 2 }); d.dropout(); assert.equal(d.level, 1); run(d, 30, 16.7, 1); assert.equal(d.level, 1); });
test("after a good while without one it tries again, once", () => {
  const { d } = make({ start: 2 }); d.dropout(); run(d, 100, 16.7, 1); assert.equal(d.level, 2); d.dropout(); run(d, 300, 16.7, 1); assert.equal(d.level, 1);
});
test("one long frame is nothing", () => { const { d } = make({ start: 2 }); run(d, 2, 16.7, 15); d.frame(200, 16.7, 15); run(d, 5, 16.7, 15); assert.equal(d.level, 2); });
test("a level chosen by hand stays", () => { const { d } = make({ choice: "ultra" }); run(d, 20, 60, 50); d.dropout(); assert.equal(d.level, 3); });
