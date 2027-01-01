// Opening what was saved: a piece's folder or zip, whose piece.json holds all of it, one from before there were
// tracks, or a MIDI file. (pieces.js writes them; how the older ones were written is in tests/looped.mjs.)
// No page code here (tests/piece.test.mjs).
import { readMidi } from "./files.js";
import { isTimeline, opened } from "./timeline.js";

// (A date and a time keep their shape: 12/28 3:45pm is 12-28 3.45pm.)
export const clean = (s) => String(s).replace(/(\d)\/(?=\d)/g, "$1-").replace(/(\d):(?=\d)/g, "$1.").replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/\s+/g, " ").replace(/[. ]+$/, "").trim().slice(0, 80) || "Idea";

// What a track has if it was played over a loop: how long it was then, and its other takes.
const loopy = ({ zero, cycle, loops, takes, pick, quant }) => ({ ...(quant?.length ? { quant } : {}), ...(cycle > 0 ? { zero, cycle, loops, ...(Array.isArray(takes) ? { takes, pick } : {}) } : {}) });

// (Track 2 says which it is by itself.)
export const trackName = (piece, i, name) => (/^Track \d+$/.test(name) ? `${piece} ${name}` : clean(name) === piece ? `${piece} ${i + 1}` : `${piece} ${i + 1} ${clean(name)}`);
// Several rendered tracks as one, turned down only if they'd clip.
export function together(list) {
  if (list.length === 1) return list[0];
  const n = Math.max(1, ...list.map((s) => s.left.length)), left = new Float32Array(n), right = new Float32Array(n);
  let top = 0;
  for (const s of list) for (let i = 0; i < s.left.length; i++) { left[i] += s.left[i]; right[i] += s.right[i]; }
  for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(left[i]), Math.abs(right[i]));
  if (top > 0.98) { const g = 0.98 / top; for (let i = 0; i < n; i++) { left[i] *= g; right[i] *= g; } }
  return { left, right, sampleRate: list[0]?.sampleRate || 48000 };
}

const ours = (p) => p && p.flowstation >= 1 && Array.isArray(p.tracks) && Array.isArray(p.tracks[0]?.events) && Number.isFinite(p.tracks[0].from) && Number.isFinite(p.tracks[0].to);
function ideaOf(p) {
  const t = p.tracks[0];
  return { events: t.events, before: t.before || [], starts: t.starts || [t.from], from: t.from, to: t.to, length: t.length ?? t.to, sound: { name: t.instrument?.name || "Piano", patch: t.instrument?.patch }, ...(t.muted ? { muted: true } : {}), ...(t.gone ? { gone: true } : {}), ...(Array.isArray(t.quant) ? { quant: t.quant } : {}), ...(t.name && t.name !== p.name && t.name !== t.instrument?.name ? { track: t.name } : {}), ...(p.piece || p.loop ? { piece: true } : {}),
    ...(p.tracks.length > 1 ? { layers: p.tracks.slice(1).filter((l) => Array.isArray(l.events)).map((l) => ({ name: l.name || "Piano", events: l.events, before: l.before || [], length: l.length ?? l.events.at(-1)?.[0] ?? 0, sound: { name: l.instrument?.name || "Piano", patch: l.instrument?.patch }, ...loopy(l), ...(l.muted ? { muted: true } : {}) })) } : {}),
    id: p.id, name: p.name || "Idea", created: p.created, steady: !!p.steady, times: p.times || 1, meter: p.meter || 4, ...(p.given ? { given: p.given } : {}), ...(p.given && p.onBar ? { onBar: true } : {}), ...(p.followed ? { followed: true } : {}), ...(p.loop?.times >= 1 ? { loop: p.loop } : {}), ...(Array.isArray(p.draft?.takes) ? { draft: p.draft } : {}) };
}
// One idea as a file of its own: what ideaOf reads, as they were saved before there were tracks. All of its notes are in it,
// with what was played before the start, so its ends can still be moved. Add to it; never drop or rename a field.
export function ideaFile(i) {
  const track = (t) => ({ name: t.name || t.sound?.name, instrument: { synth: t.sound?.patch?.synth || "piano", name: t.sound?.name, patch: t.sound?.patch }, muted: !!t.muted, length: t.length, before: t.before || [], events: t.events });
  return { flowstation: 1, id: i.id, name: i.name, created: i.created, steady: !!i.steady, times: i.times || 1, meter: i.meter || 4, ...(i.given ? { given: i.given } : {}), ...(i.given && i.onBar ? { onBar: true } : {}), ...(i.followed ? { followed: true } : {}),
    tracks: [{ ...track({ ...i, name: i.track }), ...(i.gone ? { gone: true } : {}), ...(i.quant?.length ? { quant: i.quant } : {}), from: i.from, to: i.to, starts: i.starts || [i.from] }, ...(i.layers || []).map((l) => ({ ...track(l), ...loopy(l) }))] };
}
// Moved along to begin on its first beat, for a MIDI file's bar lines. beats: when they fall, which may be from before it
// starts. If they only begin after it does, there are more before them, so what leads in keeps its timing.
export function onBeat({ events, seconds, beats }) {
  if (!(beats?.length > 1)) return { events, seconds };
  const b = [...beats]; while (b[0] > 0.03) b.unshift(b[0] - (beats[1] - beats[0]));
  const z = b[0]; return { events: events.map(([t, e]) => [Math.max(0, t - z), e]), seconds: seconds - z, beats: b.map((t) => t - z) };
}
// A MIDI file as something to play.
export function versionOf(name, bytes) {
  const m = readMidi(bytes), on = m.events.filter(([, b]) => (b[0] & 0xf0) === 0x90 && b[2] > 0);
  if (!on.length) throw new Error("There are no notes in that file");
  return { file: name, name: m.name, about: m.about, events: m.events, beats: m.beats, length: Math.max(m.seconds, m.events.at(-1)[0], 0.1), first: on[0][0] };
}
const ideaFromMidi = (v, sound) => ({ events: v.events, before: [], starts: [v.first], from: v.first, to: v.length, length: v.length, given: v.beats, sound: v.about?.sound?.patch ? v.about.sound : sound, name: v.name || v.file.replace(/\.midi?$/i, ""), steady: false, times: 1, meter: 4 });

// files: [[path, bytes]…], from a folder, a zip, or picked by hand.
// sound: the instrument for notes that don't say. Returns { ideas, versions, pieces }: pieces are on a timeline (timeline.js);
// versions are MIDI files on their own; the ones beside a piece.json are the same music.
export function openFiles(files, sound) {
  const ideas = [], versions = [], pieces = [], dir = (p) => p.slice(0, p.lastIndexOf("/") + 1), used = new Set();
  for (const [path, bytes] of files) if (/(^|\/)piece\.json$/i.test(path) || /\.json$/i.test(path)) {
    let p = null;
    try { p = JSON.parse(new TextDecoder().decode(bytes)); } catch { /* not ours */ }
    if (isTimeline(p)) { for (const [q] of files) if (dir(q) === dir(path)) used.add(q); const t = opened(p); for (const i of [...t.placed, ...t.aside]) for (const v of i.versions) v.sound = { name: v.sound?.name || "Piano", patch: v.sound?.patch ?? sound.patch }; pieces.push(t); continue; }
    if (!ours(p)) continue;
    const idea = ideaOf(p);
    idea.sound.patch ??= sound.patch; for (const l of idea.layers || []) l.sound.patch ??= sound.patch;
    for (const [q] of files) if (dir(q) === dir(path)) used.add(q);
    ideas.push(idea);
  }
  for (const [path, bytes] of files) if (/\.midi?$/i.test(path) && !used.has(path)) versions.push(versionOf(path.slice(dir(path).length), bytes));
  return { ideas, versions, pieces, asIdea: (v) => ideaFromMidi(v, sound) };
}
