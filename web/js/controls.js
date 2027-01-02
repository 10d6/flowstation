// Controls that both windows have, the ideas' and a project's: the overall volume, the button that says what
// something's played on, and what floats over them.
import { h, store } from "./dom.js";
import { synthOf } from "./instruments.js";
import { dbOf, sliderOf, volumeAt } from "./timeline.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);

export const volume = (engine) => h("label", { className: "loud", title: "The volume of everything" }, h("span", {}, "Volume"), h("input", { type: "range", min: 0, max: 1, step: 0.01, value: engine.volume, "aria-label": "Overall volume", oninput: (e) => { engine.setVolume(Number(e.target.value)); store.set("volume", engine.volume); }, onchange: (e) => e.target.blur() }));

// The volume of a track, or the chords (x). what: whose it is, in words. did(joined): it was moved.
export function fader(x, what, did) {
  const says = () => { const d = Math.round(dbOf(x)); return d === -Infinity ? "Silent" : d ? `${d > 0 ? "+" : "−"}${Math.abs(d)} dB` : "As it was played"; };
  const e = h("input", { type: "range", min: 0, max: 1, step: 0.01, value: sliderOf(x), "aria-label": `Volume of ${what}`, oninput: () => { x.volume = volumeAt(Number(e.value)); told(); did(true); }, onchange: () => e.blur(), ondblclick: () => { x.volume = 0.8; e.value = sliderOf(x); told(); did(false); } });
  const told = () => { e.title = `Volume: ${says()}. Double-click for as it was played`; e.setAttribute("aria-valuetext", says()); }; told(); return e;
}

// what: whose it is, in words. sound: null if none's been chosen yet.
export const instrument = (synths, sound, what, onclick) => { const s = sound && synthOf(synths, sound); return btn({ className: `inst${sound ? "" : " none"}`, "aria-label": `Instrument of ${what}: ${sound ? sound.name : "none yet"}`, title: sound ? `${sound.name}${s ? `, ${s.name}` : ""}. Click to choose another` : "Choose an instrument", "aria-haspopup": "dialog", onclick }, h("span", {}, sound ? sound.name : "Instrument…", s && s.name !== sound.name ? h("small", {}, s.name) : ""), h("i")); };

// A small window over host, above it where there's room, by the button it's from (or at the right).
export function floatOver(host, title, close, kids, by = null) {
  const pop = h("div", { className: "pop", role: "group", "aria-label": title }, h("div", { className: "setting" }, h("b", {}, title), btn({ className: "icon", "aria-label": "Close", onclick: close }, "×")), ...kids); host.append(pop);
  // Again when what it says has changed, so it's never off the top.
  pop.place = () => { const r = host.getBoundingClientRect(); pop.style.bottom = `${Math.min(r.height + 8, r.bottom - 12 - pop.offsetHeight)}px`; };
  const r = host.getBoundingClientRect(), p = pop.getBoundingClientRect();
  if (by) { const x = by.getBoundingClientRect().left - r.left; pop.style.right = "auto"; pop.style.left = `${Math.max(0, Math.min(x, r.width - p.width - 2))}px`; }
  pop.place(); return pop;
}
