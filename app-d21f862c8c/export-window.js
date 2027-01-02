// What to export, asked in a window: for a project (workspace.js) or for ideas.
import { h, store } from "./dom.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);

export class ExportWindow {
  constructor() { this.el = h("dialog", { id: "export", className: "window", "aria-label": "Export", onclick: (e) => { if (e.target === this.el) this.el.close(); } }); document.body.append(this.el); }
  // f: { what: whose it is, rows: [[key, name, about]…], key: what it's remembered as, first: what's ticked to begin with, note?, go(ticked) }
  open(f) {
    const on = { ...f.first, ...store.get(f.key, {}) }, go = btn({ className: "small main go", onclick: () => { this.el.close(); document.activeElement?.blur(); f.go(on); } }, "Export"), any = () => { go.disabled = !f.rows.some(([k]) => on[k]); }; any();
    this.el.replaceChildren(h("div", { className: "head" }, h("h2", {}, "Export"), btn({ className: "shut", "aria-label": "Close", onclick: () => this.el.close() }, "×")), h("p", { className: "whose" }, f.what),
      ...f.rows.map(([k, name, about]) => h("label", { className: "setting" }, h("div", {}, h("div", {}, name), h("span", {}, about)), h("input", { type: "checkbox", checked: on[k], onchange: (e) => { on[k] = e.target.checked; store.set(f.key, on); any(); } }))), f.note ? h("p", {}, f.note) : "", go);
    this.el.showModal(); go.focus({ preventScroll: true });
  }
}
