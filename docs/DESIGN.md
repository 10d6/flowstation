# Developing ideas: the design

flowStation has been a place to **find** ideas. This is the design for making it a place to
**develop** them too: from one phrase you like to a longer, fuller piece worth taking elsewhere.

**None of this is built yet.** README.md describes the app as it is today. This document says where
it's going, and is meant to be enough for someone new to design and build from. Agreed 27 December 2026.

How to read it:

- Anything not marked is **decided** by the owner.
- **Proposed** marks a default suggested while designing. Use it, but expect it to be tested or changed.
- **Open** marks a question to put to the owner before building that part. They're collected at the end.

Contents: [Purpose](#purpose) · [Principles](#principles) · [Words](#words) ·
[The workspace](#the-workspace) · [Scratch track](#scratch-track) · [Sessions](#sessions) ·
[Combo track](#combo-track) · [Key](#key) · [Chord track](#chord-track) · [Finding chords](#finding-chords) ·
[Transformations](#transformations) · [Copies and versions](#copies-and-versions) · [Sections](#sections) ·
[Rhythm](#rhythm) · [Recognizing played chords](#recognizing-played-chords) ·
[Not now](#not-now) · [What this replaces](#what-this-replaces) · [Building it](#building-it) ·
[Open questions](#open-questions)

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
8. **Playing still comes first.** Playing puts the interface away, as it does now.

## Words

| Word | Meaning |
|---|---|
| **Idea** | A stretch of playing, bounded by pauses. It stays one object wherever it's put |
| **Part** | What an instrument is for in the piece: melody, bass, counter line |
| **Copy** | An idea placed somewhere else. Independent of the original |
| **Version** | An alternative to an idea, in the same place. One is heard at a time |
| **Section** | A named stretch of the piece: Verse, Hopeful |
| **Piece** | Everything in the combo, chord and rhythm tracks, with its scratch sessions |
| **Session** | The scratch playing done between opening and closing the app, or a piece |

## The workspace

![The workspace with the combo and chord tracks open](design/workspace.png)

![Every track compact](design/compact.png)

These are pictures of a mockup. The mockup plays: it's on the owner's private
[design canvas](https://claude.ai/artifact/PXT2QotnQ6zYNqZPSpPZfC). Its music is a fixed example, and it has no copies,
versions, mode change, stretch or sections. Where it differs from this document, this document is right.

Four tracks, top to bottom, lined up on one timeline: **combo**, **chord**, **rhythm**, **scratch**. Above them are
the piece's name, the key, the tempo and Play.

- **Tracks are compact unless they're being worked on.** Compact still shows what's in it: the combo track as thin colored
  lines, chords as their names, rhythm as ticks, ideas as small outlines. Opening one closes the others, except one marked
  **Keep open**. (Working on chords wants the combo track open too, to see the notes light up.)
- **While playing**, all of it goes away except thin colored lines over the scenery, one for each part.
- **A new piece** shows the scratch track and three empty tracks. Nothing has to be set up or named before playing.
- **It saves itself** once it has something in it. It gets a name by itself; renaming is always easy and never asked for,
  except perhaps on leaving.

**The timeline has no beginning.** It scrolls both ways, so what comes *before* an idea is as easy to add as what comes after.
Bar 1 is where the first idea was put; bars before it count backward (−1, −2), with no bar 0. Play starts at the earliest thing there, and
so does an export.

**Looping** isn't the default. Proposed: Play goes through once; a loop is something you choose, for a stretch.

## Scratch track

Where playing lands. It replaces arming and naming tracks: play, and put what you like in the piece.

- It's always recording, whatever instrument is chosen. Pauses make the boundaries between ideas, as today.
- If the piece was playing, an idea remembers **where in it** it began, and can be dropped in exactly there. An idea
  played alone has no such place, so the person says where it goes.
- An idea is added by dragging it, or with its button ("Add to combo at bar 1"). Tuned ideas go to the combo track, untuned ones to rhythm.
- To add another part, choose another instrument and go on playing. There's no "new track".
- An idea that's been added can be taken back out.
- It holds everything in its session, but needn't show it all at once.

Proposed: an idea dropped where that part already has one becomes a **version** of it, with "layer them" as the other choice.

## Sessions

- A session runs from opening to closing the app, or a piece. Work done with a piece open is saved with that piece.
- The app opens to a fresh session. A piece opens with the session it last had. Earlier sessions can be opened at any time.
- The person can clear a session whenever they like.
- **Unused sessions are cleared in time.** One qualifies if it belongs to no piece, nothing in it was used, and
  there has since been more than one session over more than one day.
- Proposed: never silently. The list says when each will be cleared, with **Keep** beside it. How many days is open.

## Combo track

Up to **four tuned instruments in one piano roll**, told apart by color. One display instead of four means less clutter, and the limit
nudges people to go on in time rather than to stack parts.

- **Parts are named by purpose** (Melody, Bass, Counter line), with the instrument beneath. Each has **mute, solo and volume**.
  There's no other mixing.
- **Colors** differ in lightness as well as hue. Where two parts share a note at the same time, it's striped in both colors.
- **Clicking a note chooses its whole idea**, which the transformations then act on.
- **Dragging across notes selects just those**, from any part. The chords are then ranked for them.
- **The scale** shows as lighter rows, its home note lightest. **The chords** in the chord track light up their notes, for as long as each lasts, and
  a chord being tried lights up in another color.
- **Row height** has a slider. The timeline needs a zoom as well (not in the mockup).
- **Squeezed gaps:** rows keep their even spacing, so a melody's shape is true, except in an empty gap between parts wider than
  a set distance. There they shrink to thin lines, and chord notes still show. Proposed: over a fifth (7 semitones), with an octave
  or never as choices. The owner is unsure of a fifth, so test it. Leave one full row either side of a gap.

Squeezing every empty row was tried and dropped: it distorted the melody's shape.

## Key

One setting for the piece: a home note and a scale, or **Not decided**. It starts as a guess, marked as one.

- **Setting the key never changes a note.** It changes what's lit, how chords are named and offered, and what "in scale" means.
  To make a tune minor, use *Change mode*.
- **Guess the key from the whole idea, and chords from the selection.** Tried on one tune, today's `keyOf` said C major for all of it with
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

**The shortlist.** With only a key, it's a few chords of the scale. With notes selected, it's the best fits, each with its reason
in plain words: "Holds 4 of 4 notes, bass is the root".

### How well a chord fits

The mockup's rule, as a place to start:

- *Fit* is the share of the selected notes' total length that belongs to the chord. Each chord on the map shows it as a bar.
- The shortlist adds 0.2 if the lowest selected note is a bass note (below G3) and is the root, and takes away 0.06 for a four-note chord and 0.14 for
  anything but a triad or a four-note chord, so plainer chords win ties.
- At most one chord for each root, four in all. Without that, all four were kinds of A.

To improve on it: count strong beats for more and quick passing notes for less; use pedaled lengths; and weigh the chords either side. **Genre** was
in the owner's original request, to help the app's analysis (jazz favors sevenths, film allows distant chords). It isn't in the mockup, and it should only
change the order.

### Trying and placing

- **Tap a chord to hear it with the selection.** It starts two beats early, so the change into it is heard. Its notes light up in the roll. With nothing selected it's heard at the
  end of the last chord.
- **Place** puts it under the selection, for exactly that long; with no selection, after the last chord, for a bar. Or drag it from the map to the lane.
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

- With no key, *In scale* moves by semitones.
- **Change mode**: a note outside the old scale keeps its distance from the degree below it. Proposed: it acts on the idea alone; then offer to change the
  piece's key to match. Start with the seven-note scales, which line up degree for degree.
- **Stretch** can make an idea run into what follows it. Proposed: let it overlap and show it, rather than moving other things.
- **Snap to chords** is *Off*, *Long notes* or *All notes*. Long means a beat or more, so passing notes are left alone. **It stays on**: swap a chord and the melody follows. Notes
  with no chord are left as they are. A dashed outline shows where a moved note was, and the app says how many moved.
- Proposed order when several are on: quantize, reverse, stretch, change mode, flip, transpose, octave, snap. Snap comes last, or its notes wouldn't stay in the chord.

## Copies and versions

The step from having an idea to developing one. One action, two outcomes: a copy is **placed somewhere new**, or **kept as an alternative in the same spot**.
Not in the mockup yet: mock it up first.

**Copies**

- Copy an idea, or everything in a stretch or section, and put it anywhere, before or after.
- **Copies never change when the original does**, nor the other way round. A copy keeps its transformations, which can then be changed on their own.
- It remembers what it came from. That's for showing where it came from, not for updating it.

**Versions**

- An idea can have several, in the same place, one of them heard. They're the person's own work: copies, transformations, or new playing. The app doesn't write any.
- **Switching is instant and doesn't stop playback**, from the same point.
- Comparing two starts a little before they begin (proposed: two beats), at the same loudness, so the join is judged too.
- Each can have a name, or a word for how it feels.
- Choosing one never deletes the others.

Takes (`loop.js`) already work much like this: alternatives kept together with one picked. Build on them.

## Sections

- Name a stretch of the piece: Verse, Chorus, Hopeful. The name can be anything.
- Zoom out to see the whole piece as sections, with its ideas as outlines.
- Sections can be moved, copied and played by themselves. Copying one copies everything in it, chords and rhythm too, and the copies are independent.
- Proposed: a section covers all tracks, sections don't overlap, and parts of the piece needn't be in one.

## Rhythm

**The rhythm track** shows up to four untuned instruments together. Mute, solo and volume.

**A groove** is separate: a short, simple pattern to play along with, in place of the metronome. It's turned on and off while playing, isn't recorded, and needs no track.
A chosen number of bars can be put in the rhythm track. Proposed: *Steady* only at first, since following free timing is much harder.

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

**Later:** *Make it playable* (a reduction for two hands of something that isn't), handing parts to other instruments, thinning and doubling.

**Never here:** waveform editing, automation, effects chains and mixing beyond mute, solo and volume. That's what the export is for.

## What this replaces

| Before | Now |
|---|---|
| "An inspiration space for someone playing, not editing" | A place to find **and develop** ideas. Polishing is still for elsewhere |
| No timeline | A timeline with no beginning, in the workspace only. Playing still hides it |
| No mixer | Still none, but every part has mute, solo and volume |
| A track is played over an idea, never drawn | Notes still come from playing, but can be transformed, copied and placed. Chords are placed by hand |
| Tracks are called after their instrument | Parts are named by purpose, with the instrument beneath |
| A row for each track (the "Together" display was dropped) | One roll for up to four parts. It's told apart by color, which "Together" wasn't |
| **+ New track** after each | Choose an instrument and keep playing; add what you like |
| Keep puts an idea on the shelf | The scratch track holds everything, by session. Whether Keep and the shelf remain is [open](#open-questions) |
| A piece is one idea going round until Done | A piece is a timeline of ideas, played through. Looping is chosen |
| Takes are made by looping | They become versions, however they were made |
| Nothing good gets lost | Still so for anything used or kept. Scratch sessions with nothing used are cleared, with warning |

**Unchanged:** capture is always on; playing puts the interface away; the worlds and their weather; tempo reading, My timing and Steady; quantizing as a
setting; undo for everything; `piece.json` holding all of a piece and still opening old ones.

Until each piece is built, CLAUDE.md's rules about today's behavior hold.

## Building it

### What the code has to change

- **A piece has one cycle.** `loopOf` and `unroll` (`loop.js`) repeat one idea; layers can span several rounds but nothing can be placed freely. A timeline of ideas is the
  largest change. Do it first, with places before bar 1 allowed from the start.
- **Two sounds at once.** Playback has two pianos at most, about 350 MB each, and piano is the only instrument. A combo track of four different ones needs lighter
  instruments, or parts rendered to audio in the background. Build the workflow with piano sounds first.
- **`keyOf`** (`phrases.js`) goes by when keys are let go, so it doesn't count what the pedal holds, and knows only major and minor. `feel.js` uses `guessKey` too: don't change how it behaves for the weather by accident.
- **Swapping what's heard without stopping** exists: `renew()` in `ideas.js` replaces only the tracks that changed. Auditioning chords and switching versions should use it.
- **Settings beside notes** exist: `quant`, applied by `played()`. Transformations should work the same way, and be cached the same way.
- **Undo** covers a field only if it's in `FIELDS` (`history.js`). `piece.json` gains fields and never loses them.
- Theory (scales, chords, fit, transformations) belongs in modules with no page code, with tests, like `quantize.js`.

A shape for the data, proposed. Places are in beats from bar 1, and can be negative:

```
key       { home, scale, chosen }                    chosen: false while it's still a guess
parts     [{ id, name, sound, volume, muted, solo }]
placed    [{ id, part, at, pick, from?,              from: the id it was copied from
             versions: [{ id, name, events, before, sound, quant?, change? }] }]
change    { reverse, stretch, mode, flip, steps, exact, octave, snap }
chords    [{ at, length, root, notes, name }]        in order, never overlapping
sections  [{ at, length, name }]
```

### In what order

Each is a PR of its own against `main`, playable from its preview.

1. **The timeline and combo track.** Several ideas placed freely, in one roll, with parts, mute, solo, volume, compact tracks and squeezed gaps. Existing pieces open as they were.
2. **Scratch track and sessions.** Ideas remember where they were played, and are added from there.
3. **Key, chord track and finding chords.** The mockup is close to what's wanted.
4. **Copies and versions.** Mock up first.
5. **Transformations.** Those in the mockup, then change mode and stretch.
6. **Sections**, and zooming out.
7. **Recognizing played chords.**
8. **Rhythm track and groove**, once there are instruments for them.

After 4 to 6 the two people above should each be able to finish their job: the songwriter copies a verse, moves it up, gives it new chords and compares two choruses after the same verse;
the composer copies a theme, makes one minor, one half speed, and hears the moods in a row. **That's the test of this design.**

## Open questions

1. **Keep and the shelf.** If scratch holds everything, does Keep mean "add it to the piece", "protect it from clearing", or both? Do Ideas and sessions become one list?
2. **Which idea sets the beat?** Today the first track conducts. With ideas side by side in time, each played at its own tempo, does the first still conduct everything, does each conduct its own stretch, or is a piece always steady?
3. **Moving single notes.** Clicking a note chooses its idea. Can one wrong note be fixed, and how, without this becoming an editor?
4. **The four-part limit and versions.** Do unheard versions show in the roll, faintly, or not at all?
5. **Chords under a copy.** When only the melody is copied, do its chords come too?
6. **Drag or button.** Which is easier, with hands coming off a keyboard?
7. **How long before an unused session is cleared?**
8. **Genre.** Which ones first, and is it one setting for the piece?
9. **Is a "maybe" chord needed?** A gap says nothing's decided. It can't say "C or Am". Versions of a stretch of chords might be enough.
