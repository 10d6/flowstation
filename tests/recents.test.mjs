import test from "node:test";
import assert from "node:assert/strict";
import { MOST, byUse, day, use } from "../web/js/recents.js";

const ids = (l) => l.map((p) => p.id).join("");

test("the last used come first, whether opened, saved or made", () => {
  const list = [{ id: "a", created: 10, saved: 0 }, { id: "b", created: 20, saved: 90 }, { id: "c", created: 30, saved: 0 }];
  assert.equal(ids(byUse(list, {})), "bca");
  assert.equal(ids(byUse(list, { a: 100 })), "abc");
  assert.equal(ids(byUse(list, { a: 100 }, 2)), "ab");
  assert.equal(ids(list), "abc", "the list itself stays as it was");
});

test("only the last few are remembered, and forgetting one never moves it up", () => {
  const list = Array.from({ length: 30 }, (_, k) => ({ id: `p${k}`, created: k, saved: 0 }));
  let used = {}; for (const [k, p] of list.entries()) used = use(used, p.id, 1000 + k);
  assert.equal(Object.keys(used).length, MOST);
  assert.deepEqual(byUse(list, used).map((p) => p.id), [...list].reverse().map((p) => p.id));
  used = use(used, "p3", 5000); assert.equal(byUse(list, used)[0].id, "p3"); assert.equal(Object.keys(used).length, MOST);
});

test("days are named as people say them", () => {
  const at = (...d) => new Date(...d).getTime(), now = at(2027, 0, 1, 0, 30);
  assert.equal(day(at(2027, 0, 1, 0, 5), now), "Today");
  assert.equal(day(at(2026, 11, 31, 23, 50), now), "Yesterday");
  assert.equal(day(at(2026, 11, 29), now), "Dec 29, 2026");
  assert.equal(day(at(2027, 0, 1), at(2027, 2, 1)), "Jan 1");
});
