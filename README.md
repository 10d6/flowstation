# flowStation

A place to play. You choose the weather, a painted lake opens, and what you play
moves it. Everything is caught as you go; when you like something, you keep it,
and it's yours as audio, MIDI and the piano's preset.

It's for the first two parts of making music: **finding ideas**, and **developing** them
into something longer and fuller. Polishing is for another DAW, from what you export.
Pieces can be put together on a timeline. What comes next (a chord track, copies, transformations and sections)
is designed but not built yet:
**[docs/DESIGN.md](docs/DESIGN.md)**.

- **Play it:** `main` is at <https://10d6.github.io/flowstation/>, and each PR
  at `https://10d6.github.io/flowstation/pr/<number>/` (linked on the PR). Pages
  has to be turned on once: Settings → Pages → Deploy from a branch →
  `gh-pages` / root.
- **With:** a MIDI keyboard (Chrome, Edge or Firefox), the computer keyboard
  (A–K play, Z/X octave, C/V touch, B/N/M pedals), or by touching the water.

## Keeping an idea

There's no record button. Playing is caught as notes and splits into phrases
where you pause. **Keep** (the button, Enter, or a key, pad or pedal you
choose in Setup) keeps the phrase you just played, and a window shows its notes:

- **Play anything and the window goes away.** The idea is kept as it is.
- **Keep again** starts it a phrase earlier, as often as you like.
- **The amber bars** are its start and end; they land on notes. What came before
  is there, dimmed, and nothing outside the bars is thrown away.
- **A click** anywhere else moves the playhead, before the start too.
- **Save** writes a folder into one you choose once, or a zip to Downloads: a 24-bit
  WAV, MIDI files, the sound (which the Piano plugin can import), and `piece.json`.
  (Chrome won't open Desktop or Downloads themselves to a page; a folder inside is fine.)

Kept ideas stay on the shelf (*Ideas*), in this browser, until you let them go.

## Pieces on a timeline

**Piece…** beside an idea starts a piece with it, saves it as one for later, or keeps it with a piece you
have. **New piece** (in Ideas) starts an empty one.

- **Put ideas anywhere**, before bar 1 too: drag one up from the row at the bottom, or press **Add**. Drag it along to move it.
- **One idea conducts**, the first with a clear beat: the tempo bends as it was played, and the others follow its beats.
  Choose another and press **Make conductor** to change that. **Steady** takes the drift out.
- **Up to four parts**, by colour, each with mute, solo and volume.
- **Row height** makes the notes bigger, and then they scroll up and down. **Squeeze gaps** shrinks an empty stretch between parts, so both
  fit; a part's own leaps are never squeezed. A note two parts share is striped in both colours.
- **Combo** and **Ideas** each close up to a line. Opening one closes the other, unless you press **Keep open** (↑ and ↓ do it for Combo).
- **Play over it** and press **Add** (the Keep button, Enter, or your key or pedal): it goes in where you heard it.
  Played while the piece is stopped, it waits under **Not placed yet**, with anything you've set aside.
- An idea that starts where its part already has one is another **version** of it, and one is heard at a time. **Layer** plays them together.
- It plays through once. Drag along the bar numbers to choose a stretch to loop.
- It saves itself in this browser. **Save** makes a file of it, and **Export** makes WAV and MIDI.

A looped piece (below) has a **Timeline** button, which makes a copy of it here, takes and all.

## Looping an idea

**Play over it** makes an idea a looped piece you're working on. It goes round, and the
window stays until **Done**. A short idea loops without a gap for about three minutes; a long one
gets a bar's rest before it comes round. Loop length, times round and how long each take lasts can
all be changed.

Play over it as often as you like: a new take begins each time, and the last real one is chosen.
**Merge takes** makes one more from all of them. Notes that don't collide all go in; where two
takes struck the same or a neighbouring key at nearly the same moment, the one closer to the beat
stays. **New track** (the Keep button, key or pedal) makes the chosen take a track, and what you
play next is another. A track keeps its other takes.

Each track has a row: rename it, quantize it, silence it, choose another of its takes, or delete
it. **+ New track** under them, or the Keep button, starts the next. The first thing you do makes
it a piece of its own; the idea it came from stays on the shelf. **Save** keeps the piece to open
here again, and **Export** makes WAV or MIDI from it.

**My timing** follows the first track, the conductor: the others, the metronome and quantizing all
go by the beat as it was played there. **Steady** has no conductor, only an even beat.

**Quantize** a track from its row, or drag across its notes to choose an area. Grid, amount, swing,
how close is close enough, and note ends can all be set, and changed later: the notes you played
are kept. **Input quantize** does the same to each take as it's caught. Ctrl+Z undoes, Ctrl+Shift+Z
redoes.

If a pedal was already down when a take or an idea began, its MIDI starts with the pedal down.
Setup can also make the pedals stay down until they're pressed again.

## How it works

| | |
|---|---|
| `web/js/phrases.js` | capture: notes into phrases, phrases into ideas, cutting |
| `web/js/feel.js` | playing into weather: how busy, how open, how warm |
| `web/js/world/` | the lake, drawn two ways: painted (`lake.js`, `shaders.js`) and as a photograph (`photo.js`, `photo-shaders.js`). They share the weather (`moods.js`) and the willow and reeds (`plants.js`) |
| `web/js/engine.js` | the instrument: live, and playing ideas back, in synthkit's AudioWorklet; rendered to audio in a worker (`web/engine/render.js`) only while saving |
| `web/js/detail.js` | how richly to paint: four levels, or Auto |
| `web/js/bar.js`, `strip.js` | what Keep shows, the same in every world |
| `web/js/tempo.js` | the beat in free playing, and holding it steady (runs in `tempo-worker.js`) |
| `web/js/timeline.js`, `pieces.js` | pieces on a timeline: what they are, and playing, storing and exporting them |
| `web/js/workspace.js`, `roll.js`, `rows.js` | the window for one, its notes, and how tall each note's row is |
| `web/js/ideas.js`, `shelf.js`, `folder.js` | playing back, storing and saving ideas |
| `web/js/input.js`, `main.js` | the ways to play, the page |
| `instruments/piano` | [10d6/piano](https://github.com/10d6/piano), pinned; its own synthkit supplies the build and the worklet |

Only notes are recorded, never audio: an idea is played again through the same
piano when you want to hear or save it. The lake is brush strokes, each fixed to
something in the scene (a cloud, a fir, a patch of water, a ring), so
they travel with it, and each leaves its thickness for the light to catch. Notes act at once, wind and light over seconds, the time of day
over minutes.

The photograph is worked out rather than pictured: light scattered by air, clouds
with depth, mountains, and water that carries real waves, so a click, or
a note in the rain, makes rings that cross and bend the light. At night the stars are
real ones, down to magnitude 7.2 (`stars.js`, made by `tools/stars.mjs` from d3-celestial's
catalogue), with the Milky Way behind them. The sky turns faster as you play, on an axis
chosen to keep the Milky Way in view. The mountains are drawn once, in small pieces, before it appears.
The third look is only the night sky, with an aurora (`aurora.js`, `aurora-shaders.js`):
folded curtains of light from 95 to 320 km up, green low and red high. They're the
instrument laid out across the view, so each note lights them at its pitch, and a click
anywhere on the sky plays. Moods still work: Stormy is a solar storm.

Looks are chosen on the first page or under Weather, and each keeps its own detail.

The sun and moon can be to the side, behind you, behind cloud or ahead (Weather).
Notes a second set the pace of the weather: play fast and the wind gets up and the
clouds race.

**Tempo** is worked out when an idea is kept: where each beat fell, which changes of
tempo were meant (far enough, one way, and fast enough) and which were drift. An idea is
saved as played, or Steady: drift taken out, meant changes and the feel between beats
kept. The recording itself is never changed. The MIDI file carries the tempo either way,
so notes land on the bar lines, and the file's name says the BPM.

**The playback window** (`bar.js`, `strip.js`) is one line by default: the notes as light,
brighter where more is sounding, clear where it's silent. Opened out it has the notes, the
ends to trim, and how to hear it: My timing (the tempo bends to follow you), Steady (the
notes move to fit it) or a file brought in to compare. Compare draws what was taken for
drift and what for meant (`compare.js`). Played over, only the line stays. Playback has a
second piano of its own, so playing over it can't cut its notes off.

**Tracks**: play over an idea while it plays back, press Keep, and what you played is a
track of it, where you heard it, with the sound you used. Tracks share one display until you
give one its own. Playback has two pianos at most (each takes 350 MB), so a third different
sound borrows the second's while you listen; the saved audio gives every track its own.

**The metronome** (`click.js`) follows an idea's beats in playback, or runs by itself (Sound).
What's played to it knows its tempo. It never goes through the piano or into a file.

It can also find the tempo from the playing (`listen.js`; Sound, under Metronome). It's silent at
first, usually for eight or ten beats, and joins in once it's sure of the beat and of which one
begins the bar. **Find mine and keep it** settles
with the player over the next two bars and then stays at that tempo, to a fraction of a BPM; **Follow me** speeds up and slows
down with the player, and goes quiet to listen again when they stop. Free playing gives it nothing
to be sure of, so it stays silent. Now and then it hears half or twice the speed that was meant.

Following (`readings.js`) keeps many readings of the same notes at once: that one was on the beat and
the player is slowing down; it was half-way and they aren't; a beat went by in silence. Each note
makes some likelier and others less so, and the best so far places the next click. It can only
expect the next beat, never hear it, so in a sudden ritard its first clicks still come early.

**A saved piece is a folder** (`piece.js`): the MIDI as played, the MIDI held steady, the WAV
as it's being heard, and `piece.json`, which opens it here again just as it was. Drop the
folder, its zip or any MIDI file on the picture, or use Open in Ideas. A MIDI file dropped
while an idea is open is heard against it.

Space plays and pauses, Shift Space plays from the start, Enter keeps, Q swaps how it's
heard, R is the metronome, the arrows move by a bar and open the window out.

**Sleep**: after five minutes with nobody there (Setup) the scene dims, slows and stops,
and nothing is painted until a note, a key or the mouse. The piano stays ready.

**Detail** (Setup) is Light, Medium, High, Ultra or Auto. Auto starts modestly and
steps up while there's time to spare; late frames or a sound dropout bring it down.
Thirty frames a second is enough: a card that can't paint for every refresh paints
for every other one, steadily. Between levels the old picture melts into
the new one.

## Building

```
git clone --recursive https://github.com/10d6/flowstation && cd flowstation
instruments/piano/synthkit/tools/ci/deps.sh web   # once (Ubuntu)
tools/build.sh                                    # → dist/ ("page" skips the piano)
python3 -m http.server -d dist                    # needs a server, not file://
node --test tests/*.test.mjs                      # the musical logic
node tests/browser.cjs                            # the whole thing, in Chromium
node tests/timeline.cjs                           # pieces on a timeline, in Chromium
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
