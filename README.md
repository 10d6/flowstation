# flowStation

A place to play. You choose the weather, a painted lake opens, and what you play
moves it. Everything is caught as you go; when you like something, you keep it,
and it's yours as audio, MIDI and the piano's preset.

- **Play it:** `main` is at <https://10d6.github.io/flowstation/>, and each PR
  at `https://10d6.github.io/flowstation/pr/<number>/` (linked on the PR). Pages
  has to be turned on once: Settings → Pages → Deploy from a branch →
  `gh-pages` / root.
- **With:** a MIDI keyboard (Chrome, Edge or Firefox), the computer keyboard
  (A–K play, Z/X octave, C/V touch, B/N/M pedals), or by touching the water.

## Keeping an idea

There's no record button. Playing splits into phrases where you pause, and each
phrase becomes a lantern on the water.

- **Keep** (the button, the space bar, or a key, pad or pedal you choose in
  Setup) keeps the phrase you just played, from its first note.
- **Keep again** starts it a phrase earlier, as often as you like.
- **Touch a lantern** to hear its phrase, keep it, or drag its start and end.
  Ends land on notes, and nothing outside them is thrown away.
- Lanterns you don't keep drift off and go out.

Kept ideas stay in this browser until you let them go. *Save all* writes a
24-bit WAV, a MIDI file and the preset, which the Piano plugin can import.

## How it works

| | |
|---|---|
| `web/js/phrases.js` | capture: notes into phrases, phrases into ideas, cutting |
| `web/js/feel.js` | playing into weather: how busy, how open, how warm |
| `web/js/world/` | the lake: its state (`lake.js`), its painting (`shaders.js`) |
| `web/js/engine.js` | the instrument: live in synthkit's AudioWorklet; ideas rendered from their notes in a worker (`web/engine/render.js`) |
| `web/js/ideas.js`, `input.js`, `main.js` | the cards, the ways to play, the page |
| `instruments/piano` | [10d6/piano](https://github.com/10d6/piano), pinned; its own synthkit supplies the build and the worklet |

Only notes are recorded, never audio: an idea is played again through the same
piano when you want to hear or save it. The lake is brush strokes, each fixed to
something in the scene (a cloud, a patch of water, a ring from a note), so they
travel with it. Notes act at once, wind and light over seconds, the time of day
over minutes.

## Building

```
git clone --recursive https://github.com/10d6/flowstation && cd flowstation
instruments/piano/synthkit/tools/ci/deps.sh web   # once (Ubuntu)
tools/build.sh                                    # → dist/ ("page" skips the piano)
python3 -m http.server -d dist                    # needs a server, not file://
node --test tests/*.test.mjs                      # the musical logic
node tests/browser.cjs                            # the whole thing, in Chromium
```

To move to a newer Piano: `git -C instruments/piano checkout <commit>`, then
`git submodule update --init --recursive`, and commit.

## Credits

The pianos are modelled from recordings: the Salamander Grand Piano V3 by
Alexander Holm ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)), The
bitKlavier Grand by Daniel Trueman and others
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), prepared piano
samples by Kurt James Werner (CC BY 3.0), the University of Iowa Musical
Instrument Samples and the Versilian Community Sample Library. What was changed,
and the details: [Piano's README](https://github.com/10d6/piano#measurement-data).
