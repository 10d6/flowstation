import test from "node:test";
import assert from "node:assert/strict";
import { Scratch, dayName, fullDate, nameFor, spotIn } from "../web/js/scratch.js";
import { History } from "../web/js/history.js";
import { Tracker } from "../web/js/phrases.js";
const DAY = 86400000, at = (d, hh = 15, m = 45) => new Date(2026, 11, d, hh, m).getTime(), sound = { name: "Yamaha C5", patch: {} };
const phrase = (t = 10) => ({ start: t, end: t + 1, before: [], events: [[t, [0x90, 60, 80]], [t + 1, [0x80, 60, 0]]], sound });
function make(t = at(28)) { const kept = new Map(), h = new History(); let now = t; const s = new Scratch({ put: (i) => kept.set(i.id, i), drop: (id) => kept.delete(id), history: h, now: () => now }); return { s, h, kept, go: (x) => { now = x; } }; }
// Another opening of the app, with what was stored.
const again = (o, t) => { const n = make(t); n.s.load([...o.kept.values()]); for (const [k, v] of o.kept) n.kept.set(k, v); return n; };

test("names: the instrument, the date, the time, and a number if there's one already", () => {
  assert.equal(nameFor("Yamaha C5", new Date(at(28))), "Yamaha C5 12/28 3:45pm"); assert.equal(nameFor("Felt", new Date(2026, 0, 3, 0, 5)), "Felt 1/3 12:05am"); assert.equal(nameFor("Felt", new Date(2026, 0, 3, 12, 0)), "Felt 1/3 12:00pm");
  const { s } = make(); assert.deepEqual([1, 2, 3].map(() => s.take(phrase()).name), ["Yamaha C5 12/28 3:45pm", "Yamaha C5 12/28 3:45pm 2", "Yamaha C5 12/28 3:45pm 3"]); assert.equal(s.take(phrase(), { ago: 120 }).name, "Yamaha C5 12/28 3:43pm", "by when it began"); assert.equal(dayName(at(28)), "Dec 28, 3:45pm"); assert.equal(fullDate(at(28)), "Monday, December 28, 2026, 3:45pm");
});
test("each phrase is stored once, by itself, as it ends", () => {
  const { s, kept } = make(), a = s.take(phrase(10)), b = s.take(phrase(20)); assert.equal(kept.size, 2); assert.equal(b.events.length, 2, "without what came before it"); assert.equal(b.from, 0); assert.equal(b.to, 1); assert.equal(s.list[0], b); assert.equal(a.session, b.session);
});
test("sessions: newest first, with the piece that was open, and none that's empty", () => {
  const { s, go } = make(at(28, 9)); s.take(phrase()); s.begin({ id: "w1", name: "Piece 1" }); s.begin({ id: "w2", name: "Piece 2" }); go(at(28, 10)); s.take(phrase()); go(at(28, 11)); const last = s.take(phrase()); s.begin(); go(at(28, 12)); s.take(phrase());
  assert.deepEqual(s.sessions.map((x) => [x.piece?.name, x.ideas.length]), [[undefined, 1], ["Piece 2", 2], [undefined, 1]]); assert.equal(s.sessions[1].ideas[0], last, "newest first inside it too");
});
test("removing is at once, for one or many, and undone in one go", () => {
  const { s, h, kept } = make(), l = [1, 2, 3].map(() => s.take(phrase())); assert.equal(s.remove([l[0], l[2]]), 2); assert.deepEqual(s.list, [l[1]]); assert.equal(kept.size, 1); h.undo(); assert.equal(s.list.length, 3); assert.equal(kept.size, 3); h.redo(); assert.equal(kept.size, 1); assert.equal(s.remove([l[0]]), 0);
  s.rename(l[1], " Hook "); assert.equal(l[1].name, "Hook"); assert.equal(l[1].used, true); h.undo(); assert.equal(l[1].name, "Yamaha C5 12/28 3:45pm 2"); assert.equal(l[1].used, undefined); assert.equal(s.rename(l[1], "  "), false);
});
test("a session would go if it's unused, over a day old, and the app was played more than once since", () => {
  let o = make(at(1)); const a = o.s.take(phrase()), due = (x) => x.s.due(x.s.sessions.find((q) => q.ideas.some((i) => i.id === a.id)));
  o.go(at(20)); assert.equal(due(o), false, "it's this one"); o = again(o, at(2, 16)); o.s.take(phrase()); assert.equal(due(o), false, "played once since"); o = again(o, at(2, 18)); assert.equal(due(o), false, "opened, but not played"); o.s.take(phrase()); assert.equal(due(o), true);
  const early = again(make(at(1)), at(1)); assert.equal(early.s.sessions.length, 0); let q = make(at(1)); const b = q.s.take(phrase()); for (const hh of [16, 17, 18]) { q = again(q, at(1, hh)); q.s.take(phrase()); } const of = () => q.s.sessions.find((x) => x.ideas.some((i) => i.id === b.id)); assert.equal(q.s.due(of()), false, "not a day old yet"); q.go(at(2, 16)); assert.equal(q.s.due(of()), true); q.s.use(q.s.list.find((i) => i.id === b.id)); assert.equal(q.s.due(of()), false, "used");
});
test("where it was played is found again after the piece has moved along", () => { const i = { spot: { piece: "w", at: 4, moved: 0, beats: [0, 1] } }; assert.equal(spotIn(i, { id: "w" }).at, 4); assert.equal(spotIn(i, { id: "w", moved: 8 }).at, 12); assert.equal(spotIn(i, { id: "x" }), null); assert.equal(spotIn({}, null), null); });
test("a loop that comes round begins another phrase, with a note struck just before it", () => {
  const t = new Tracker(), got = []; t.sound = sound; t.onEnd = (p) => got.push(p); const on = (at, n) => t.midi(at, [0x90, n, 80]), off = (at, n) => t.midi(at, [0x80, n, 0]);
  on(1, 60); off(1.5, 60); on(2, 62); on(3.95, 64); t.split(4); assert.equal(got.length, 1); assert.deepEqual(got[0].events.filter(([, b]) => b[0] === 0x90).map(([, b]) => b[1]), [60, 62]); assert.equal(t.current.start, 3.95); off(4.2, 62); off(4.4, 64); on(5, 65); off(5.2, 65); t.tick(9); assert.equal(got.length, 2); assert.deepEqual(got[1].events.filter(([, b]) => b[0] === 0x90).map(([, b]) => b[1]), [64, 65]);
  on(10, 60); t.split(10.05); assert.equal(got.length, 2, "only just begun: it's all of what's next"); off(10.4, 60); t.split(12); assert.equal(got.length, 3); assert.equal(t.current, null);
});
