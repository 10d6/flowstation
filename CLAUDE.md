# flowStation: notes for Claude

A place to find musical ideas and develop them. It isn't for polishing: that's for
another DAW, from an export. The owner plays it from
the preview link on each PR and gives feedback; Claude writes the code and opens
PRs. README.md says what it does and how it's put together.

**docs/DESIGN.md says what was decided, why, and what's next**, in order. Read it before designing or building anything for projects, tracks,
chords or the timeline, and keep it true: when something's built or changed, move it or change it there, and in README.md if a player would notice.

**Words:** people see *project*; the code, the files and the databases say `piece`, from before (`pieces.js`, `piece.json`), and stay that way.

## What to protect

1. **Playing comes first, and developing is as engaging as playing.** Outside a project, playing puts
   the interface away. The timeline, piano roll and chords belong to the workspace
   for developing. No waveform editing, automation or effects, and no mixing beyond
   mute, solo and volume. A new control has to earn its place.
2. **The person names the change; the app carries it out.** Guess, say why, and be
   easy to overrule. Don't write music for them unasked, or suggest what comes next.
3. **Nothing good gets lost.** Outside a project, capture is always on; in one, Record decides. Cuts only move an idea's
   ends; the notes around it stay. Changes are settings beside the notes. Scratch is only
   cleared by hand.
4. **Motion is the quality bar**, more than detail. Nothing jumps: values ease
   (feel.js), light spreads and lingers. A note shows on the next frame.
5. **Sound comes first.** Nothing the page does may disturb the audio thread.
   Thirty steady frames a second are enough for the owner; richness comes before sixty.
   On Auto the scene drops detail by itself when frames are slow or the sound
   drops out; a level chosen by hand is left alone. Nothing may grow with how long, or how much, someone plays.
6. **Silence looks beautiful too.** No flashing; honour reduced motion.

## Boundaries

**Playing, and a project**

- **Playing** (no project open, how it starts): everything's kept in scratch, and `recent.js` shows what's next and the last three of this visit (`lately`), or all by pages (`idea-list.js`). **A project**: arm a track and record; what's played without Record is not kept, on purpose
  (the owner found always recording too extreme: it meant guessing what each recording was for). The window stays put in a project; playing fades the interface only outside one.
- Everything played outside a project goes to scratch (`scratch.js`) as each phrase ends, stored once. On a track it's a copy. Names are `nameFor`'s. Nothing is cleared by itself.
- A recording is one phrase from Record to Stop (`tracker.hold`), or one for each time round a loop, and goes on the armed track (`take` in workspace.js). On top of something it merges.
- A take or an idea starts with the pedals as they stood, even if they went down before it.
- Notes come from playing, never from drawing them in. (Chords are placed by hand.)
- **Shortcuts:** every letter but Q, R and I plays the piano or changes how it plays, and so do `;` and `'` (`KEYS` and `PEDALS` in input.js). Those three are used. Anything new needs Ctrl, Shift with an arrow, or a button. What's chosen on the tracks comes before selected text.
- Clicking the scenery plays nothing for now (`input.water` isn't connected). The owner may want it back.

**The timeline**

- A project (`timeline.js`) has four tracks, always, with one instrument each, and places in beats from bar 1. What's put before bar 1 becomes bar 1 (`begin`, called by `pieces.touch`).
  Tracks are called by their own name, or the idea's that was put there first (`called`, set in `bring`), or *Track 3* (`nameOf`): never their instrument's, which can change. Ideas are called by date and time (`nameFor`), for the same reason. It's played from audio rendered in the background, never from another live piano.
- It has one steady tempo (`tempo`), or one track conducts (`steady: false`, `lead`): the tempo map (`conductor`) is made from everything on that track (`timing`), and made again when that changes (`follow`). Places are in beats, so nothing else has to change.
  The map is kept in the project, so taking what gave it off the track changes nothing.
- Only an idea played to "Follow me" (`followed`) makes its track conduct when it starts a project. Anything else is steady until C is pressed: not "Find mine and keep it", though its beats bend while it settles, nor free playing.
  A take uses its own timing only on the conducting track, with the metronome off and nothing else sounding; otherwise it was played to the project's beats, and those are what count.
- `volume` is stored as it always was (`gainOf`: 0.8 is as played, and it may be past 1). How far a slider has to move is `sliderOf` and `volumeAt`, and can change without changing how anyone's project sounds.
  It's for what's played live on the armed track too, what's being chosen for a track, and a chord that's tried (`level` in engine.js): a track sounds as loud played as it does played back.
- Add never covers anything; dropping an idea on another merges them.
- The playhead always shows where Play and Record will begin (`begins` in workspace.js): bar 1 or the loop's start, unless it was put somewhere by hand (`from`). Nothing else may leave it anywhere else once it's stopped.
- **Copies** (`copying.js`): what's copied is a clip on no project, and a copy shares nothing that changes with what it's from (`from` only says what that was). Copies merge only where notes are struck over each other (`struck`), so one that's ringing on doesn't swallow the next.

**Changes are settings beside the notes**

- Quantizing (`quant`) and changes (`change`) are only ever asked for, and are applied as notes are played, shown or written out. The notes themselves are never changed. An early note belongs to the beat it was meant for.
- `change` (`change.js`) is applied last in `beatsOf`. Replace it, never write into it, since copies share it. It keeps the key it was made in: nothing about the project's key, set or guessed, may change a note. Ask `notesIn` for `{ snap: false }` when choosing chords or guessing the key.
- Steady is a way of hearing, too: it never quantises, only beats move. If the beat isn't clear, say so rather than guess.
- Everything done to a project goes through `pieces.touch` (to an idea from before scratch, `ideas.touch`), which is what makes it undoable (`history.js`). A new field that can be changed goes in its `FIELDS`.

**Chords** (`chords.js`; `chord-panel.js` shows them)

- Only one sounds at once, its notes struck together and held (`struckTogether`: a sound's arpeggiator is left off), once or every bar, half bar or beat (`chordTrack.every`). None is ever placed unasked. A chord on its own gives the project a steady tempo.
- The key never changes a note. While it's not set it's guessed from the notes alone, never the chords, so placing one doesn't move the map it came from. The map stays put: what fits only moves the lines on it.
- Where the next goes (`spot`) is moved and stretched by the same code as a chord, and only moves by itself when one's placed or deleted, never because something else was chosen (the owner found that unpredictable).
- Trying one (`chord` and `until` in `pieces.play`) is heard on the player's piano, borrowed, and leaves the project and the playhead as they were.

**The metronome and tempo**

- There's one metronome with one switch. In a project it goes only with the tracks (and the count-in); Play works with nothing on them (`open` in pieces.js), until it's stopped. Outside one it goes by itself (`keepTime` in workspace.js): from the first note, which is beat one, or right away. On and silent has to say why (`timing`).
- Its accent is beat one. What's played to it keeps its bar (`onBar`: the first beat given begins one), and a first note a little early still belongs to the bar it was meant for.
- It can find its tempo by listening (`listen.js`): silent until it's sure, since a wrong start is worse than a late one. It only has the past to go by; `tempo.js` reads a whole idea afterwards. Tune one without the other.
  Following (`readings.js`) weighs many readings of the notes. Judge changes on uneven, amateur playing and on ritards, not only on even tunes: what suits a machine's timing does worst for a person's.

**What's stored**

- **Previews share the browser's storage with the live page.** Never raise the version of the `flowstation` database, change what's in it, or clear anything of someone's from a preview. (Projects, scratch and presets have databases of their own: `shelf.js`.)
- `piece.json` holds everything needed to open a project again, notes and all. Add to it; never drop or rename a field, and go on reading old ones. Opening never replaces an idea that differs. Save writes it alone; audio and MIDI are Export's.
- **Kept for projects from before**, and not to be tidied away: `aside` (nothing's put there by hand any more, but it's read, shown in Ideas and saved); following one idea (`conductor.id` with no `lead`); no `tempo`; versions with arrows and Layer (from looped takes).
- Looped projects are only read (`loop.js`), and opened on tracks as a copy (`openLooped` in main.js, `fromLooped`), which remembers it (`looped`). They stay stored untouched. How they were made is in `tests/looped.mjs`.
- An idea's file is a `piece.json` too, in the format from before there were tracks (`ideaFile` in piece.js writes it, `ideaOf` reads it): the same rules go for it. `idea-files.js` writes them, for `recent.targets`: what's chosen and in sight, or else the latest.

**The code**

- These have no page code, and have tests: `phrases.js`, `loop.js`, `timeline.js`, `chords.js`, `copying.js`, `change.js`, `scratch.js`, `quantize.js`, `history.js`, `listen.js`, `readings.js`, `files.js`, `piece.js`, `tempo.js`, `sleep.js`, `feel.js`, `recents.js`, `instruments.js`, `idea-list.js`, `own-presets.js` and `world/moods.js`.
- **Instruments** (`instruments.js`) are synths with presets in groups. A sound is `{ name, patch }` and its patch says which synth. All choosing goes through the one window (`chooser.js`); while it's open `work.sounding` lends what's being chosen to the player, except while recording. What's for playing is kept as `sound`, a preset's id, which the live page reads too, or as `own`, a whole sound, if it was made here.
- The synths are used as built (`tools/synths.mjs` lists them): each one's worklet and wasi.js come from its own pinned synthkit, so they always match its WebAssembly. Don't fork them here. A new one needs that line, a submodule, its credits, and `ALONE` in chords.js if it plays one note at a time.
- **Live** (`engine.js`), each synth has an audio context of its own, so starting one (a tenth of a second or more of its audio thread) never interrupts another. The piano's is also the tracks' and the metronome's, and is never suspended. The others are fetched when first wanted, suspended once they've rung out, and no more than three are kept.
  **Editing** (`editor.js`): a synth's own page runs in a frame as in a plugin's window, and flowStation is the plugin. It's packed by its own kit (`pack.py`), with `web/engine/edit.js` and `edit.css` put in; don't copy its controls here. What it says it has is its `savePatch`. Own presets (`own-presets.js`) are never written into, since ideas and tracks may hold the same patch.
  **Multis** (`isMulti`): a sound's `patch` can be synthkit's multi instead. Only what loads one (`engine.js`, `render.js`), `editor.js` and `struckTogether` need to know; look for a voice's settings in its `parts`, never in `patch.params`. After a multi, one voice is sent as a multi of one, or the others would stay.
  Nothing switches to a synth that isn't there yet: ask `has`, and `bring` it first. A preset's id says its synth (`french-horn/Solo/heroic`), except the piano's, which the live page knows.

**The scene**

- Scenery is never something to click; it may react (`kept`). No counts or badges on the menu.
- **The menu** (`menu.js`) is one button; files, settings and About go under it, not in the window. What was used last is kept with the settings (`recents.js`), never written into a project.
  Esc puts things away but never leaves a project: a full-screen browser uses it too.
- Anything from somebody else (recordings, data, code) is credited in `credits.js` and README.md, in the words its licence asks for.
- There's one world, the aurora; the owner had the painted lake and the photograph taken out (1 January 2027). It gets `note`, `release`, `setPedal`, `kept` and a `Feel`. It knows nothing of sound or phrases, and nothing outside `web/js/world/` knows how it's drawn.
  It's also `step`, `draw`, `setDetail`, `takeGpu`, `ready` and `end`. `main.js` fades it in once it's `ready`. Slow setting-up goes in `jobs`, a piece a frame. (`reach`, how far up its view a click plays, waits with `input.water`.)
- If it can't be drawn, `failed` puts `still.jpg` there and `world` is null, for good: nothing may take it for granted. If the sky's look at Still changes, make the picture again.
- New scenery goes in at every level of detail (`LEVELS` in aurora.js), and should answer the playing somehow: weather, wind, the turning sky.
- Background is kept as `background` (`moods.js`). The `look`, `mood` and `light` settings are from before, and the live page may still read them: leave them be.
- The first page waits for a click or a key, since no browser allows sound before one. The ideas' window is there too, faint and `inert`, and comes up with that click. Nothing else goes there.

## Checking

Open PRs against `main`, not on top of another PR: a stacked one can be merged without reaching `main`.

`tools/build.sh page && node --test tests/*.test.mjs && node tests/browser.cjs && node tests/menu.cjs && node tests/ideas.cjs && node tests/synths.cjs && node tests/presets.cjs && node tests/multis.cjs && node tests/timeline.cjs && node tests/copying.cjs && node tests/change.cjs`.
The browser ones take minutes each without a graphics card, and don't share a machine well: one at a time. A check may never depend on how fast it runs, since GitHub's are slower still. Wait for the PR's build and preview before handing it over.
Look at the screenshots in `test-out/` after any visual change. The workspace
has no GPU, so frame times there say nothing about a real one.
