// How to quantize, wherever that's asked: for what's played next, for a track, or for an area.
import { h } from "./dom.js";
import { DEFAULT, GRIDS, canSwing } from "./quantize.js";

// now: the settings, or null for off. change(settings or null) at every move.
export function quantizeControls(now, change) {
  let q = { ...DEFAULT, ...now }, on = !!now;
  const box = h("div", { className: "quantize" });
  const draw = () => {
    const pick = (k, name) => h("button", { type: "button", "aria-pressed": String(k === null ? !on : on && k === q.grid), onclick: () => { on = k !== null; if (on) q.grid = k; draw(); change(on ? { ...q } : null); } }, name);
    const slide = (name, key, max, unit) => { const out = h("output", {}, `${q[key]}${unit}`); return h("label", { className: "row" }, h("span", {}, name), h("input", { type: "range", min: 0, max, step: 1, value: q[key], oninput: (e) => { q[key] = Number(e.target.value); out.textContent = `${q[key]}${unit}`; change({ ...q }); } }), out); };
    box.replaceChildren(h("div", { className: "levels", role: "group", "aria-label": "Grid" }, pick(null, "Off"), Object.entries(GRIDS).sort((a, b) => b[1][1] - a[1][1]).map(([k, [name]]) => pick(k, name))),
      ...(on ? [slide("Amount", "amount", 100, "%"), canSwing(q.grid) ? slide("Swing", "swing", 100, "%") : "", slide("Leave if within", "near", 60, " ms"),
        h("label", { className: "setting" }, h("span", {}, "Where notes end, too"), h("input", { type: "checkbox", checked: q.ends, onchange: (e) => { q.ends = e.target.checked; change({ ...q }); } }))] : []));
  };
  draw();
  return box;
}
