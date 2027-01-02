import test from "node:test";
import assert from "node:assert/strict";
import * as T from "../web/js/timeline.js";
import { loopOf, piecesOf } from "../web/js/loop.js";
import { wholePart, addTake, settle, Catcher } from "./looped.mjs";
import { givenTempo } from "../web/js/tempo.js";
import { History } from "../web/js/history.js";

const on = (n, v = 80) => [0x90, n, v], off = (n) => [0x80, n, 64], sound = { name: "Felt", patch: { a: 1 } };
const near = (a, b, e = 0.002, m = "") => assert.ok(Math.abs(a - b) <= e, `${m} ${a} is ${b}`);
// An idea whose beats fell at `when` (seconds), with a note on each beat given.
function idea(when, beats, { note = 72, half = 0.5 } = {}) {
  const at = (q) => { const k = Math.min(when.length - 2, Math.floor(q)); return when[k] + (q - k) * (when[k + 1] - when[k]); };
  const events = beats.flatMap((b) => [[at(b), on(note)], [at(b + half), off(note)]]).sort((a, b) => a[0] - b[0]), i = { name: "Idea", events, before: [], from: events[0][0], to: events.at(-1)[0], length: events.at(-1)[0], sound, meter: 4, given: when, onBar: true };
  return { i, tempo: givenTempo(when, i.from, i.to, 1, 4) };
}
const even = (bpm, n = 40, zero = 1) => Array.from({ length: n }, (_, k) => zero + (k * 60) / bpm);
const item = (x) => T.itemOf([T.versionOf(x.i, x.i, x.tempo)]);
const strikes = (p, i) => { const c = T.clipOf(i, p); return c.events.filter(([, b]) => (b[0] & 0xf0) === 0x90).map(([t]) => c.start + t); };
const bent = [1, 1.6, 2.25, 2.95, 3.7, 4.5, 5.3, 6.05, 6.75, 7.4];   // slows down, and picks up again

const P = (...a) => Object.assign(T.newPiece("P", ...a)), free = (...a) => Object.assign(P(...a), { steady: false }), used = (p) => p.parts.filter((x) => T.onTrack(p, x.id).length).length, all = [0, 1, 2, 3, 4, 5, 6, 7];
const plays = (l, name) => ({ ...l, i: { ...l.i, sound: { name, patch: { name } } } });

test("the first idea sets one steady tempo, and its instrument is the track's", () => {
  const p = P(), a = idea(bent, all), r = T.place(p, item(a), 0); assert.equal(p.parts.length, 4); assert.equal(r.first, true); assert.equal(r.part, p.parts[0]); assert.equal(p.tempo, Math.round(a.tempo.bpm));
  strikes(p, r.item).forEach((t, k) => near(t, (k * 60) / p.tempo)); assert.deepEqual(p.parts.map((x) => T.nameOf(p, x)), ["Track 1", "Track 2", "Track 3", "Track 4"]);
});
test("following its timing instead, it's heard just as it was played", () => {
  const p = free(), a = idea(bent, all), b = idea(even(100), [0, 1, 1.6, 2, 3], { note: 40 }), A = T.place(p, item(a), 0).item, B = T.place(p, item(b), 0).item; strikes(p, A).forEach((t, k) => near(t, bent[k] - 1));
  const s = strikes(p, B); near(s[1], bent[1] - 1); near(s[2], bent[1] + 0.6 * (bent[2] - bent[1]) - 1, 0.002, "leaning between beats as it did:");
  const was = strikes(p, B); T.takeAway(p, A.id); assert.deepEqual(strikes(p, B), was, "taking off the one that's followed changes nothing"); assert.ok(T.conduct(p, B.id)); near(strikes(p, B)[1], 0.6); p.aside.push(A); T.bringBack(p, A.id, 0); assert.ok(T.conducts(p, B) && !T.conducts(p, A));
});
test("a tempo can be typed, and everything goes with it", () => {
  const p = P(60), loose = idea(even(120), [0, 2, 4]), i = T.itemOf([T.versionOf(loose.i, loose.i, null)]); assert.equal(T.place(p, i, 4).first, false); assert.deepEqual(strikes(p, i).map((t) => Math.round(t * 100) / 100), [4, 5, 6], "no clear beat: the metronome's tempo, sounding as it was played"); assert.equal(T.conduct(p, i.id), false);
  const a = T.place(p, item(idea(even(90), all)), 0); assert.equal(a.first, true); assert.equal(p.tempo, 90); let s = strikes(p, i); near(s[1] - s[0], 1, 0.002, "it still does, once another sets the tempo:");
  T.setTempo(p, 180); near(strikes(p, a.item)[1], 60 / 180); s = strikes(p, i); near(s[1] - s[0], 0.5, 0.002, "typed, it goes along:"); T.setTempo(p, 5); assert.equal(p.tempo, 20); assert.equal(T.setTempo(p, NaN), false);
  const q = P(); T.setTempo(q, 120); const r = T.place(q, item(idea(even(100), all)), 0); assert.equal(r.first, false); assert.equal(q.tempo, 120, "what was typed first stays");
});
test("something before bar 1 becomes bar 1", () => {
  const p = P(), a = T.place(p, item(idea(even(90), all)), 0).item; p.region = { from: 0, to: 8, on: true }; assert.equal(T.begin(p), 0);
  const b = T.place(p, item(idea(even(90), [0, 1, 2])), -5).item; assert.equal(T.begin(p), 8); assert.equal(p.moved, 8); assert.deepEqual([a.at, b.at, p.region.from, p.region.to, p.conductor.at], [8, 3, 8, 16, 8]); assert.equal(T.begin(p), 0);
  T.takeAway(p, b.id); assert.equal(T.begin(p), 0); assert.equal(a.at, 8, "its space stays when it's taken off");
  const q = P(), early = item(idea(even(90), all)), v = early.versions[0]; v.from -= 0.1; v.events = v.events.map(([t, b], k) => [k ? t : t - 0.1, b]); T.place(q, early, 0); assert.ok(T.extent(q)[0] < 0); assert.equal(T.begin(q), 0, "a first note that's a little early is still bar 1's"); assert.deepEqual([0, 1].map(T.barName), ["1", "2"]);
});
test("read at half the speed, it's counted again; at another tempo it isn't", () => {
  const p = P(); T.place(p, item(idea(even(90), all)), 0);
  const half = T.place(p, item(idea(even(45), [0, 1, 2, 3], { note: 40 })), 0); assert.equal(half.times, 2); near(strikes(p, half.item)[1], 60 / 45); const other = idea(even(60), [0, 1]);
  assert.equal(T.matched(T.versionOf(other.i, other.i, other.tempo), p), 1); assert.ok(T.recount(p, half.item.id, 0.5)); near(strikes(p, half.item)[1], 60 / 90); T.recount(p, half.item.id, 0.5); assert.equal(T.recount(p, half.item.id, 0.5), false);
});
test("Add uses the chosen track, or the first empty one, and never covers anything", () => {
  const p = P(), put = (at, how) => T.place(p, item(idea(even(90), [0, 1, 2, 3])), at, how), [a, b, c, d] = p.parts.map((x) => x.id); assert.equal(put(0).part.id, a); assert.equal(put(0).part.id, b, "the first empty one"); assert.equal(put(8, { part: a }).part.id, a, "the chosen one, where there's room"); assert.equal(put(8, { part: a }).part.id, c, "or else the first empty one");
  assert.equal(put(0, { part: d }).part.id, d); assert.equal(put(40), null, "none is empty, and none was chosen"); assert.equal(put(0, { part: a }), null); assert.equal(p.placed.length, 5); const n = item(idea(even(90), [0, 1])); p.aside.push(n); assert.equal(T.bringBack(p, n.id, 0), null); assert.equal(p.aside.length, 1, "it isn't lost"); assert.equal(T.bringBack(p, n.id, 40, { part: b }).part.id, b); assert.equal(p.aside.length, 0);
});
const all2 = (p, i) => { const c = T.clipOf(i, p); return c.events.map(([t, b]) => [Math.round((c.start + t) * 1000) / 1000, b[0] & 0xf0, b[1], b[2]]); };
test("dropped on top of another they become one, with every note where it was", () => {
  const p = P(), [t, u] = p.parts.map((x) => x.id), a = item(idea(even(90), [0, 1, 2, 3])), b = item(idea(even(120), [0, 1, 2], { note: 74 })), alone = P(); T.setTempo(alone, 90); T.place(alone, b, 1); const B = strikes(alone, b); T.place(p, a, 0); const A = strikes(p, a);
  const r = T.place(p, item(idea(even(120), [0, 1, 2], { note: 74 })), 1, { part: t, drop: true }); assert.equal(r.merged, true); assert.equal(r.item, a); assert.equal(p.placed.length, 1); const got = strikes(p, a), want = [...A, ...B].sort((x, y) => x - y); assert.equal(got.length, 7); got.forEach((x, k) => near(x, want[k], 0.003)); assert.ok(T.conducts(p, a)); assert.equal(T.labelOf(a.versions[0]), "Idea + 1 more"); assert.equal(p.tempo, 90);
  // One that begins before what's there; and a loose one, which goes by the piece's tempo.
  const q = P(); T.place(q, item(idea(even(90), [0, 1, 2, 3])), 8); const loose = idea(even(90), [0, 1, 2, 3], { note: 50 }); T.place(q, T.itemOf([T.versionOf(loose.i, loose.i, null)]), 6, { part: q.parts[0].id, drop: true }); assert.equal(q.placed.length, 1); strikes(q, q.placed[0]).sort((x, y) => x - y).forEach((x, k) => near(x, ([6, 7, 8, 8, 9, 9, 10, 11][k] * 60) / 90, 0.003)); near(T.extent(q)[0], 6, 0.01);
  T.setTempo(q, 180); near(strikes(q, q.placed[0])[0], 2, 0.003, "and go on following it:");
  // Over two at once; moved by hand onto something; and only beside it.
  const z = P(), [m, n] = z.parts.map((x) => x.id), one = (at, part) => T.place(z, item(idea(even(90), [0, 1, 2, 3])), at, { part, drop: true }); one(0, m); one(6, m); assert.equal(one(3, m).merged, true); assert.equal(z.placed.length, 1); assert.equal(strikes(z, z.placed[0]).length, 12); const w = one(0, n).item; one(4, n); assert.equal(z.placed.length, 3, "end to end, they stay two"); assert.equal(T.move(z, w.id, 0, { part: m }).merged, true); assert.equal(T.move(z, z.placed[0].id, 30).merged, false);
});
test("merged, a key both hold is let go of by the last, and a pedal is down while either has it", () => {
  const p = P(), k = (ev) => { const i = { name: "x", events: ev, before: [], from: 0, to: 4, length: 4, sound }; return T.itemOf([T.versionOf(i, i, null)]); }; T.setTempo(p, 60);
  const a = k([[0, on(60)], [0, [0xb0, 64, 100]], [2, [0xb0, 64, 0]], [4, off(60)]]), b = k([[0, on(60, 50)], [0, [0xb0, 64, 127]], [1, off(60)], [3, [0xb0, 64, 0]]]); T.place(p, a, 0); T.place(p, b, 1, { part: p.parts[0].id, drop: true });
  const e = all2(p, a), keys = e.filter((x) => x[2] === 60 && x[1] !== 0xb0).map((x) => [x[0], x[1]]); assert.deepEqual(keys, [[0, 0x90], [1, 0x80], [1, 0x90], [4, 0x80]]); const pedal = e.filter((x) => x[1] === 0xb0 && x[2] === 64).map((x) => [x[0], x[3]]); assert.deepEqual(pedal, [[0, 100], [1, 127], [4, 0]]);
});
test("an end can be moved, to a note, and what's past it is still there", () => {
  const p = P(), a = T.place(p, item(idea(even(90), all)), 4).item; assert.equal(T.trim(p, a.id, "from", 6.2), true); assert.equal(strikes(p, a).length, 6); near(strikes(p, a)[0], 4, 0.002, "the rest stays where it was:"); T.trim(p, a.id, "to", 9.4); assert.equal(strikes(p, a).length, 4); T.trim(p, a.id, "from", 0); T.trim(p, a.id, "to", 40); assert.equal(strikes(p, a).length, 8); assert.equal(T.trim(p, a.id, "to", 40), false);
  const q = P(60), loose = idea(even(60), all), i = T.itemOf([T.versionOf(loose.i, loose.i, null)]); T.place(q, i, 0); T.trim(q, i.id, "from", 3); near(strikes(q, i)[0], 3, 0.002, "without a beat of its own too:");
});
test("takes from a looped piece can still be gone through, and put on a track of their own", () => {
  const p = P(), a = idea(even(90), [0, 1, 2, 3]), b = idea(even(90), [0, 1, 2]), i = T.itemOf([T.versionOf(a.i, a.i, a.tempo), T.versionOf(b.i, b.i, b.tempo)]); T.place(p, i, 0); assert.equal(strikes(p, i).length, 3); T.pick(p, i.id, 1); assert.equal(strikes(p, i).length, 4); const own = T.layer(p, i.id); assert.equal(own.part, p.parts[1].id); assert.equal(p.placed.length, 2);
});
test("a track has one instrument, whatever its ideas were played on", () => {
  const p = P(), x = plays(idea(even(90), all), "Felt"), y = plays(idea(even(90), [0, 1]), "Grand"), a = T.place(p, item(x), 0), b = T.place(p, item(y), 20, { part: a.part.id }).item; assert.equal(T.clipOf(b, p).sound.name, "Felt"); assert.equal(b.versions[0].sound.name, "Grand", "the idea is as it was");
  const was = T.clipOf(b, p).key; T.setSound(a.part, { name: "Upright", patch: { u: 1 } }); assert.equal(T.clipOf(b, p).sound.name, "Upright"); assert.notEqual(T.clipOf(b, p).key, was); assert.equal(T.nameOf(p, a.part), "Track 1", "its name says nothing of that");
  T.takeAway(p, b.id); T.takeAway(p, a.item.id); assert.equal(T.soundOf(p, a.part).name, "Upright", "picked by hand, it stays"); const c = T.place(p, item(y), 0); assert.equal(c.part, a.part); assert.equal(T.clipOf(c.item, p).sound.name, "Upright");
  assert.equal(T.place(p, item(x), 30, { part: a.part.id }).sound.name, "Upright", "and it says so"); const d = T.place(p, item(y), 0), e = T.place(p, item(y), 0); assert.deepEqual([d, e].map((r) => T.nameOf(p, r.part)), ["Track 2", "Track 3"]);
  d.part.called = "Hook"; assert.equal(T.nameOf(p, d.part), "Hook", "after the idea that was put there"); T.takeAway(p, d.item.id); assert.equal(T.nameOf(p, d.part), "Track 2", "until it's gone"); T.place(p, item(y), 0, { part: d.part.id }); assert.equal(T.nameOf(p, d.part), "Track 2", "and it doesn't come back with something else"); d.part.name = "Bass"; assert.equal(T.nameOf(p, d.part), "Bass"); assert.equal(new Set(p.parts.map((q) => T.colorNumber(p, q.id))).size, 4);
});
test("a piece from before there were four tracks sounds as it did", () => {
  const p = free(), a = T.place(p, item(plays(idea(bent, all), "Felt")), 0).item, b = T.place(p, item(plays(idea(even(90), [0, 1]), "Grand")), 0).item; b.at = -8; p.parts = [{ id: a.part, name: "Melody", volume: 0.5 }]; b.part = a.part; delete p.tempo; const gap = (q) => strikes(q, q.placed[0])[3] - strikes(q, q.placed[1])[0], was = gap(p);
  const q = T.opened(JSON.parse(JSON.stringify(T.fileOf(p)))); assert.equal(q.parts.length, 4); assert.deepEqual(q.placed.map((i) => i.at), [8, 0]); near(gap(q), was); assert.equal(q.steady, false); assert.equal(T.nameOf(q, q.parts[0]), "Melody"); assert.deepEqual(q.placed.map((i) => T.clipOf(i, q).sound.name), ["Felt", "Grand"], "each idea with its own sound, as then");
});
test("solo is louder than silence, but not than mute", () => { const p = { parts: [{ id: 1 }, { id: 2, solo: true }, { id: 3, solo: true, muted: true }] }; assert.deepEqual(p.parts.map((x) => T.audible(p, x)), [false, true, false]); near(T.gainOf({ volume: 0.8 }), 1); assert.equal(T.gainOf({ volume: 0 }), 0); });
test("a track's slider goes evenly from silence to well above as it was played, and old volumes sound as they did", () => {
  const at = (x) => T.dbOf({ volume: T.volumeAt(x) }); near(at(0.8), 0); near(T.volumeAt(0.8), 0.8); near(at(1), 12); near(at(0.5), -18); near(at(0.5) - at(0.4), at(0.2) - at(0.1)); assert.equal(T.gainOf({ volume: T.volumeAt(0) }), 0);
  for (const x of [0, 0.01, 0.3, 0.8, 1]) near(T.sliderOf({ volume: T.volumeAt(x) }), x); assert.equal(T.sliderOf({}), 0.8); for (const v of [0.01, 0.2, 0.5, 1]) { const x = T.sliderOf({ volume: v }); assert.ok(x > 0 && x <= 1); } near(T.gainOf({ volume: 1 }), 1.5625); near(T.gainOf({ volume: 0.4 }), 0.25);
});
test("what's played over it lands where it was played", () => {
  const p = free(), a = idea(bent, all); T.place(p, item(a), 0); const clock = T.clockOf(p), page = 100;
  // Struck on beats 5, 6 and 6.5, as they were heard; its clock begins somewhere else.
  const zero = 90, hits = [5, 6, 6.5].map((q) => page + clock.at(q) - zero), events = hits.flatMap((t) => [[t, on(48)], [t + 0.1, off(48)]]), i = { name: "x", events, before: [], from: hits[0], to: hits[2] + 0.1, length: hits[2] + 0.1, sound };
  const r = T.playedOver(i, { at: 4, beats: [4, 5, 6, 7, 8].map((q) => page + clock.at(q) - zero) }, 4, "Over"), it = T.itemOf([r.version]); T.place(p, it, r.at, { count: false });
  strikes(p, it).forEach((t, k) => near(t, clock.at([5, 6, 6.5][k])));
});
test("a looped piece is the same music on a timeline, takes and all", () => {
  for (const steady of [false, true]) {
    const a = idea(bent, [0, 1, 2, 3, 4, 5, 6, 7]); a.i.steady = steady; a.i.loop = { bars: 2, times: 6 }; a.i.meter = 4; const loop = loopOf(a.i, a.tempo);
    const play = (list) => { const c = new Catcher(loop.take * loop.cycle); for (const [t, n] of list) { c.take(t, on(n)); c.take(t + 0.2, off(n)); } return addTake(a.i, c.cut(), loop, sound); };
    play([[0.4, 50], [1.3, 51], [loop.cycle + 0.4, 52], [loop.cycle + 3, 53]]); settle(a.i); play([[1, 60], [2, 61], [3, 62]]); play([[1, 64], [2, 65], [3.5, 66], [4, 67]]);
    const p = T.fromLooped(a.i, a.tempo); assert.equal(p.parts.length, 4); assert.equal(used(p), 3); assert.deepEqual(p.region, { from: 0, to: 16, on: true }); assert.equal(p.placed.find((i) => i.part === p.parts[2].id).versions.length, 2);
    const notes = (l) => l.filter(([, b]) => (b[0] & 0xf0) === 0x90).map(([t, b]) => [t, b[1]]).sort((x, y) => x[0] - y[0] || x[1] - y[1]), two = { ...loop, times: 2 };
    const was = piecesOf(a.i).slice(0, 2).flatMap((t) => notes(wholePart(t, a.i, two).events)), is = p.placed.filter((i) => i.part !== p.parts[2].id).flatMap((i) => { const c = T.clipOf(i, p); return notes(c.events).map(([t, n]) => [t + c.start, n]); }), sort = (l) => l.sort((x, y) => x[0] - y[0]);
    assert.equal(is.length, was.length); sort(was); sort(is).forEach(([t, n], k) => { assert.equal(n, was[k][1]); near(t, was[k][0], 0.012); });
  }
  const c = idea(even(90), [0, 1, 2]); const p = T.fromLooped({ ...c.i, given: undefined, loop: { seconds: 4, times: 3 } }, null); near(T.clockOf(p).at(p.region.to), 4);
});
test("it's saved and opened as it was, and every change can be undone", () => {
  const p = T.newPiece("P"), h = new History(); h.settle(p); const a = item(idea(bent, [0, 1, 2, 3, 4, 5, 6, 7])); T.place(p, a, 0); h.note(p, "adding"); T.move(p, a.id, 4); h.note(p, "moving");
  const q = T.opened(JSON.parse(JSON.stringify(T.fileOf(p)))); assert.deepEqual(strikes(q, q.placed[0]), strikes(p, p.placed[0])); assert.ok(T.isTimeline(T.fileOf(p))); assert.equal(q.flowstation, undefined);
  h.undo(); assert.equal(p.placed[0].at, 0); assert.equal(p.conductor.at, 0); h.undo(); assert.equal(p.placed.length, 0); assert.equal(p.tempo, null); assert.equal(p.conductor, null); h.redo(); assert.equal(p.placed[0].versions[0].events, a.versions[0].events);
  assert.equal(T.opened({ timeline: 1, name: "x", parts: [], placed: [{ at: "no" }], aside: null }).placed.length, 0);
});

test("a track conducts: everything on it sets the tempo, and another can take over", () => {
  const p = P(90), bent = (bpm, by) => { const b = [0]; for (let k = 1; k < 9; k++) b.push(b[k - 1] + (60 / bpm) * (1 + by * k)); return b; }, one = item(idea(bent(100, 0.02), [0, 1, 2, 3, 4, 5, 6, 7])), a = T.place(p, one, 0, { lead: true });
  assert.equal(a.led, true); assert.equal(p.lead, p.parts[0].id); assert.equal(p.steady, false);
  const d = (q) => { const c = T.clockOf(p); return c.at(q + 1) - c.at(q); }; assert.ok(d(6) > d(0) * 1.08, "it bends as it was played");
  // More on the same track goes on controlling it, and what's between is even.
  const two = item(idea(even(150), [0, 1, 2, 3])); T.place(p, two, 12, { part: p.lead, drop: true }); assert.ok(Math.abs(d(13) - 0.4) < 0.01, `${d(13)}`); assert.ok(Math.abs(d(9) - d(10)) < 1e-3); assert.ok(Math.abs(d(30) - 0.4) < 0.01, "and so it goes on after it");
  // Another takes over, and what's on the first keeps its beats.
  const other = item(idea(even(60), [0, 1, 2, 3])); T.place(p, other, 0, { part: p.parts[1].id }); const was = T.beatsOf(one, p).map((x) => x[0]); assert.ok(T.lead(p, p.parts[1].id)); assert.ok(Math.abs(d(1) - 1) < 0.01); assert.deepEqual(T.beatsOf(one, p).map((x) => x[0]), was);
  assert.equal(T.lead(p, p.parts[3].id), false, "nothing's on that one"); assert.equal(p.lead, p.parts[1].id);
  T.takeAway(p, other.id); assert.ok(Math.abs(d(1) - 1) < 0.01, "its timing stays when it's taken off");
  T.lead(p, null); assert.equal(p.steady, true); assert.ok(Math.abs(d(0) - 60 / p.tempo) < 1e-6);
  const again = T.opened(JSON.parse(JSON.stringify(T.fileOf(p)))); assert.equal(again.steady, true); assert.equal(again.lead, null);
});
test("what was played to a metronome has nothing to follow", () => { const p = P(90), r = T.place(p, item(idea(even(100), [0, 1, 2, 3])), 0, { lead: true }); assert.equal(r.led, false); assert.equal(p.steady, true); });
