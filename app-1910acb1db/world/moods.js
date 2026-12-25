// The weather each mood starts from, in every look. night: in words, where there's only the night sky.
export const MOODS = {
  soothing: { name: "Soothing", about: "Late sun, slow cloud", night: "Dusk, a quiet arc", day: 0.36, cover: 0.56, wind: 0.2, mist: 0.45, storm: 0 },
  playful: { name: "Playful", about: "Bright morning, a breeze", night: "Curtains in a breeze", day: 0.06, cover: 0.36, wind: 0.42, mist: 0.12, storm: 0 },
  stormy: { name: "Stormy", about: "Heavy sky, wind rising", night: "A solar storm, red above", day: 0.55, cover: 0.86, wind: 0.68, mist: 0.3, storm: 0.85 },
  still: { name: "Still", about: "Night, mist, a sky of stars", night: "Deep night, a faint glow", day: 1, cover: 0.3, wind: 0.07, mist: 0.75, storm: 0 },
};

// Where the sun and moon are: turned away from straight ahead, or ahead but behind cloud.
export const LIGHTS = {
  side: { name: "Side", turn: 1, veil: 0 }, behind: { name: "Behind you", turn: 2, veil: 0 },
  cloud: { name: "In cloud", turn: 0, veil: 1 }, ahead: { name: "Ahead", turn: 0, veil: 0 },
};
// A place for the light between three: ahead, side, behind.
export const turned = (turn, [a, b, c]) => (turn < 1 ? a + (b - a) * turn : b + (c - b) * (turn - 1));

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
  const l = LIGHTS[s.light] || LIGHTS.side;
  n.turn = ease(n.turn ?? l.turn, l.turn, dt, 1.4); n.veil = ease(n.veil ?? l.veil, l.veil, dt, 1.4);
  n.warm = ease(n.warm || 0, clamp(feel.warmth + 0.9 * shine, -1, 1), dt, 1.5);
}
