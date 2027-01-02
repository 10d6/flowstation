// Which projects were used last. No page code here (tests/recents.test.mjs).
// used: { id: when } for the last few that were opened or closed, kept with the settings and not in the project, so
// opening one changes nothing in it. Any other goes by when it was saved or made.
export const MOST = 10;

export const lastUsed = (p, used = {}) => Math.max(used[p.id] || 0, p.saved || 0, p.created || 0);
// Newest first. All of them, or the last few.
export const byUse = (list, used, most = Infinity) => [...list].sort((a, b) => lastUsed(b, used) - lastUsed(a, used)).slice(0, most);
// It's been used now. Only the last few are remembered, so this never grows.
export const use = (used, id, now) => Object.fromEntries(Object.entries({ ...used, [id]: now }).sort((a, b) => b[1] - a[1]).slice(0, MOST));
// Today, Yesterday, Dec 29, or Dec 29, 2025.
export function day(t, now = Date.now()) {
  const d = new Date(t), n = new Date(now), on = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), ago = Math.round((on(n) - on(d)) / 864e5);
  return ago === 0 ? "Today" : ago === 1 ? "Yesterday" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() === n.getFullYear() ? {} : { year: "numeric" }) });
}
