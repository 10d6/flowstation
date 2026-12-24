import test from "node:test";
import assert from "node:assert/strict";
import { Sleep, FALL } from "../web/js/sleep.js";

test("it sleeps after a while alone, slowing first", () => {
  const s = new Sleep(300, 0);
  assert.equal(s.tick(299), false); assert.equal(s.speed(299), 1);
  assert.equal(s.tick(300), true); assert.equal(s.tick(301), false, "said once");
  let last = 1; for (let t = 300; t <= 300 + FALL; t += 0.05) { const v = s.speed(t); assert.ok(v <= last + 1e-9 && last - v < 0.02); last = v; }
  assert.equal(s.still(300 + FALL - 0.1), false); assert.equal(s.still(300 + FALL), true); assert.equal(s.speed(400), 0);
});
test("anything wakes it at once, and the wait starts again", () => {
  const s = new Sleep(60, 0); s.tick(60); assert.equal(s.stir(500), true); assert.equal(s.speed(500), 1); assert.equal(s.still(500), false);
  assert.equal(s.stir(501), false); assert.equal(s.tick(560), false); assert.equal(s.tick(561), true);
});
test("it stays awake while something plays back, and when told never to sleep", () => {
  const s = new Sleep(60, 0); for (let t = 0; t < 600; t++) assert.equal(s.tick(t, true), false); assert.equal(s.tick(650), false); assert.equal(s.tick(660), true);
  assert.equal(new Sleep(0).tick(1e6), false);
});
