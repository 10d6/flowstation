import test from "node:test";
import assert from "node:assert/strict";
import { IdeaList, pageOf } from "../web/js/idea-list.js";
import { Scratch } from "../web/js/scratch.js";
import { History } from "../web/js/history.js";

const make = () => {
  const history = new History(), put = [], scratch = new Scratch({ history, put: (i) => put.push(i.id), drop: () => {} }), at = (id, created) => ({ id, name: id, created, sound: { name: "A", patch: { a: 1 } } }), touched = [];
  scratch.load([at("new", 30), at("old", 10)]); const ideas = { history, list: [at("file", 20), { ...at("loop", 25), piece: true }], touch: (i, what) => touched.push([i.id, what]), remove(i) { this.list = this.list.filter((x) => x !== i); } };
  return { history, put, touched, scratch, ideas, l: new IdeaList(scratch, ideas) };
};
test("all of them, newest first, wherever they're kept; looped ones are projects", () => { const { l } = make(); assert.deepEqual(l.all.map((i) => i.id), ["new", "file", "old"]); });
test("lately is since the app was opened, whatever session it was in", () => {
  const { l, scratch } = make(), play = () => scratch.take({ start: 0, end: 1, before: [], sound: { name: "A", patch: {} }, events: [[0, [0x90, 60, 80]], [0.5, [0x80, 60, 0]]] }); assert.deepEqual(l.lately(3), []);
  const a = play(); scratch.begin(); const b = play(); assert.deepEqual(l.lately(3), [b, a]); const c = play(), d = play(); assert.deepEqual(l.lately(3), [d, c, b]); assert.equal(l.all.length, 7);
});
test("another instrument is stored, and undone", () => {
  const { l, history, put, touched } = make(), i = l.all[0], B = { name: "B", patch: { b: 1 } }, was = i.sound; l.revoice(i, B); assert.equal(i.sound, B); assert.deepEqual(put, ["new"]); history.undo(); assert.equal(i.sound, was); history.redo(); assert.equal(i.sound, B);
  l.revoice(l.all[1], B); assert.equal(l.all[1].sound, B); assert.deepEqual(touched, [["file", "the instrument"]]);
});
test("renamed and removed where it's from", () => {
  const { l, touched } = make(); assert.equal(l.rename(l.all[0], " Hook "), true); assert.equal(l.all[0].name, "Hook"); assert.equal(l.rename(l.all[1], "  "), false); l.rename(l.all[1], "Tune"); assert.deepEqual(touched, [["file", "the name"]]);
  l.remove([l.all[1]]); l.remove([l.all[0]]); assert.deepEqual(l.all.map((i) => i.id), ["old"]);
});
test("several are removed at once, wherever they're from, and come back in one go", () => {
  const { l, history, ideas } = make(); ideas.remove = function (i) { const was = this.list; this.list = was.filter((x) => x !== i); history.push({ what: "one", back: () => { this.list = was; }, again: () => { this.list = this.list.filter((x) => x !== i); } }); };
  l.remove(l.all); assert.equal(l.all.length, 0); assert.equal(history.undo().what, "removing 3 ideas"); assert.deepEqual(l.all.map((i) => i.id), ["new", "file", "old"]); assert.equal(history.undo(), null); history.redo(); assert.equal(l.all.length, 0);
});
test("pages", () => {
  assert.deepEqual(pageOf(47, 0, 20), { page: 0, pages: 3, from: 0, to: 20 }); assert.deepEqual(pageOf(47, 2, 20), { page: 2, pages: 3, from: 40, to: 47 });
  assert.deepEqual(pageOf(40, 2, 20), { page: 1, pages: 2, from: 20, to: 40 }, "the last one on a page was removed"); assert.deepEqual(pageOf(0, 3, 20), { page: 0, pages: 1, from: 0, to: 0 });
});
