// Looped pieces, from before there were tracks: an idea that went round, and what
// was played over it. They're only read now, to be put on tracks (fromLooped in
// timeline.js). How they were made is in tests/looped.mjs. No page code here.
//
// Everything's on the idea's own clock, as it was played. A piece is the idea
// from its first beat, going round `times` times; one round is `cycle` seconds.
// Held steady, a round is `heard` seconds instead, and on()/off() go between.
import { ownName } from "./phrases.js";
import { gridOf } from "./quantize.js";
import { between, steadyBeats } from "./tempo.js";

// Worked on, or set by hand? Until then it's only a suggestion, and the idea is saved as it is.
// (An idea that became a piece says so for good.)
export const isPiece = (idea) => !!idea.piece || !!idea.loop && (!idea.loop.auto || !!idea.draft?.takes.length || !!idea.layers?.some((l) => l.cycle > 0));

// take: how many rounds each take lasts.
export function loopOf(idea, tempo) {
  const m = idea.meter || 4, { bars, seconds, times } = idea.loop, take = Math.min(times, idea.loop.take || times), steady = !!(tempo && idea.steady);
  if (!tempo || !bars) { const c = seconds || Math.max(1, idea.to - idea.from); return { zero: idea.from, cycle: c, heard: c, times, take, meter: m, grid: null, beats: [], sounds: [], on: (t) => t, off: (t) => t, steady: false }; }
  const n = bars * m, home = 60 / tempo.bpm, S = steadyBeats(tempo);
  const lay = (B) => { const out = [0]; for (let i = 1; i <= n; i++) out.push(i < B.length ? B[i] - B[0] : out[i - 1] + home); return out; };
  const A = lay(tempo.beats), H = steady ? lay(S) : A;
  return { zero: idea.from + tempo.beats[0], cycle: A[n], heard: H[n], times, take, bars, from: idea.from, to: idea.to, meter: m, grid: gridOf(idea, tempo), beats: A, sounds: H, on: steady ? between(A, H) : (t) => t, off: steady ? between(H, A) : (t) => t, steady };
}

// The tracks of a piece: the idea itself, those kept, and the one being worked
// on, by the take that's chosen.
// The first name that's free: Felt, then Felt 2.
export const freeName = (idea, base) => { const names = [ownName(idea), ...(idea.layers || []).map((l) => l.name)]; let name = base; for (let k = 2; names.includes(name); k++) name = `${base} ${k}`; return name; };
export const picked = (d) => d?.takes?.find((t) => t.id === d.pick) || null;
export function piecesOf(idea) {
  const draft = picked(idea.draft);
  // Deleted, the first track is only out of sight: its notes still set the beat and the length.
  return [...(idea.gone ? [] : [{ id: "own", own: true, name: ownName(idea), events: idea.events, before: idea.before, sound: idea.sound, muted: !!idea.muted, quant: idea.quant }]),
    ...(idea.layers || []).map((l, i) => ({ ...l, id: `t${i}`, index: i })), ...(draft ? [{ ...draft, id: "draft", draft: true, name: freeName(idea, idea.draft.name || draft.sound?.name || "Piano") }] : [])];
}
