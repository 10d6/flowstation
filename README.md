# flowStation

A place to play. You choose the weather, a painted lake opens, and what you play
moves it. Everything is caught as you go; when you like something, you start a piece with it,
and it's yours as audio, MIDI and the piano's preset.

It's for the first two parts of making music: **finding ideas**, and **developing** them
into something longer and fuller. Polishing is for another DAW, from what you export.
Pieces can be put together on four tracks. What comes next (transformations, versions and names for sections)
is designed but not built yet:
**[docs/DESIGN.md](docs/DESIGN.md)**.

- **Play it:** `main` is at <https://10d6.github.io/flowstation/>, and each PR
  at `https://10d6.github.io/flowstation/pr/<number>/` (linked on the PR). Pages
  has to be turned on once: Settings → Pages → Deploy from a branch →
  `gh-pages` / root.
- **With:** a MIDI keyboard (Chrome, Edge or Firefox), the computer keyboard
  (A–K play, Z/X octave, C/V touch, B/N/M pedals).

## Playing

It opens for playing. **Everything you play is kept by itself**, an idea each time you pause, and your last three are in the corner. They fade while you play.

- **Click one to hear it**, or press Space for the latest. × removes it, and Ctrl Z brings it back.
- **Start a piece** puts it on track 1 of a new one. Enter, or a key or pedal you've chosen in Setup, does that with the latest.
- **Blank piece** gives you four empty tracks, the first ready to record on with the piano you've chosen.

## A piece

Four tracks, each a piano roll with one instrument, mute, solo and volume. It saves itself, under **Pieces**. **Done** goes back to playing.

- **Record as in any DAW**: arm a track with its red dot, which chooses it too, then press Record (or Enter). A bar's counted in first, unless you turn that off under **Metronome**. Stop with Record, Enter or Space, and the playhead goes back to where you began.
  **In a piece, only what you record is kept.**
- Recording over something on the same track adds to it. Round a loop, each time adds to the last. Ctrl Z takes the last one out.
- With a track armed, you hear its instrument.
- **Play and Record begin at bar 1**, or at the start of the loop. Click the bar numbers to begin somewhere else; Home goes back.
- **Change** an idea that's chosen: transpose it in the key or exactly (Shift with ↑ or ↓ is a step), by octaves, or snap its notes to the chords, so the melody follows when a chord changes. **As played** takes it all off; the notes you played are never changed.
- **Copying**: Ctrl C, X and V for the idea or chord that's chosen, or drag it with Alt held. **Duplicate**, or Ctrl D, puts another right after it. Drag across the bar numbers first, and all of it is for those bars, on every track and with their chords.
- **Chords** go in a lane above the tracks. Click **Chords** (or press H) for the map: across are the chords of the key, and up is how full they are. The line under each is how much of what's in that bar it holds, and the ones
  that fit best are listed with the reason. Tap one to hear it with the bar, then **Place** it, double-click it, or drag it to the lane. The dashed outline is where the next one goes. It and the chords are dragged to move them, or by their edges to change how long they are; click the lane to send it to another bar. Chords are held, or sound every bar, half bar or quarter note.
- **The key** is guessed from the notes, with a question mark until you set it. It never changes a note.
- **C makes a track the conductor**: the tempo bends as that track was played, and the others go along, beat for beat. Only one conducts, so pressing it on another takes over. Press it again, or type a tempo, for one steady tempo.
  An idea that starts a piece conducts if you played it to the metronome's **Follow me**. Any other goes at one steady tempo until you press C. What you record on that track later goes on setting the tempo, if the metronome's off and nothing else is sounding there.
- **Ideas** opens everything you've played outside a piece, by session, newest first. Drag one to a track, or use the button under it. Double-click one to rename it. Nothing is cleared unless you clear it.
- **Click an idea** to choose it. Drag it along or to another track, or use the arrow keys. Dropped on another, they **merge**. Drag its edge to trim it. Delete or Backspace removes it, and Ctrl Z brings it back. An idea you brought in is still in Ideas; a take is gone.
- **It begins at bar 1.** Put something before bar 1 and that becomes bar 1; everything else moves along.
- An idea played on another instrument goes by the track's, and says so. The list under a track's name changes its instrument.
- Drag along the bar numbers to choose a stretch to loop.
- **Save** makes a file of it in a folder you choose once (or a zip in Downloads), and **Export** makes WAV and MIDI.

**Looped pieces from before there were tracks** are at the bottom of **Pieces**. One opens on four tracks as a piece of its own, going round as it did, with its takes as versions.
The looped one stays stored as it was.

If a pedal was already down when an idea or a recording began, its MIDI starts with the pedal down.
Setup can also make the pedals stay down until they're pressed again.

## How it works

| | |
|---|---|
| `web/js/phrases.js` | capture: notes into phrases, phrases into ideas, cutting |
| `web/js/feel.js` | playing into weather: how busy, how open, how warm |
| `web/js/world/` | the lake, drawn two ways: painted (`lake.js`, `shaders.js`) and as a photograph (`photo.js`, `photo-shaders.js`). They share the weather (`moods.js`) and the willow and reeds (`plants.js`) |
| `web/js/engine.js` | the instrument: live, and playing ideas back, in synthkit's AudioWorklet; rendered to audio in a worker (`web/engine/render.js`) only while saving |
| `web/js/detail.js` | how richly to paint: four levels, or Auto |
| `web/js/tempo.js` | the beat in free playing, and holding it steady (runs in `tempo-worker.js`) |
| `web/js/change.js` | what's been asked of an idea: transposed, by octaves, to the chords |
| `web/js/copying.js` | copies of ideas, chords and bars |
| `web/js/chords.js`, `chord-panel.js` | keys and chords: naming them and how well they fit, and their lane and map |
| `web/js/timeline.js`, `pieces.js` | pieces: what they are, and playing, storing and exporting them |
| `web/js/scratch.js`, `scratch-panel.js` | everything that's played, by session, and its list |
| `web/js/workspace.js`, `roll.js` | the window for one, and its tracks |
| `web/js/ideas.js`, `shelf.js`, `folder.js` | hearing an idea, its tempo, opening files, and where things are stored |
| `web/js/loop.js` | reading looped pieces from before |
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

**Tempo** is worked out when an idea goes in a piece: where each beat fell, which changes of
tempo were meant (far enough, one way, and fast enough) and which were drift. On a track
it's held to the piece's tempo, or conducts it. The feel between beats is
kept either way, and the notes themselves are never changed. An exported MIDI file carries the tempo,
so notes land on the bar lines.

**The metronome** (`click.js`) goes with the tracks in a piece, and is silent when they are. With nothing on them, Play still goes along with the metronome. Outside a piece it goes by itself: it starts with
the first note you play, which is beat one, and rests when you do. Under **Sound** it can start right away instead.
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

**A saved piece is a folder**: `piece.json`, which opens it here again just as it was, and the WAV and MIDI
if they were exported. Drop the folder, its zip or any MIDI file on the picture, or use Open under Pieces (`piece.js`).

Space plays and pauses, Shift Space plays from the start, Enter records, Q is a track's own timing or a
steady tempo, R is the metronome, and the arrows move by a bar.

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
node tests/timeline.cjs                           # pieces and their tracks, in Chromium
node tests/copying.cjs                            # copying, in Chromium
node tests/change.cjs                             # transposing and snapping, in Chromium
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
