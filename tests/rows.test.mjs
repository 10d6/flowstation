import test from "node:test";
import assert from "node:assert/strict";
import { noteName, rowsOf, shared } from "../web/js/rows.js";
const thin = (r) => [...r].flatMap((x, n) => (x > 0 && x < 1 ? [n] : []));

test("a wide gap between parts is squeezed, with a full row either side", () => {
  const r = rowsOf([[67, 77], [41, 48]]); assert.deepEqual([thin(r)[0], thin(r).at(-1)], [50, 65]); assert.equal(r[49], 1); assert.equal(r[66], 1); assert.equal(r[40], 1); assert.equal(r[78], 1);
});
test("a fifth isn't, a leap inside a part never is, and it can be turned down or off", () => {
  assert.deepEqual(thin(rowsOf([[40, 50], [57, 70]])), []); assert.deepEqual(thin(rowsOf([[40, 50], [58, 70]])), [52, 53, 54, 55, 56]);
  assert.deepEqual(thin(rowsOf([[40, 80]])), []); assert.deepEqual(thin(rowsOf([[40, 80], [45, 47]])), [], "a part inside another's reach leaves no gap");
  assert.deepEqual(thin(rowsOf([[40, 50], [60, 70]], 12)), []); assert.equal(thin(rowsOf([[40, 50], [63, 70]], 12)).length, 10); assert.deepEqual(thin(rowsOf([[30, 40], [80, 90]], 0)), []);
});
test("a few notes still have room, at the ends of the keyboard too", () => { for (const r of [rowsOf([]), rowsOf([[60, 62]])]) assert.ok(r.reduce((a, b) => a + b) >= 24); assert.equal(rowsOf([[0, 127]]).length, 128); assert.deepEqual([60, 61, 21].map(noteName), ["C4", "D♭4", "A0"]); });
test("where parts share a note, and only there", () => {
  const n = (n, from, to, part) => ({ n, from, to, part });
  assert.deepEqual(shared([n(60, 0, 2, 0), n(60, 1, 3, 1), n(62, 0, 2, 1), n(64, 0, 1, 0), n(64, 1, 2, 1)]), [{ n: 60, from: 1, to: 2, parts: [0, 1] }]);
  assert.deepEqual(shared([n(60, 0, 2, 0), n(60, 1, 3, 0)]), [], "one part with itself"); assert.deepEqual(shared([n(60, 0, 4, 0), n(60, 0, 4, 1), n(60, 1, 2, 2)]).map((x) => [x.from, x.to, x.parts.length]), [[0, 1, 2], [1, 2, 3], [2, 4, 2]]);
});
