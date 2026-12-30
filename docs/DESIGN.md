# Developing ideas: the design

flowStation has been a place to **find** ideas. This is the design for making it a place to
**develop** them too: from one phrase you like to a longer, fuller piece worth taking elsewhere.

**Revised 28 December 2026: fewer inventions.** After playing with the first two steps, the owner found the design ignored too many conventions.
The workspace is now four ordinary piano roll tracks and a chord track, at one steady tempo. The scratch track is the one new idea, and the one to get right.
Gone: the combo track (several parts in one roll), the rhythm track, and bars before bar 1. [What changed](#what-changed) has all of it.

**Revised again 29 December 2026: recording is asked for.** Always recording, inside a piece too, was too extreme: it kept forcing the app to assume what each recording was for. Now everything is kept only while playing outside a piece.
Inside one it works as any DAW does: arm a track, press Record. Hearing whether an idea works needs it in its place anyway. The way through is to start a piece from an idea you like, on track 1, and develop it from there.

README.md describes the app as it is today. This document says where it's going, and is meant to be enough for someone new to design and build from.

How to read it:

- Anything not marked is **decided** by the owner.
- **Proposed** marks a default suggested while designing. Use it, but expect it to be tested or changed.
- What the owner was asked, and answered, is [at the end](#answered).

Contents: [Purpose](#purpose) · [Principles](#principles) · [Words](#words) · [The workspace](#the-workspace) ·
[Scratch](#scratch) · [Sessions](#sessions) · [Tracks](#tracks) · [Time](#time) · [Key](#key) · [Chord track](#chord-track) ·
[Finding chords](#finding-chords) · [Transformations](#transformations) · [Copies and versions](#copies-and-versions) · [Sections](#sections) ·
[Recognizing played chords](#recognizing-played-chords) · [Not now](#not-now) · [What changed](#what-changed) · [Building it](#building-it) ·
[Answered](#answered)

## Purpose

Making music has at least three phases:

| Phase | What happens | Where |
|---|---|---|
| **Generating** | Playing until something is worth keeping | flowStation, today |
| **Developing** | Trying harmonies, variations and structure; listening, comparing, revising | flowStation, this design |
| **Polishing** | Mixing, automation, detailed editing | Another DAW, from an export |

Most tools are strongest at polishing, and pull people towards it too early. flowStation is where you
**decide**, before the DAW where you produce. Developing has to be as engaging as playing: the person works
directly on what matters at that stage, makes variations quickly, and can organize and hear them painlessly.

### Who it's for

Two people to test every decision against. They start from different places, and so do others, so the app
never asks what kind of composer someone is.

- **A pop or rock songwriter** has a verse melody and two chords, and needs a chorus. The hook stays put while
  its surroundings change. They need contrast between sections, and to hear the handoff from one to the next.
- **A classical or film composer** has a theme that must pass through several emotions. The theme keeps
  changing: harmony, mode, speed, register. They need its moods side by side.

The owner's own way of working is a third: a melody over a very sparse bass, with the harmony left vague, looking
mainly to go on *horizontally* (what else happens in time) rather than *vertically* (what else sounds at once).

## Principles

1. **The person names the change, and the app carries it out.** "Transpose up a third" passes. "Vary this" doesn't.
   Suggestions of what to write next are an easy way out, and make people less engaged. A tool is a faster way to do
   something the person already understands.
2. **Good defaults, never limits.** The app guesses, says why, and is easily overruled. A guess stops moving once
   it's been touched. Genre, key and fit put choices in order; they never hide them for good.
3. **Hearing is the test.** Any choice can be heard with the idea at once, in context, and compared with another.
4. **Nothing is chosen for you.** Chords aren't added and melodies aren't changed unless asked for.
5. **Deciding can wait.** Gaps in the chord track, an unset key and an unnamed piece are all fine.
6. **What was played is never rewritten.** Every change is a setting kept beside the notes, as quantizing already is,
   and *As played* takes them all off.
7. **Work horizontally.** A few parts at most, and looping is for a purpose, such as comparing, rather than for piling up layers.
8. **Playing still comes first.** Outside a piece, playing puts the interface away. In one, the tracks stay.
9. **Familiar unless there's a reason.** Someone who has used any other music software should know what the tracks, the tempo and the bars do without being told.
   Anything unusual has to be worth learning. Scratch is; it's where the app is different on purpose.

## Words

| Word | Meaning |
|---|---|
| **Idea** | A stretch of playing, bounded by pauses. It stays one object wherever it's put |
| **Track** | One of four rows in a piece, each a piano roll with one instrument |
| **Copy** | An idea placed somewhere else. Independent of the original |
| **Version** | An alternative to an idea, in the same place. One is heard at a time |
| **Section** | A named stretch of the piece: Verse, Hopeful |
| **Piece** | What's on the four tracks and the chord track |
| **Scratch** | Everything that's been played, whether or not it's used |
| **Session** | A stretch of playing in scratch, from starting to closing the app or changing piece |

## The workspace

![Four tracks, the chord track and scratch](design/four-tracks.png)

A drawing to go by, not a finished design. Its music is made up.

From top to bottom: the piece's name, tempo and Play; the bar numbers; the **chord track**; and **four tracks**, all on one timeline.

**Scratch is beside them**, down the right. It isn't on the timeline, since what's in it has no place yet, and a list by date and session needs height, which four tracks above one another don't leave.

- **It opens for playing**, without tracks. The last three ideas are in the corner, small, and fade while playing, until one starts a piece. **Blank piece** starts an empty one, its first track chosen, armed, and with the piano that was being played.
- **All four tracks are always there** in a piece. One with nothing on it is only a line. **Done** closes the piece and goes back to playing.
- **The ideas are put away** in a piece, behind a button. They open down the right, since a list by date and session needs height.
- **It saves itself** from the first thing on a track, and names itself; renaming is easy and never asked for.
- Tracks are made taller together, by one slider. Proposed: any one can be opened out by itself, if that's missed. The chord track closes up to a line.

## Recording

- **Arm a track, press Record.** One track at a time. The armed track's instrument is what's heard while playing.
- A bar is counted in, which can be turned off. On an empty piece with the metronome off there's none: it begins at once, in the player's own time.
- **Playing and recording begin at bar 1, or at the start of the loop**, unless the playhead's been put somewhere by clicking the bar numbers. The playhead goes back there when it stops, so it always shows where the next will begin. Home, the loop and pasting put it back to the beginning. *(Asked for by the owner.)*
- The metronome goes only with the tracks, when they play or are recorded to.
- From Record to Stop is one idea, whatever pauses are in it. The playhead goes back to where it began.
- **On top of something it merges**, and round a loop each time adds to the last. Undo takes out the last one. How to handle notes that overlap is for later.
- **What's played without Record isn't kept.** Proposed, if it's missed: a way to keep what was just played, asked for afterwards.

## Scratch

Everything that's played outside a piece lands here by itself. In the app it's called **Ideas**. It's the part of the app people won't have met before, so it gets the most care: it should be obvious
what's in it, quick to hear and quick to tidy.

**What lands**

- It's always recording while no piece is open, whatever instrument is chosen. Pauses make the boundaries between ideas, as today. The newest is at the top.
- **There's no Keep.** Nothing needs saving from scratch; it's there already.
- Space hears what was just played, and Enter starts a piece with it.

**Names**

`Instrument Month/Day Time`, by when it began: **Yamaha C5 12/28 3:45pm**. A second one in the same minute gets a number: **Yamaha C5 12/28 3:45pm 2**.

- It can be renamed. Ideas from before keep the names they have.
- Files can't have `/` or `:` in their names, so there it's `Yamaha C5 12-28 3.45pm`.

**What can be done with one**

- **Hear it**: click it. While it sounds there's a pause button on it, so it's clear what's heard and how to stop it. That also shows its buttons. The arrow keys go to the next, so a session can be gone through quickly.
- **Put it on a track**: drag it to the track and the place you want, or use the button under it. It goes to the playhead.
- **Remove it**: the × on it, or Delete. It goes at once, without a question, and Undo brings it back. Several can be chosen (Shift or Ctrl with a click) and removed together.
- **Clear a session**: from its heading. That asks first.

Putting an idea on a track makes a copy, which has no more to do with the one in scratch. Removing it from scratch never touches what's on a track, nor the other way round. An idea that's on a track says so, so it's clear what's been used.

**Which track Add uses**: the one that's chosen, or the first empty one if none is. Proposed: if the chosen one has something at that spot, the first empty one too, and if none is empty
the app asks for a track to be chosen. Add never covers something; only dropping an idea there does.

## Sessions

Scratch is a list of sessions by date, newest first, each with its ideas by date, newest first.

- A session begins when the app is opened, and when a piece is closed. One with nothing played in it isn't listed.
- Its heading is its date and time: **Dec 28, 3:41pm**. Hovering shows the whole date, with the year.
- The sessions since the app was opened are open; earlier ones are closed up to their headings, and open with a click. All of them can be reached whatever piece is open.
- **Nothing is cleared by the app.** A session is cleared from its heading, and undone. (Clearing unused ones by itself was planned, for when everything was recorded. Now much less is recorded by accident.)

## Tracks

Four, each a horizontal piano roll with its own range of notes.

- **One instrument each.** The first idea put on a track sets it, and later ones are heard with the track's. It can be changed at any time, for the whole track. The idea in scratch stays as it was played.
- A track is called after its instrument, or *Track 3* while it's empty, and can be renamed.
- **Mute, solo and volume.** There's no other mixing.
- **Clicking a note chooses its whole idea**, to move, copy, transform or delete (Delete or Backspace, and undo). Deleting is just that: a take isn't kept anywhere else. An idea moves along its track and to another one, by dragging. It lands on a beat.
- **Dropping one on top of another merges them** into one idea with every note of both, going by the beats of the one that was there. Where both play the same key it's struck again, and a pedal is down while either has it down.
  How to handle notes that overlap is for later.
- **Dragging an idea's edge** trims it, to the nearest note. What's trimmed is still there.
- **An idea from another instrument** goes by the track's, and says so for a moment on the idea: *Switching to this track's instrument: Felt Piano*.
- **Chords light up** in all four tracks, for as long as each lasts, and the scale shows as lighter rows.
- **There's no editing of single notes**, for now.
- Each track has a color of its own, so the lines over the scenery can be told apart.

## Time

- **One steady tempo, or a track that conducts.** The first idea with a clear beat sets it, and a number can be typed instead. If its beat isn't clear, the metronome's tempo is used, and the app says so.
- Every idea lines up with it beat for beat, and keeps how it leans between beats. One plainly read at half or twice the speed is counted again; both are easily changed.
- **Any track can conduct.** The tempo then bends as everything on it was played, and the other tracks go with it, beat for beat. There's only ever one: making another the conductor takes over. Between two ideas on it, and after the last, the beat is even.
  An idea that starts a piece conducts only if it was played to a metronome that followed (*Follow me*). Any other is steady until it's asked to conduct. What's recorded on the conducting track goes on setting the tempo when there was nothing to keep to: the metronome off, and nothing else sounding there. Played along to other tracks, it was played to their beat.
- **A piece begins at bar 1.** Something put before bar 1 becomes bar 1, and everything else, chords and loop included, moves along by whole bars. So there's always room to drag to the left of it.
  Proposed: taking the first thing away leaves its space, rather than pulling everything back.
- Play goes through once. A loop is something you choose, for a stretch, along the bar numbers.

## Key

One setting for the piece: a home note and a scale, or **Not decided**. It starts as a guess, marked as one.

- **Setting the key never changes a note.** It changes what's lit, how chords are named and offered, and what "in scale" means.
  To make a tune minor, use *Change mode*.
- **Guess the key from the whole piece, and chords from the selection.** Tried on one tune, today's `keyOf` said C major for all of it with
  its chords, but C major, A minor, F major and G major for the four bars in turn: those are its chords. From the melody alone it said E minor.
  So a short or bare idea needs its runners-up shown too.
- `keyOf` knows only major and minor. The scales offered should be at least major, natural minor, dorian and mixolydian, on any home
  note, then the other modes, harmonic and melodic minor, pentatonic and blues.

## Chord track

A lane for chords and nothing else. It's empty to begin with, and doesn't record.

- A chord can **start anywhere and last any time**, but only one sounds at once. There are no slots and no "empty" markers; what isn't covered is
  simply left open. Proposed: it snaps to half beats, and half a beat is the shortest.
- Drag its middle to move it and its edges to change its length. One put over another trims it, or covers it. By keyboard: arrows, and Delete.
- It shows the chord's name and Roman numeral: `Dm7 ii7`. With no key there's no numeral.
- Each chord sounds as one sustained voicing, on a piano by default. Mute, solo and volume.

## Finding chords

![The chord map, from the first mockup](design/workspace.png)

The picture is of the first mockup, which can be played on the owner's private [design canvas](https://claude.ai/artifact/PXT2QotnQ6zYNqZPSpPZfC). Only its chord track and map are still what's
wanted, not the rest of it.

Next to the chord track, open when it is. Three things together:

**The map.** Chords in two dimensions. Across: Roman numerals. Up: how full. It stays put as things change, so people learn
where sounds live.

| Row | Notes | In C major, on I |
|---|---|---|
| Five notes | Triad, 7th, 9th | Cmaj9 |
| Four notes | Triad, 7th | Cmaj7 |
| Three notes | Triad | C |
| Suspended | Root, 4th, 5th (2nd, where the scale has no perfect 4th) | Csus4 |
| Two notes | Root, 5th | C5 |

In the key, chords are the scale's own notes stacked in thirds, so the 9th on iii is a ♭9. A chord without a perfect 5th has no suspended or two-note form.
Numerals are upper case for a major third and lower for a minor one, with ° for diminished. The mockup writes them against the
scale in minor keys (III, VI, VII) and with flats in major ones (♭III, ♭VI, ♭VII).

**How wide it looks**, by a menu:

- *Chords in the key*.
- *In the key, plus borrowed*. In a major key: ♭III, iv, ♭VI, ♭VII. In a minor one: ♭II, IV, V, I.
- *Any root, major* and *Any root, minor*: all twelve. This is what's offered when the key isn't decided.

**The shortlist.** With only a key, it's a few chords of the scale. With an idea chosen, or a stretch of bars across all the tracks, it's the best fits, each with its reason
in plain words: "Holds 4 of 4 notes, bass is the root".

### How well a chord fits

The mockup's rule, as a place to start:

- *Fit* is the share of the selected notes' total length that belongs to the chord. Each chord on the map shows it as a bar.
- The shortlist adds 0.2 if the lowest selected note is a bass note (below G3) and is the root, and takes away 0.06 for a four-note chord and 0.14 for
  anything but a triad or a four-note chord, so plainer chords win ties.
- At most one chord for each root, four in all. Without that, all four were kinds of A.

To improve on it: count strong beats for more and quick passing notes for less; use pedaled lengths; and weigh the chords either side. **Genre** isn't something that's
set.

### Trying and placing

- **Tap a chord to hear it with the selection.** It starts two beats early, so the change into it is heard. Its notes light up in the tracks. With nothing selected it's heard at the
  end of the last chord.
- **A dashed outline on the lane is where the next one goes.** It's dragged, stretched by its edges and nudged by the arrows exactly as a chord is, or put somewhere by clicking the lane or dragging across it. The map goes by what's under it, on all the tracks
  that can be heard. It stays where it's put: choosing an idea or a loop doesn't move it. *(Added when it was built, and made to stay put after the owner found it unpredictable.)*
- **Place** puts the chord there, and the outline goes on to the next open place, as long as before. Or drag a chord from the map to the lane, or double-click it.
- When the map's opened it starts under the chosen idea, at the first bar that's open (all of an idea of about a bar), or else after the last chord. *(This was to be one chord for the whole selection.)*
- The map is right under the chord lane, above the tracks.
- **How often chords sound** is one choice for the track: held, every bar, every half bar or every quarter note. A chord is always struck where it starts, then on the piece's own bars and beats. *(Asked for by the owner.)*
- With a chord on the lane chosen, tapping another tries it there, and the button changes it.
- A dragged chord isn't also a tap.

## Transformations

Done to a chosen idea. Each does one thing people can predict, can be combined, and can be undone; **As played** removes them all.

| Name | What it does |
|---|---|
| **Transpose** | *In scale*: by steps of the key, so intervals can change size (the default). *Exact*: by semitones, every interval kept |
| **Octave** | Up or down |
| **Flip** | Every rise becomes the same fall, in scale steps, around the first note |
| **Reverse** | Last note first |
| **Change mode** | Major to minor, dorian and so on, keeping the home note. Each note keeps its degree of the scale and takes that degree's new pitch |
| **Stretch** | Half speed (every length and gap doubled) or double speed (halved). The tempo stays as it is |
| **Snap to chords** | Notes that aren't in the chord above them move to the nearest that is |

- **Transpose, octave and snap to chords are built** (`change.js`), under **Change** for the idea that's chosen. Shift with ↑ or ↓ is one step. Dropping an idea on another writes both as they're heard.
- With no key, *In scale* moves by semitones.
- **A change remembers the key it was made in**, so setting the piece's key later changes no note. While the key is only a guess, an idea goes on in the one it was first moved in, since moving it can change the guess.
- **Chords are found for the notes as they'd be without snap**, or the chord that's there would always seem to suit them best.
- **Change mode**: a note outside the old scale keeps its distance from the degree below it. Proposed: it acts on the idea alone; then offer to change the
  piece's key to match. Start with the seven-note scales, which line up degree for degree.
- **Stretch** can make an idea run into what follows it. Proposed: let it overlap and show it, rather than moving other things.
- **Snap to chords** is *Off*, *Long notes* or *All notes*. Long means a beat or more, so passing notes are left alone. **It stays on**: swap a chord and the melody follows. Notes
  with no chord are left as they are. A dashed outline shows where a moved note was, and the app says how many moved.
- Proposed order when several are on: quantize, reverse, stretch, change mode, flip, transpose, octave, snap. Snap comes last, or its notes wouldn't stay in the chord.

## Copies and versions

The step from having an idea to developing one. One action, two outcomes: a copy is **placed somewhere new**, or **kept as an alternative in the same spot**.
Versions aren't in the mockup yet: mock them up first. Copying is familiar enough to have been built without.

**Copies** *(built)*

- **An idea or a chord** that's chosen, or else **the bars that loop**: every track, and the chords. A copied melody goes alone: the chords under it stay where they are.
- **The usual keys.** Ctrl C, X and V, and Ctrl D for another right after it, which can be pressed again. Or drag it with Alt held. There are buttons for Duplicate, and for Copy and Paste where a mouse or a finger needs them.
- **Paste goes where the playhead's been put by hand**, or else right after what was copied, and pasting again follows on. If that's out of sight, the view zooms out until it isn't. An idea goes on the track it's from, or one that's been chosen since.
- **It keeps its place in the bar.** Something longer than half a bar follows by whole bars. An idea that's partly in the bars is copied as far as it is, and what's past its ends is still there.
- **On top of something, ideas merge and chords replace**, as when they're dropped. A last note that only rings on isn't on top of what follows it.
- **Copies never change when the original does**, nor the other way round. A copy keeps its transformations, which can then be changed on their own.
- It remembers what it came from (`from`). That's for showing where it came from, not for updating it.
- It works from one piece to another.

**Versions** (made by asking for one; dropping an idea on another merges them)

- An idea can have several, in the same place, one of them heard. They're the person's own work: copies, transformations, or new playing. The app doesn't write any.
- **Switching is instant and doesn't stop playback**, from the same point.
- Comparing two starts a little before they begin (proposed: two beats), at the same loudness, so the join is judged too.
- Each can have a name, or a word for how it feels.
- Choosing one never deletes the others.

Versions already exist in the data (`versions`, `pick`), for the takes of looped pieces from before. Build on them.

## Sections

- Name a stretch of the piece: Verse, Chorus, Hopeful. The name can be anything.
- Zoom out to see the whole piece as sections, with its ideas as outlines.
- Sections can be moved, copied and played by themselves. Copying one copies everything in it, chords too, and the copies are independent.
- Proposed: a section covers all tracks, sections don't overlap, and parts of the piece needn't be in one.

## Recognizing played chords

**Wanted soon, after the first steps above.** A songwriter who plays two chords today gets notes, and has to find those chords again on the map. Instead, play a
chord and have it named, heard with the idea, and offered to the chord track. Two uses:

1. **Play a chord to choose one**, while working on chords.
2. **Read the chords in an idea**, and offer them as a row.

It only ever offers. The quirks to settle, by testing on real playing:

- One set of notes can be several chords: C6 and Am7. The bass, the key and what's around it decide, and the runner-up should be shown.
- Rolled and broken chords, and ones held by the pedal, aren't struck together.
- Where one chord ends and the next begins, when a melody is played over them in the same hand.
- Missing notes: a bare fifth, or a root and third.
- Inversions: is C/E its own chord here, or C?
- The voicing that was played: keep it, or use the chord track's?
- It must be possible to ignore. Someone who only wants the notes shouldn't be interrupted.

## Not now

**Changing meter.** It's three different things, and which is meant isn't settled:

1. *Count it differently.* The notes stay where they are and the bar lines move. The app can do this already (beats in a bar).
2. *Refit it.* A 4/4 tune becomes 3/4, so every bar must lose a beat, or squeeze four into three. Each way gives a different tune, so the person would have to choose, probably bar by bar.
3. *Change the feel.* 4/4 to 6/8: the beats stay but divide in three rather than two. This is the most mechanical, and close to what swing in `quantize.js` does.

If it's taken up, start with 3. A piece that changes meter part-way also needs the timeline, the metronome and the MIDI to follow.

**Suggesting what comes before or after.** Mocked up and set aside: help when stuck, but too easy a way out. See the first principle.

**Useful to one kind of person only:** lyrics, singing an idea in (needs a microphone and pitch detection), lining up with a film, and planned changes of tempo.

**Rhythm.** A rhythm track, and a groove to play along with. Dropped to keep the app small. The metronome stays.

**Later:** *Make it playable* (a reduction for two hands of something that isn't), handing parts to other instruments, thinning and doubling.

**Never here:** waveform editing, automation, effects chains and mixing beyond mute, solo and volume. That's what the export is for.

## What changed

From the design of 27 December, parts of which were built:

| Then | Now |
|---|---|
| Up to four parts in one roll, told apart by color | Four tracks, one above another |
| Squeezed gaps, and stripes where parts share a note | Not needed: each track has its own range |
| Parts named by purpose (Melody, Bass) | Tracks called after their instrument |
| Each idea keeps its own sound | A track has one instrument |
| The first idea conducts, and the tempo bends with it | One steady tempo; following an idea is a switch |
| Bars count backward from bar 1 | The piece always begins at bar 1 |
| Rhythm track and groove | Dropped |
| Notes from any part selected by dragging across them | Choose an idea, or a stretch of bars |
| Opening one track closes the others | All four are always there |
| Ideas are "Yamaha C5 Idea 7" | "Yamaha C5 12/28 3:45pm" |

From the app before any of this: Keep and the shelf give way to scratch, and going round until Done gives way to a timeline. Looped pieces open on four tracks as a copy, takes as versions.

**Unchanged:** capture is always on; playing puts the interface away; the worlds and their weather; tempo reading; quantizing as a setting; undo for everything;
`piece.json` holding all of a piece and still opening old ones.

## Building it

### What the code has to change

- **Most of the timeline stays.** `timeline.js` already places ideas in beats, with parts, versions and undo, and `pieces.js` renders each idea in the background and plays it. The four tracks are mainly a new window:
  one `roll.js` for each track instead of one for all.
- **Bar 1.** Places can be negative today. Adding something early should shift everything, once, inside the same undoable change. Pieces saved with negative places are shifted when they're opened.
- **Tempo.** `steady` exists and only its default changes. A tempo that's typed is new. Pieces already saved keep how they were heard.
- **A track's instrument** goes on the part. A clip is rendered with the track's sound, not the idea's; changing it renders the track again.
- **Scratch needs storage of its own**, written as things are played, so closing the page loses nothing. Each phrase is stored once: today an idea carries up to five minutes of what came before it, which would add up.
- **Storage is shared.** Every preview is at the same web address as the live page, so they have one browser database between them. Never change `flowstation`'s version or what's in it from a preview.
  Pieces on a timeline are in `flowstation-timeline`. Sessions should get their own too, and nothing may be cleared from a preview.
- **`keyOf`** (`phrases.js`) goes by when keys are let go, so it doesn't count what the pedal holds, and knows only major and minor. `feel.js` uses `guessKey` too: don't change how it behaves for the weather by accident.
- **Swapping what's heard without stopping** exists: `renew()` in `pieces.js` replaces only what changed.
- **Settings beside notes** exist: `quant`, applied by `played()`. Transformations should work the same way, and be cached the same way.
- **Undo** covers a field only if it's in `FIELDS` (`history.js`). `piece.json` gains fields and never loses them.
- Theory (scales, chords, fit, transformations) belongs in modules with no page code, with tests, like `quantize.js`.

A shape for the data, proposed. Places are in beats from bar 1, and never before it:

```
key       { home, scale } or { none: true }          null while it's still a guess
conductor { id, version, at, mine, even, bpm }       built, as are parts, placed and aside: see timeline.js
aside     [ like placed ]                            in the piece but on no track: from before, or with no track to go on
parts     [{ id, name, sound, volume, muted, solo, color }]      the four tracks
placed    [{ id, part, at, pick, from?,              from: the id it was copied from
             versions: [{ id, name, events, before, sound, from, to, beats, times, quant?, change? }] }]
change    { reverse, stretch, mode, flip, steps, exact, key, octave, snap }      the last five are built
chords    [{ id, at, length, root, notes }]          in order, never overlapping
chordTrack { sound, volume, muted, solo, every }
sections  [{ at, length, name }]
session   { id, began, piece?, ideas }               in scratch, not in a piece
```

### In what order

Each is a PR of its own against `main`, playable from its preview.

1. **Four tracks.** *Built.* They replace the combo track, with a track's instrument, the steady tempo and a piece that begins at bar 1.
2. **Recording, and conducting tracks.** *Built.* With playing and developing kept apart.
2. **Scratch and sessions.** *Built.* New names, removing, sessions by date. Keep and the looped window are gone.
3. **Key, chord track and finding chords.** *Built.* Still to come: weighing the chords either side, and pedaled lengths.
4. **Copying.** *Built.*
5. **Transpose, octave and snap to chords.** *Built.*
6. **Playing a chord to choose it** on the map. Reading the chords in an idea is harder, and later.
7. **Change mode, half and double speed, flip and reverse.**
8. **Versions.** Mock up first. They're worth most once there are changes to compare.

Then, smaller than first planned: **names for stretches of bars** (Verse, Chorus) along the bar numbers, since copying bars does most of what sections were for, and Fit zooms out. Ranking chords by those on either side,
only if the suggestions sound wrong. *(The order was agreed with the owner on 30 December 2026.)*

After these the two people above should each be able to finish their job: the songwriter copies a verse, moves it up, gives it new chords and compares two choruses after the same verse;
the composer copies a theme, makes one minor, one half speed, and hears the moods in a row. **That's the test of this design.**

## Answered

| Asked | Answer |
|---|---|
| Does Keep stay? | No. Ideas are organized by session, and sessions by date |
| How does tempo work? | Steady, unless the idea that starts the piece was played to *Follow me*. Any track can be made the conductor |
| Where does playing along go? | On the armed track, if it's recorded. Otherwise it isn't kept |
| Can a track set the tempo? | Yes, any of them, at any time, and it takes over from whichever did. What's recorded on it later goes on setting it |
| Does a track have one instrument? | Yes, the first idea sets it |
| What if something goes before bar 1? | The bars are counted again, so the piece still begins at bar 1 |
| Where does scratch go? | Beside the tracks |
| Which track does Add use? | A chosen one, or else the first empty one. Dragging goes wherever it's dropped |
| Now that removing is easy, are old sessions still cleared? | No, only by hand |
| Does playing still hide the window? | Outside a piece. In one, recording needs it in sight |
| What happens when an idea is dropped on another? | They merge, keeping all the notes. Once on a track, ideas needn't stay separate or linked to scratch |
| What if an idea was played on another instrument than the track's? | It goes by the track's, and says so |
| Can one wrong note be fixed? | Not for now |
| Do unheard versions show? | No |
| Do chords come along when a melody is copied? | No, it copies alone |
| Drag or button? | Both. Neither is easier for everyone |
| Genre? | It isn't set |
| A "maybe" chord? | Not needed now |
