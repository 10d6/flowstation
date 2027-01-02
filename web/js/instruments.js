// What there is to play on: synths, and each one's presets in groups. No page code here (tests/instruments.test.mjs).
//   a synth   { id, name, groups: [{ name, presets }] }
//   a preset  { id, sound: { name, patch } }. The sound is what ideas and tracks keep; its patch says which synth it's for
//   A patch may be a multi instead: several of the synth's voices at once, layered or split across the keys, as synthkit
//   writes it. It says its synth and its name as a patch does, so nothing but what plays it has to know (isMulti).
// The piano's presets have no groups of their own, so they're given some here. Any other synth's say theirs (category).
export const isMulti = (patch) => patch?.format === "sk.multi";
const PIANO = ["init", "steinway-d", "kawai-grand", "knight-upright", "mellow", "felt-mute", "concert-hall", "cathedral", "dry-studio", "tape-wow"];
const AS_IT_IS = { piano: "Yamaha C5" };   // what a synth is called when nothing's been done to it; else by its own name, unless that preset has one
const isInit = (id) => /(^|\/)init$/.test(id);

// categories: a synth's groups, in its own order. As it is, it's the first of its group, or of them all.
// own: the person's own presets for it (own-presets.js), a group before the rest.
export function synthFrom({ id, name, presets, categories = [] }, own = []) {
  const all = presets.map((p) => ({ id: p.id, first: isInit(p.id), group: p.category || (isInit(p.id) && categories[0]), sound: { name: isInit(p.id) ? AS_IT_IS[id] || (p.patch.name && p.patch.name !== "Init" ? p.patch.name : name) : p.patch.name, patch: p.patch } })), groups = new Map();
  const put = (group, p) => { if (!groups.has(group)) groups.set(group, []); groups.get(group).push({ id: p.id, sound: p.sound }); };
  if (id === "piano") { for (const k of PIANO) { const p = all.find((x) => x.id === k); if (p) put("Pianos and rooms", p); } for (const p of all) if (!PIANO.includes(p.id)) put(p.group || "Stranger", p); }
  else { const at = (p) => { const k = categories.indexOf(p.group); return k < 0 ? categories.length : k; }; for (const p of [...all].sort((a, b) => at(a) - at(b) || b.first - a.first)) put(p.group || "Presets", p); }
  return { id, name, groups: [...(own.length ? [["Yours", own.map((p) => ({ id: p.id, own: p, sound: { name: p.name, patch: p.patch } }))]] : []), ...groups].map(([n, l]) => ({ name: n, presets: l })) };
}
export const presetsOf = (synth) => synth.groups.flatMap((g) => g.presets);
export const same = (a, b) => !!a && !!b && JSON.stringify(a.patch) === JSON.stringify(b.patch);
// The synth a sound is for. Ones from before there was more than one don't always say.
export const synthOf = (synths, sound) => synths.find((s) => s.id === (sound?.patch?.synth || "piano")) || null;
// Every preset with all of these words in its name, its group's or its synth's: [{ name, presets }], by synth.
export function find(synths, words) {
  const want = words.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return synths.map((s) => ({ name: s.name, synth: s.id, presets: s.groups.flatMap((g) => g.presets.filter((p) => { const t = `${s.name} ${g.name} ${p.sound.name}`.toLowerCase(); return want.every((w) => t.includes(w)); })) })).filter((g) => g.presets.length);
}
