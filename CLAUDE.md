# flowStation: notes for Claude

A place to find musical ideas and develop them. It isn't for polishing: that's for
another DAW, from an export. The owner plays it from
the preview link on each PR and gives feedback; Claude writes the code and opens
PRs. README.md says what it does and how it's put together.

**docs/DESIGN.md is where it's going**: the workspace for developing ideas, decided
and being built step by step. It was revised on 28 December 2026: four ordinary piano roll tracks, a chord track and scratch, familiar unless
there's a reason. The four tracks, scratch, recording, conducting tracks, chords, copying, and transposing and snapping an idea are there; playing a chord to choose it is next (the order is at the end of it). Read it before designing or building anything for pieces, tracks,
chords or the timeline.

## What to protect

1. **Playing comes first, and developing is as engaging as playing.** Outside a piece, playing puts
   the interface away. The timeline, piano roll and chords belong to the workspace
   for developing. No waveform editing, automation or effects, and no mixing beyond
   mute, solo and volume. A new control has to earn its place.
2. **The person names the change; the app carries it out.** Guess, say why, and be
   easy to overrule. Don't write music for them unasked, or suggest what comes next.
3. **Nothing good gets lost.** Outside a piece, capture is always on; in one, Record decides. Cuts only move an idea's
   ends; the notes around it stay. Changes are settings beside the notes. Scratch is only
   cleared by hand.
4. **Motion is the quality bar**, more than detail. Nothing jumps: values ease
   (feel.js), things have weight (springs in lake.js), strokes are fixed to what
   they paint. A note shows on the next frame.
5. **Sound comes first.** Nothing the page does may disturb the audio thread.
   Thirty steady frames a second are enough for the owner; richness comes before sixty.
   On Auto the scene drops detail by itself when frames are slow or the sound
   drops out; a level chosen by hand is left alone. Nothing may grow with how long, or how much, someone plays.
6. **Silence looks beautiful too.** No flashing; honour reduced motion.

## Boundaries

- Two ways of being there. **Playing** (no piece open, how it starts): everything's kept in scratch, and `recent.js` shows the last three. **A piece**: arm a track and record; what's played without Record is not kept, on purpose
  (the owner found always recording too extreme: it meant guessing what each recording was for). The window stays put in a piece; playing fades the interface only outside one.
- A recording is one phrase from Record to Stop (`tracker.hold`), or one for each time round a loop, and goes on the armed track (`take` in workspace.js). On top of something it merges. Ideas are put away in a piece until they're asked for.
  Nothing is put `aside` by hand any more; the list is still read, shown in Ideas and saved, since older pieces have things in it.
- One track can conduct (`lead` in timeline.js): the tempo map is made from everything on it (`timing`), and made again when that changes (`follow`). Places are in beats, so nothing else has to change.
  Pieces from before followed one idea (`conductor.id`, no `lead`) and still do. A take uses its own timing only on that track, with the metronome off and nothing else sounding; otherwise it was played to the piece's beats, and those are what count.
- Looped pieces, from before there were tracks, are only read (`loop.js`), and opened on tracks as a copy (`openLooped` in main.js, `fromLooped`), which remembers it (`looped`). They stay stored untouched. How they were made is in `tests/looped.mjs`.
- Clicking the scenery plays nothing for now (`input.water` isn't connected). The owner may want it back.
- In a piece the metronome goes only with the tracks (and the count-in). Play works with nothing on them (`open` in pieces.js), until it's stopped. Outside one it goes by itself (`keepTime` in workspace.js): from the first note, which is beat one, or right away. On and silent has to say why (`timing`).
- Only an idea played to "Follow me" (`followed`) makes its track conduct when it starts a piece. Anything else is steady until C is pressed: not "Find mine and keep it", though its beats bend while it settles, nor free playing.
- Controls are the same in every world. Scenery is never something to click; it
  may react (`kept`). No counts or badges on the menu.
- A world gets `note`, `release`, `setPedal`, `kept` and a `Feel`. It knows nothing of
  sound or phrases, so a new world touches only `web/js/world/`.
- Steady is a way of playing an idea back and saving it; its events are never rewritten. It never
  quantises: only beats move. If the beat isn't clear, say so rather than guess.
- A piece (`timeline.js`) has four tracks, always, with one instrument each, and places in beats from bar 1. What's put before bar 1 becomes bar 1 (`begin`, called by `pieces.touch`).
  It has one steady tempo (`tempo`), or it follows a track's timing (`steady: false`, `lead`, `conductor`). Pieces from before there was a `tempo` go on sounding as they did.
  Its timing is kept in the piece, so taking that idea off changes nothing. Add never covers anything; dropping an idea on another merges them. Changes go through `pieces.touch`. It's played from audio rendered in the background, never
  from another live piano.
- Everything played outside a piece goes to scratch (`scratch.js`) as each phrase ends, stored once, in a database of its own. On a track it's a copy. Names are `nameFor`'s. Nothing is cleared by itself.
- **Previews share the browser's storage with the live page.** Never raise the version of the `flowstation` database, change what's in it, or clear anything of someone's from a preview.
- The metronome's accent is beat one. What's played to it keeps its bar (`onBar`: the first beat given begins one),
  and a first note a little early still belongs to the bar it was meant for. There's one metronome with one switch,
  whether it's running by itself or going by a piece's beats.
- The metronome can find its tempo by listening (`listen.js`): silent until it's sure, since a wrong start is worse than
  a late one. It only has the past to go by; `tempo.js` reads a whole idea afterwards. Tune one without the other.
  Following (`readings.js`) weighs many readings of the notes. Judge changes on uneven, amateur playing and on
  ritards, not only on even tunes: what suits a machine's timing does worst for a person's.
- Tracks are called after their instrument, unless they've been given a name (`nameOf`).
- Quantizing (`quantize.js`) is only ever asked for, and is a setting beside the notes (`quant`), applied as
  they're played, shown or written out. The notes themselves are never changed.
  An early note belongs to the beat it was meant for.
- Save writes a piece's `piece.json` alone; audio and MIDI are Export's.
- Everything done to a piece goes through `pieces.touch` (to an idea from before scratch, `ideas.touch`), which is what makes it undoable
  (`history.js`). A new field that can be changed goes in its `FIELDS`.
- Notes come from playing, never from drawing them in. (Chords are placed by hand.)
- **Chords** (`chords.js`, no page code; `chord-panel.js` shows them): only one sounds at once, its notes struck together and held (`struckTogether`: a sound's arpeggiator is left off), once or every bar, half bar or beat (`chordTrack.every`), and none is ever placed unasked. The key never changes a note. While it's not set it's guessed
  from the notes alone, never the chords, so placing one doesn't move the map it came from. The map stays put: what fits only moves the lines on it. A chord on its own gives the piece a steady tempo.
  Where the next goes (`spot`) is moved and stretched by the same code as a chord, and only moves by itself when one's placed or deleted, never because something else was chosen (the owner found that unpredictable).
  Trying one (`chord` and `until` in `pieces.play`) is heard on the player's piano, borrowed, and leaves the piece and the playhead as they were.
- The playhead always shows where Play and Record will begin (`begins` in workspace.js): bar 1 or the loop's start, unless it was put somewhere by hand (`from`). Nothing else may leave it anywhere else once it's stopped.
- **Changes to an idea** (`change.js`) are a setting on the version (`change`), applied last in `beatsOf`; replace it, never write into it, since copies share it. It keeps the key it was made in: nothing about the piece's key, set or guessed, may change a note. Ask `notesIn` for `{ snap: false }` when choosing chords or guessing the key.
- **Copies** (`copying.js`): what's copied is a clip on no piece, and a copy shares nothing that changes with what it's from (`from` only says what that was). Copies merge only where notes are struck over each other (`struck`), so one that's ringing on doesn't swallow the next.
- A take or an idea starts with the pedals as they stood, even if they went down before it.
- `piece.json` holds everything needed to open a piece again, notes and all. Add to it; never drop or rename a
  field, and go on reading old ones. Opening never replaces an idea that differs.
- `phrases.js`, `loop.js`, `timeline.js`, `chords.js`, `copying.js`, `change.js`, `scratch.js`, `quantize.js`, `history.js`, `listen.js`, `readings.js`, `files.js`, `piece.js`, `tempo.js`, `sleep.js` and `feel.js` have no page code, and have tests.
- The instrument is used as built: worklet and wasi.js come from the piano's own
  pinned synthkit, so they always match its WebAssembly. Don't fork them here.
- New scenery goes in at every level of detail (`LEVELS` in lake.js
  and photo.js), and should
  answer the playing somehow: weather, wind, the turning sky. Notes don't touch the
  water unless it's raining (the owner's choice).
- The night sky's stars and how they turn are shared (`night.js`). `reach` is how far up a world's view a click plays.
- A world is also `step`, `draw`, `setDetail`, `takeGpu`, `ready` and `end`. `main.js` fades from one
  to the next once it's `ready`, playing to both. Slow setting-up goes in `jobs`, a piece a frame.
- `noise.js` has the same noise in JavaScript and GLSL. Change both or neither.

## Checking

Open PRs against `main`, not on top of another PR: a stacked one can be merged without reaching `main`.

`tools/build.sh page && node --test tests/*.test.mjs && node tests/browser.cjs && node tests/timeline.cjs && node tests/copying.cjs && node tests/change.cjs`.
Look at the screenshots in `test-out/` after any visual change. The workspace
has no GPU, so frame times there say nothing about a real one.
