# flowStation

A place to play. It opens on a night sky with an aurora, and what you play
moves it. Everything is caught as you go; when you like something, you start a project with it,
and it's yours as audio, MIDI and the piano's preset.

It's for the first two parts of making music: **finding ideas**, and **developing** them
into something longer and fuller. Polishing is for another DAW, from what you export.
What was decided, why, and what comes next: **[docs/DESIGN.md](docs/DESIGN.md)**.

- **Play it:** `main` is at <https://10d6.github.io/flowstation/>, and each PR
  at `https://10d6.github.io/flowstation/pr/<number>/` (linked on the PR). Pages
  has to be turned on once: Settings → Pages → Deploy from a branch →
  `gh-pages` / root.
- **With:** a MIDI keyboard (Chrome, Edge or Firefox), the computer keyboard
  (A–K play, Z/X octave, C/V touch, B/N/M pedals).

## Playing

A click or a key begins: a browser allows no sound before that, and a MIDI keyboard doesn't count. It opens for playing. **Everything you play is kept by itself**, an idea each time you pause, and the last three since you opened it are shown, under what you're playing on. It all fades while you play.

- **Play one** with its button, or press Space for the latest; ↑ and ↓ go through them. Type over a name to change it. × removes it, and Ctrl Z brings it back.
- **Show previous ideas** has all of them, from before too (it says **Show more** once there are three), twenty to a page.
- **The instrument** beside *Next idea* is what you play on. Each idea has one too, and can be heard on another; the notes stay as you played them.
  There are a Piano, String Model (violin, viola, cello and double bass), a Concert Flute, a French Horn and a Reed Organ. Each but the piano is fetched the first time you choose it. The flute and the horn play one note at a time, as their players do; their *Chords* presets play several.
  Choosing one opens all there are, with a search. Whatever you play while it's open is heard on what you've chosen.
- **Edit**, in that window, opens all of the instrument's own controls. What you change is heard at once, on what you're playing (**Hear it** plays what's on the track, or the idea). **Save as new** makes a preset of your own, kept under **Yours** in this browser; saving it again later changes the preset, and nothing that's already on it. Left unsaved, the sound stays on what you made it for. The presets that come with an instrument are never changed.
- **Multis** are several voices of an instrument as one sound: a horn section, violins in octaves, a bass under a melody. Twenty come with the instruments, last in their lists, and one goes anywhere a sound does. Some are only for part of the keyboard.
  To make one, edit any sound and press **Make multi**: that sound is its first voice. **Add voice** has the instrument's presets and your own; **Layers** says which keys each voice plays; **FX** is the room they share. It's saved like any other sound.
- **Add to new project** puts it on track 1 of a new one. Enter, or a key or pedal you've chosen in Setup, does that with the latest.
- **Start blank project** gives you four empty tracks, the first ready to record on with what you're playing on.
- **Metronome**, its tempo and the overall **Volume** are along the top, as they are in a project.

## A project

Four tracks, each a piano roll with one instrument, mute, solo and volume. It saves itself. Everything about files is in the menu at the top left, under **Files**; **New idea** there puts the project away and goes back to playing.

**Recording**

- As in any DAW: arm a track with its red dot, which chooses it too, then press Record (or Enter). A bar's counted in first, unless you turn that off under **Metronome**. Stop with Record, Enter or Space.
  **In a project, only what you record is kept.**
- With a track armed, you hear its instrument. A track is called after the idea that started it, or *Track 3*, until you name it.
- Recording over something on the same track adds to it. Round a loop, each time adds to the last. Ctrl Z takes the last one out.
- **Play and Record begin at bar 1**, or at the start of the loop. Click the bar numbers to begin somewhere else; Home goes back. Drag along them to choose a stretch to loop.

**Ideas on the tracks**

- **Ideas** opens everything you've played outside a project, by session, newest first. Drag one to a track, or use the button under it. Double-click one to rename it. Nothing is cleared unless you clear it.
- **Click an idea** to choose it. Drag it along or to another track, or use the arrow keys. Dropped on another, they **merge**. Drag its edge to trim it. Delete or Backspace removes it, and Ctrl Z brings it back. An idea you brought in is still in Ideas; a take is gone.
- **Copy** it with Ctrl C, X and V, or drag it with Alt held. **Duplicate**, or Ctrl D, puts another right after it. Drag across the bar numbers first, and all of that is for those bars, on every track and with their chords.
- **Change** it: transpose it in the key or exactly (Shift with ↑ or ↓ is a step), by octaves, or snap its notes to the chords, so the melody follows when a chord changes. **As played** takes it all off. **Quantize** draws it to the beat. The notes you played are never changed.
- One played on another instrument goes by the track's, and says so. The button under a track's name changes its instrument.
- **A project begins at bar 1.** Put something before it and that becomes bar 1; everything else moves along.

**Chords and the key**

- **Chords** go in a lane above the tracks. Click **Chords** (or press I) for the map: across are the chords of the key, and up is how full they are. The line under each is how much of what's in that bar it holds, and the ones
  that fit best are listed with the reason. Tap one to hear it with the bar, then **Place** it, double-click it, or drag it to the lane.
- The dashed outline is where the next one goes. It and the chords are dragged to move them, or by their edges to change how long they are. Click the lane to send it to another bar.
- They're held, or sound every bar, half bar or quarter note.
- **The key** is guessed from the notes, with a question mark until you set it. It never changes a note.

**Time**

- The first idea with a clear beat sets one steady tempo, or type one.
- **C makes a track the conductor**: the tempo bends as that track was played, and the others go along, beat for beat. Only one conducts, so pressing it on another takes over. Press it again, or type a tempo, for one steady tempo.
  An idea that starts a project conducts if you played it to the metronome's **Follow me**. What you record on that track later goes on setting the tempo, if the metronome's off and nothing else is sounding there.

**Files** (in the menu)

- **Open** lists every project, to open or delete, and opens ones from this computer. **Recent projects** are the last ten you used.
- **Save** makes a file of it in a folder you choose once (or a zip in Downloads), and **Export** makes WAV and MIDI.
- **Outside a project** they're for ideas: the ones you've chosen, or else the latest. Click an idea's notes to choose it, with Ctrl (⌘ on a Mac) or Shift for several. Save keeps each as a file that opens here again; Export makes a WAV of each on its instrument, a MIDI file, or both.
- A saved project is a folder: `piece.json`, which opens it here again just as it was, and the WAV and MIDI if they were exported. Drop the folder, its zip or any MIDI file on the picture, or use **Open**. An idea or a MIDI file goes with your ideas, chosen, and starts no project by itself.

**Looped projects from before there were tracks** are at the bottom of **Open**. One opens on four tracks as a project of its own, going round as it did, with its takes as versions.
The looped one stays stored as it was.

If a pedal was already down when an idea or a recording began, its MIDI starts with the pedal down.
Setup can also make the pedals stay down until they're pressed again.

## How it works

| | |
|---|---|
| **Playing** | |
| `main.js`, `input.js` | the page and its panels; the ways to play, and the keys |
| `phrases.js` | capture: notes into phrases, phrases into ideas, cutting |
| `scratch.js`, `scratch-panel.js`, `recent.js` | everything that's played, by session; its list in a project; and the ideas' own window |
| `idea-list.js`, `instruments.js`, `chooser.js`, `controls.js` | every idea there is, by pages; what there is to play on; choosing it; and what both windows have |
| `ideas.js` | hearing an idea, its tempo, and opening files |
| `engine.js`, `web/engine/` | the instrument: live, in synthkit's AudioWorklet, and rendered to audio in a worker |
| `click.js`, `listen.js`, `readings.js`, `click-panel.js` | the metronome, and finding or following the player's tempo |
| `tempo.js`, `tempo-worker.js` | the beat in free playing, and holding it steady |
| **A project** | |
| `timeline.js`, `pieces.js` | what a project is; and playing, storing and exporting it |
| `idea-files.js`, `export-window.js` | saving and exporting ideas; and asking what to export, for either |
| `workspace.js`, `roll.js` | its window, and its tracks |
| `chords.js`, `chord-panel.js` | keys and chords: naming them and how well they fit, and their lane and map |
| `change.js` | what's been asked of an idea: transposed, by octaves, to the chords |
| `quantize.js`, `quantize-panel.js` | drawing notes to the beat |
| `copying.js` | copies of ideas, chords and bars |
| `history.js` | undo |
| `loop.js` | reading looped projects from before |
| **Files** | |
| `shelf.js`, `folder.js` | the browser's databases, and the folder that's saved to |
| `files.js`, `piece.js` | WAV, MIDI and zip; and opening what was saved |
| **The scene** | |
| `feel.js` | playing into weather: how busy, how open, how warm |
| `world/` | the night sky and its aurora (`aurora.js`, `aurora-shaders.js`, `sky-shaders.js`), its stars (`night.js`, `stars.js`), and its moods and what's remembered of them (`moods.js`) |
| `detail.js`, `sleep.js` | how richly to paint: four levels, or Auto; and resting when nobody's there |
| `menu.js`, `recents.js`, `credits.js` | the menu, opening a project and About; which were used last; and what licences ask to be said |
| `editor.js`, `own-presets.js` | editing a sound with its synth's own controls; and the presets you've saved |
| `dom.js` | small helpers for the page, and settings |

(All in `web/js/`.) `instruments/` has the synths, pinned: [piano](https://github.com/10d6/piano), [string-model](https://github.com/10d6/string-model), [flute](https://github.com/10d6/flute), [horn](https://github.com/10d6/horn) and [reedorgan](https://github.com/10d6/reedorgan). Each one's own synthkit supplies its build and its worklet. `tools/synths.mjs` lists them.

Only notes are recorded, never audio: an idea is played again through the same
piano, and a project's tracks are rendered in the background so four need no more than one. Notes act at once, wind and light over seconds, the time of night
over minutes.

The sky is worked out rather than pictured. The aurora is folded curtains of light from 95 to 320 km up, green low and red high. They're the
instrument laid out across the view, so each note lights them at its pitch. The stars are
real ones, down to magnitude 7.2 (`stars.js`, made by `tools/stars.mjs` from d3-celestial's
catalogue), with the Milky Way behind them. The sky turns faster as you play, on an axis
chosen to keep the Milky Way in view.

**Background**, in the menu, has four moods (Stormy is a solar storm), the time of night, cloud, wind and mist, and how strongly the sky answers. It opens as you left it; the first time, on Still.
Where the sky can't be drawn (it needs WebGL 2) there's a picture of it, `still.jpg`, and everything else works.

**Tempo** is worked out when an idea goes in a project: where each beat fell, which changes of
tempo were meant (far enough, one way, and fast enough) and which were drift. On a track
it's held to the project's tempo, or conducts it. The feel between beats is
kept either way, and the notes themselves are never changed. An exported MIDI file carries the tempo,
so notes land on the bar lines.

**The metronome** goes with the tracks in a project, and is silent when they are. With nothing on them, Play still goes along with it. Outside a project it goes by itself: it starts with
the first note you play, which is beat one, and rests when you do. Under **Metronome** it can start right away instead.
What's played to it knows its tempo. It never goes through the piano or into a file.

It can also find the tempo from the playing (under **Metronome**). It's silent at
first, usually for eight or ten beats, and joins in once it's sure of the beat and of which one
begins the bar. **Find mine and keep it** settles
with the player over the next two bars and then stays at that tempo, to a fraction of a BPM; **Follow me** speeds up and slows
down with the player, and goes quiet to listen again when they stop. Free playing gives it nothing
to be sure of, so it stays silent. Now and then it hears half or twice the speed that was meant.

Following (`readings.js`) keeps many readings of the same notes at once: that one was on the beat and
the player is slowing down; it was half-way and they aren't; a beat went by in silence. Each note
makes some likelier and others less so, and the best so far places the next click. It can only
expect the next beat, never hear it, so in a sudden ritard its first clicks still come early.

**Keys** are listed under Setup. Most letters play the piano, so the shortcuts are Q, R, I and those with Ctrl, Shift or Alt.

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
tools/build.sh                                    # → dist/, with Python 3 ("page" skips the synths)
python3 -m http.server -d dist                    # needs a server, not file://
node --test tests/*.test.mjs                      # the musical logic
node tests/browser.cjs                            # the whole thing, in Chromium
node tests/ideas.cjs                              # the ideas' window and choosing instruments, in Chromium
node tests/synths.cjs                             # every synth, in Chromium
node tests/presets.cjs                            # editing and saving sounds, in Chromium
node tests/multis.cjs                             # several voices as one sound, in Chromium
node tests/menu.cjs                               # the menu, in Chromium
node tests/timeline.cjs                           # pieces and their tracks, in Chromium
node tests/copying.cjs                            # copying, in Chromium
node tests/change.cjs                             # transposing and snapping, in Chromium
```

To move to a newer synth, such as the Piano: `git -C instruments/piano checkout <commit>`, then
`git submodule update --init --recursive`, and commit.

## Credits

They're in the app under **About**, with the licences in full (`credits.js`).

The pianos are modelled from recordings: the Salamander Grand Piano V3 by
Alexander Holm ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)), The
bitKlavier Grand by Daniel Trueman and others
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), prepared piano
samples by Kurt James Werner (CC BY 3.0), the University of Iowa Musical
Instrument Samples and the Versilian Community Sample Library. What was changed,
and the details: [Piano's README](https://github.com/10d6/piano#measurement-data).

String Model uses room responses from [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE) (Versilian Studios, CC0) and the starts of notes from the
[Karoryfer x bigcat cello](https://github.com/sfzinstruments/karoryfer-bigcat.cello) (CC0, played by Kamila Borowiak), and was fitted to Good-sounds
(Music Technology Group, Universitat Pompeu Fabra, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)), to two sets of bowed-string measurements by A. Lampis, V. Chatziioannou and A. Mayer
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) and to the Iowa samples. [Its README](https://github.com/10d6/string-model#credits) has the details.
The flute and the horn were fitted to measurements of the Iowa samples. They and the reed organ have no recordings in them.

The stars are from [d3-celestial](https://github.com/ofrohn/d3-celestial) (Olaf Frohn, BSD 3-Clause). Parts of the piano's sound follow Chromium's Web Audio
(Google and Apple, BSD 3-Clause), and it's built with the musl C library (Rich Felker and others, MIT).
