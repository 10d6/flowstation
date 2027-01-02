// Goes first in a synth's own page, when it's open in flowStation to edit a sound: web/js/editor.js is its plugin.
{
  const up = window.parent.flowEditor; let kit;
  window.__skWasm = up.wasm; window.__skHost = up.host; window.__JUCE__ = { backend: up.backend };
  Object.defineProperty(window, "synthkit", { get: () => kit, set: (k) => { kit = k; k.app.keyboard.typing = false; up.ready(k); } });
  // Keys that aren't for anything here play, as they do outside.
  const text = (t) => t.matches?.("input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable=true]"), mine = () => document.querySelector(".menu, .pick-pop, dialog[open], .sk-dialog-back");
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !mine() && !text(e.target)) { e.stopPropagation(); up.leave(); } }, true);
  for (const type of ["keydown", "keyup"]) addEventListener(type, (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey && !text(e.target) && /^Key|Semicolon|Quote/.test(e.code)) up.key(type, { code: e.code, key: e.key, repeat: e.repeat, shiftKey: e.shiftKey }); });
}
