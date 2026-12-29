// The metronome's own settings, wherever they're shown.
import { h, store } from "./dom.js";
import { SOUNDS } from "./click.js";

// begins: () => when it starts was changed. Left out, that isn't asked.
export function clickControls(click, meter, setMeter, begins) {
  const group = (label, list, now, pick) => { const el = h("div", { className: "levels", role: "group", "aria-label": label }, list.map(([k, name]) => h("button", { type: "button", "aria-pressed": String(k === now), onclick: (e) => { for (const b of el.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); pick(k); } }, name))); return el; };
  return [begins ? h("div", { className: "setting" }, h("span", {}, "Starts"), group("When it starts", [["play", "When I play"], ["now", "Right away"]], click.starts, (k) => { click.starts = k; store.set("clickStarts", k); begins(); })) : "",
    group("Sound", Object.entries(SOUNDS), click.sound, (k) => { click.sound = k; store.set("clickSound", k); if (!click.free) click.hit(0.02, true); }),
    h("label", { className: "setting" }, h("span", {}, "Volume"), h("input", { type: "range", min: 0, max: 1, step: 0.01, value: click.volume, "aria-label": "Metronome volume", oninput: (e) => { click.setVolume(Number(e.target.value)); store.set("clickVolume", click.volume); } })),
    h("div", { className: "setting" }, h("span", {}, "Beats in a bar"), group("Beats in a bar", [2, 3, 4, 6].map((n) => [n, String(n)]), meter, setMeter))];
}
