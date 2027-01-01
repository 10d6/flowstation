// The one button at the top, what's under it, and the two windows it opens: a project to open, and About.
import { h, store } from "./dom.js";
import { MOST, byUse, day, lastUsed, use } from "./recents.js";
import { credits } from "./credits.js";

const btn = (props, ...kids) => h("button", { type: "button", ...props }, ...kids);
const windowed = (id, label, close) => h("dialog", { id, className: "window", "aria-label": label, onclick: (e) => { if (e.target === e.currentTarget) close(); } });

export class Menu {
  // o: { pieces, ideas, work, blank(), play(), openPiece(p), openLooped(i), onTracks(i), pickFiles(), show(panel), chosen(): the ideas that Save and Export are for outside a project, ideaFiles, exportIdeas(list) }
  constructor(o) {
    Object.assign(this, o, { open: false });
    this.el = document.getElementById("controls"); this.button = document.getElementById("menu"); this.nav = document.getElementById("menus"); this.list = document.getElementById("files"); this.files = document.getElementById("files-button");
    this.button.addEventListener("click", () => { this.show(null); this.turn(!this.open); });
    this.files.addEventListener("click", () => this.unfold(this.list.hidden));
    document.getElementById("about-button").addEventListener("click", () => { this.turn(false); this.about(); });
    // A click anywhere else puts it away.
    addEventListener("pointerdown", (e) => { if (this.open && !this.nav.contains(e.target) && !this.button.contains(e.target)) this.turn(false); }, true);
    this.opener = windowed("opener", "Open a project", () => this.opener.close()); this.told = windowed("about", "About flowStation", () => this.told.close());
    document.body.append(this.opener, this.told);
  }
  // A window's up: the keys are its own.
  get modal() { return !!document.querySelector("dialog[open]"); }
  turn(on) {
    const a = document.activeElement, had = (this.nav.contains(a) || a === this.button) && a, keys = had && had.matches(":focus-visible"); this.open = on; this.nav.hidden = !on; this.el.classList.toggle("open", on); this.button.setAttribute("aria-expanded", String(on)); this.unfold(false);
    if (on) document.body.classList.remove("playing"); else if (keys) this.button.focus({ preventScroll: true }); else if (had) had.blur();   // so Space goes on meaning play
  }
  unfold(on) { this.list.hidden = !on; this.files.setAttribute("aria-expanded", String(on)); if (on) this.fill(); }
  // ---- what was used last ----------------------------------------------------------------
  get used() { return store.get("projectsUsed", {}); }
  use(p) { if (p && this.pieces.has(p)) store.set("projectsUsed", use(this.used, p.id, Date.now())); }

  fill() {
    const p = this.work.piece, kept = !!p && this.pieces.has(p), these = p ? [] : this.chosen(), some = these.length > 1 ? `${these.length} ideas` : "idea", then = (fn) => () => { this.turn(false); document.activeElement?.blur(); fn(); };
    const line = (name, fn, more = {}) => btn({ onclick: then(fn), ...more }, name), last = byUse(this.pieces.list, this.used, MOST), now = this.used;
    this.list.replaceChildren(line("Open…", () => this.choose()), line("New project", () => this.blank(), { title: "Four empty tracks, to record on" }), line("New idea", () => this.play(), { title: "Put the project away, and go back to playing" }),
      ...(p ? [line("Save", () => this.pieces.save(p), { disabled: !kept, title: "The project as a file, to open here again" }), line("Export…", () => this.work.exporting(), { disabled: !kept, title: "Audio and MIDI, for use elsewhere" })]
        : [line(`Save ${some}`, () => this.ideaFiles.save(these), { disabled: !these.length, title: "As a file, to open here again. It's what's chosen, or else the latest" }), line(`Export ${some}…`, () => this.exportIdeas(these), { disabled: !these.length, title: "Audio and MIDI, for use elsewhere. It's what's chosen, or else the latest" })]),
      ...(last.length ? [h("h3", {}, "Recent projects"), ...last.map((x) => btn({ className: "last", "aria-current": x === p ? "true" : null, onclick: then(() => this.openPiece(x)) }, h("b", {}, x.name), h("span", {}, day(lastUsed(x, now)))))] : []));
  }
  // The projects there are, and ones from files.
  choose() { this.fillOpener(); this.opener.showModal(); this.opener.scrollTop = 0; }
  fillOpener() {
    const top = this.opener.scrollTop, go = (fn) => () => { this.opener.close(); document.activeElement?.blur(); fn(); }, now = this.used;
    const row = (x, about, open, away) => {
      const gone = btn({ className: "small quiet", "aria-label": `Delete ${x.name}`, onclick: () => { if (gone.dataset.sure) away(); else { gone.dataset.sure = 1; gone.textContent = "Really?"; } } }, "Delete");
      return h("div", { className: "shelf" }, btn({ className: "open", onclick: go(open) }, h("b", {}, x.name), h("span", {}, about)), gone);
    };
    const count = (p) => { const n = p.placed.length, w = p.aside.length; return [n && `${n} ${n === 1 ? "idea" : "ideas"}`, w && `${w} kept with it`, day(lastUsed(p, now))].filter(Boolean).join(" · "); };
    const all = byUse(this.pieces.list, now), looped = this.ideas.list.filter((i) => i.piece && !this.onTracks(i));
    this.opener.replaceChildren(h("div", { className: "head" }, h("h2", {}, "Open a project"), btn({ className: "shut", "aria-label": "Close", onclick: () => this.opener.close() }, "×")),
      h("div", { className: "from" }, btn({ className: "small main", onclick: go(() => this.pickFiles()) }, "From this computer…"), h("p", {}, "A saved project or its zip, or a MIDI file. You can also drop one on the picture.")),
      ...(all.length || looped.length ? [] : [h("p", {}, "Projects you start are kept here.")]),
      ...all.map((p) => row(p, count(p), () => this.openPiece(p), () => { if (this.work.piece === p) this.work.hide(); this.pieces.remove(p); })),
      ...(looped.length ? [h("h3", {}, "Looped projects, from before"), ...looped.map((i) => row(i, "Opens on four tracks. This one stays as it is", () => this.openLooped(i), () => this.ideas.remove(i)))] : []));
    this.opener.scrollTop = top;
  }
  about() {
    this.told.replaceChildren(h("div", { className: "head" }, h("h2", {}, "flowStation"), btn({ className: "shut", "aria-label": "Close", onclick: () => this.told.close() }, "×")), h("p", {}, "A place to find musical ideas and develop them."), ...credits());
    this.told.showModal(); this.told.scrollTop = 0;
  }
  // Something changed in the projects while they're listed.
  update() { if (this.opener.open) this.fillOpener(); if (!this.list.hidden) this.fill(); }
}
