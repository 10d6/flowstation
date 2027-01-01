// The weather each mood starts from, and what Background remembers of it. No page code here (tests/moods.test.mjs).
export const MOODS = {
  soothing: { name: "Soothing", about: "Dusk, a quiet arc", day: 0.36, cover: 0.56, wind: 0.2, mist: 0.45, storm: 0 },
  playful: { name: "Playful", about: "Curtains in a breeze", day: 0.06, cover: 0.36, wind: 0.42, mist: 0.12, storm: 0 },
  stormy: { name: "Stormy", about: "A solar storm, red above", day: 0.55, cover: 0.86, wind: 0.68, mist: 0.3, storm: 0.85 },
  still: { name: "Still", about: "Deep night, a faint glow", day: 1, cover: 0.3, wind: 0.07, mist: 0.75, storm: 0 },
};
export const FIRST = "still", SHAPES = ["day", "cover", "wind", "mist"];

// How it was left: { mood, day, cover, wind, mist, hold? }. Anything missing or not understood is the mood's own.
export function settingsFrom(was) {
  const mood = Object.hasOwn(MOODS, was?.mood ?? "") ? was.mood : FIRST, s = { ...MOODS[mood], hold: !!was?.hold };
  for (const k of SHAPES) if (Number.isFinite(was?.[k])) s[k] = clamp(was[k]);
  return { mood, settings: s };
}
export const toKeep = (mood, s) => ({ mood, ...Object.fromEntries(SHAPES.map((k) => [k, s[k]])), ...(s.hold ? { hold: true } : {}) });

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const ease = (v, to, dt, tau) => v + (to - v) * (1 - Math.exp(-dt / tau));
// The wind: what's set, how hard you play, and most of all how many notes a second.
export const windTo = (s, feel) => clamp(s.wind * 0.75 + feel.energy * (0.2 + 0.12 * feel.response) + feel.pace * 0.75);
// Moves the weather that is (n) towards what's set (s) and what the playing makes of it.
export function weather(n, s, feel, dt, shine) {
  // The day moves on as you play: about a quarter of the way round in ten minutes.
  n.day = ease(n.day, s.day >= 0.99 ? 1 : Math.min(0.97, s.day + (s.hold ? 0 : feel.played / 2400)), dt, 5);
  n.cover = ease(n.cover, clamp(s.cover - 0.1 * feel.open + 0.1 * Math.max(0, -feel.warmth) - 0.06 * Math.max(0, feel.warmth) + 0.05 * Math.max(0, -feel.depth)), dt, 6);
  n.mist = ease(n.mist, clamp(s.mist * (1 - 0.65 * feel.energy)), dt, 5);
  n.storm = ease(n.storm, clamp(s.storm * (1 - 0.45 * feel.open)), dt, 6);
  n.warm = ease(n.warm || 0, clamp(feel.warmth + 0.9 * shine, -1, 1), dt, 1.5);
}
