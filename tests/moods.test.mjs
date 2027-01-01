import test from "node:test";
import assert from "node:assert/strict";
import { MOODS, settingsFrom, toKeep, weather } from "../web/js/world/moods.js";

test("the first time it's Still", () => {
  for (const was of [null, undefined, {}, { mood: "gone" }, { mood: "toString" }, "still", 3]) { const { mood, settings } = settingsFrom(was); assert.equal(mood, "still"); assert.equal(settings.day, MOODS.still.day); assert.equal(settings.hold, false); }
});
test("it comes back as it was left, sliders too", () => {
  const { mood, settings } = settingsFrom({ mood: "stormy" }); settings.wind = 0.2; settings.day = 0; settings.hold = true;
  const again = settingsFrom(JSON.parse(JSON.stringify(toKeep(mood, settings))));
  assert.equal(again.mood, "stormy"); assert.deepEqual(again.settings, settings); assert.equal(again.settings.storm, MOODS.stormy.storm);
});
test("what isn't a number, or is out of range, does no harm", () => {
  const { settings } = settingsFrom({ mood: "playful", day: "late", wind: 9, mist: -1, cover: null });
  assert.equal(settings.day, MOODS.playful.day); assert.equal(settings.wind, 1); assert.equal(settings.mist, 0); assert.equal(settings.cover, MOODS.playful.cover);
});
test("the moods themselves are never written into", () => {
  const was = JSON.stringify(MOODS); settingsFrom({ mood: "still" }).settings.wind = 1; assert.equal(JSON.stringify(MOODS), was);
});
test("the night passes as you play, unless it's held", () => {
  const feel = { played: 1200, open: 0, warmth: 0, depth: 0, energy: 0 }, day = (hold) => { const { settings } = settingsFrom({ mood: "soothing", hold }), n = { ...settings }; for (let i = 0; i < 600; i++) weather(n, settings, feel, 0.1, 0); return n.day; };
  assert.ok(day(false) > 0.8); assert.ok(Math.abs(day(true) - MOODS.soothing.day) < 0.01);
});
