# Developing ideas: the design

flowStation began as a place to **find** ideas. This is the design for making it a place to
**develop** them too: from one phrase you like to a longer, fuller project worth taking elsewhere.

README.md describes the app as it is, for someone using it. This says what was decided and why, and what comes
next. It's meant to be enough for someone new to design and build from.

How to read it:

- **Built** things are described as they work now. If the app and this differ, one of them is wrong: say so.
- **Next** and **Later** are decided by the owner but not built, unless a point says *Proposed*: a default suggested while designing, to be tested.
- How it got here is [at the end](#how-it-got-here), and so are the [owner's answers](#answered).

**Where it stands** (1 January 2027)

| | |
|---|---|
| Built | [The menu](#the-menu) · [The background](#the-background) · [Two ways of being there](#two-ways-of-being-there) · [Tracks](#tracks) · [Recording](#recording) · [Ideas](#ideas) · [The ideas' window](#the-ideas-window) · [Choosing an instrument](#choosing-an-instrument) · [Time](#time) · [Key](#key) · [Chords](#chords) · [Copying](#copying) · [Changing an idea](#changing-an-idea): transpose, octave, snap to chords |
| Next, in order | [The new layout](#the-new-layout), then [Playing a chord to choose it](#playing-a-chord-to-choose-it) · [More changes](#more-changes) · [Versions](#versions) · [Names for stretches of bars](#names-for-stretches-of-bars) |
| Later, or not here | [Not now](#not-now) |

![A project: the chord lane and its map above the tracks](design/piece.jpg)

## Purpose

Making music has at least three phases:

| Phase | What happens | Where |
|---|---|---|
| **Generating** | Playing until something is worth keeping | flowStation, outside a project |
| **Developing** | Trying harmonies, variations and structure; listening, comparing, revising | flowStation, in a project |
| **Polishing** | Mixing, automation, detailed editing | Another DAW, from an export |

Most tools are strongest at polishing, and pull people towards it too early. flowStation is where you
**decide**, before the DAW where you produce. Developing has to be as engaging as playing: the person works
directly on what matters at that stage, makes variations quickly, and can organize and hear them painlessly.

**The way through** is to start a project from an idea you like, on track 1, and develop it from there.

### Who it's for

Two people to test every decision against. They start from different places, and so do others, so the app
never asks what kind of composer someone is.

- **A pop or rock songwriter** has a verse melody and two chords, and needs a chorus. The hook stays put while
  its surroundings change. They need contrast between sections, and to hear the handoff from one to the next.
- **A classical or film composer** has a theme that must pass through several emotions. The theme keeps
  changing: harmony, mode, speed, register. They need its moods side by side.

The owner's own way of working is a third: a melody over a very sparse bass, with the harmony left vague, looking
mainly to go on *horizontally* (what else happens in time) rather than *vertically* (what else sounds at once).

**The test of this design** is that the first two can finish their job. The songwriter copies a verse, moves it up, gives it new chords and
compares two choruses after the same verse. The composer copies a theme, makes one minor, one half speed, and hears the moods in a row.

## Principles

1. **The person names the change, and the app carries it out.** "Transpose up a third" passes. "Vary this" doesn't.
   Suggestions of what to write next are an easy way out, and make people less engaged. A tool is a faster way to do
   something the person already understands.
2. **Good defaults, never limits.** The app guesses, says why, and is easily overruled. A guess stops moving once
   it's been touched. Genre, key and fit put choices in order; they never hide them for good.
3. **Hearing is the test.** Any choice can be heard with the idea at once, in context, and compared with another.
4. **Nothing is chosen for you.** Chords aren't added and melodies aren't changed unless asked for.
5. **Deciding can wait.** Gaps in the chord lane, an unset key and an unnamed project are all fine.
6. **What was played is never rewritten.** Every change is a setting kept beside the notes, and *As played* takes them off.
   (Merging two ideas is the exception: they're written as they were heard. Undo parts them.)
7. **Work horizontally.** A few parts at most, and looping is for a purpose, such as comparing, rather than for piling up layers.
8. **Playing still comes first.** Outside a project, playing puts the interface away. In one, the tracks stay.
9. **Familiar unless there's a reason.** Someone who has used any other music software should know what the tracks, the tempo and the bars do without being told.
   Anything unusual has to be worth learning. Keeping everything that's played is; it's where the app is different on purpose.
10. **Nothing moves by itself.** What's been put somewhere (the playhead, the outline for the next chord, an idea) stays until it's moved, or until something the person did plainly moves it on.

## Words

| Word | Meaning |
|---|---|
| **Idea** | A stretch of playing, bounded by pauses, or by Record and Stop. It stays one object wherever it's put |
| **Ideas**, or scratch | Everything that's been played outside a project. *Ideas* in the app, scratch in the code |
| **Session** | A stretch of playing in scratch, from opening the app or closing a project |
| **Project** | What's on the four tracks and the chord lane. It was called a piece, and still is in the code and in files |
| **Track** | One of four rows in a project, each a piano roll with one instrument |
| **Copy** | An idea, a chord or some bars placed somewhere else. Independent of what it's from |
| **Change** | What's been asked of an idea's notes: transposed, snapped to the chords. A setting beside them |
| **Version** | An alternative to an idea, in the same place. One is heard at a time |

# Built

## The menu

One button at the top left, and nothing else up there. Under it: **Files**, **Background**, **Setup** and **About**. What's about sound is where it's used: on the top row of both windows, and beside each idea and track.

- **Files**: Open, New project, New idea, Save, Export, and the last ten projects, by when they were last opened, closed or saved.
- **New idea** is how a project is put away. There's no button for it in the window, and Esc doesn't do it: in a full-screen browser that leaves full screen.
- **Open** lists every project, where they're also deleted, the looped ones from before, and opens files from the computer.
- **About** has the credits and licences.

## The background

Only the night sky, with its aurora. There were two more, a painted lake and a photograph of one; they were taken out, so there's nothing to choose before playing.

- **It opens on Still** the first time, and then as it was left, sliders and all. *Back to Still* undoes everything there.
- **The first page** is the name and *Click, or press any key, to begin*, with the ideas' window under it, faint: it can't be used yet, and comes up with that first click. It can't go altogether: browsers allow no sound before that, and a MIDI note doesn't count.
- **Where it can't be drawn**, there's a still picture of it, and Background says so.

## Two ways of being there

- **Playing** is how the app opens. There are no tracks. Everything is kept, and the ideas are in [a window of their own](#the-ideas-window), which fades while playing.
- **A project** is four tracks. Only what's recorded is kept. **New idea**, in the menu, puts it away and goes back to playing.

A project is started from an idea, which goes on track 1, or blank, with the first track chosen, armed, and on the piano that was being played.
It saves itself from the first thing that's put in it, and names itself; renaming is easy and never asked for.

The window, from top to bottom: the project's name, Play, Record, the metronome, tempo, key and overall volume; the bar numbers; the chord lane, with its map under it when that's open; four tracks; and Ideas, Loop, and what can be done with whatever's chosen.
Tracks are made taller together, by one slider. One with nothing on it is as tall as its controls.

## Tracks

Four, each a horizontal piano roll with its own range of notes.

- **One instrument each.** The first idea put on a track sets it, and later ones are heard with the track's. It can be changed at any time, for the whole track. The idea it came from stays as it was played.
- A track is called after the idea that was put on it first, or *Track 3*, and can be renamed. Its instrument is shown under its name. Its controls are all there even while it's empty.
- **Mute, solo and volume.** There's no other mixing. The volume goes from silence, by even steps from −48 dB, to 12 dB louder than it was played, so a loud synth and a quiet one can be put level (the owner found the first range too small). It's for what you play on the armed track as well as what's on it. Mute and solo are only for what's on it, so a muted track can still be played.
- **Clicking a note chooses its whole idea.** It moves along its track and to another one, by dragging or the arrow keys, and lands on a beat. Delete removes it. Deleting is just that: a take isn't kept anywhere else.
- **Dropping one on top of another merges them** into one idea with every note of both, going by the beats of the one that was there. Where both play the same key it's struck again, and a pedal is down while either has it down.
  A better way to handle notes that overlap is for later.
- **Dragging an idea's edge** trims it, to the nearest note. What's trimmed is still there.
- **An idea from another instrument** goes by the track's, and says so for a moment on the idea.
- **There's no editing of single notes**, for now.
- Each track has a color of its own, so the lines over the scenery can be told apart.

## Recording

- **Arm a track, press Record.** One track at a time. The armed track's instrument is what's heard while playing.
- A bar is counted in, which can be turned off. On an empty project with the metronome off there's none: it begins at once, in the player's own time.
- **Playing and recording begin at bar 1, or at the start of the loop**, unless the playhead's been put somewhere by clicking the bar numbers. It goes back there when it stops, so it always shows where the next will begin. Home, the loop and pasting put it back to the beginning.
- The metronome goes only with the tracks, when they play or are recorded to.
- From Record to Stop is one idea, whatever pauses are in it.
- **On top of something it merges**, and round a loop each time adds to the last. Undo takes out the last one.
- **What's played without Record isn't kept.** *Proposed, if it's missed:* a way to keep what was just played, asked for afterwards.

## Ideas

Everything that's played outside a project lands here by itself. It's the part of the app people won't have met before, so it gets the most care: it should be obvious
what's in it, quick to hear and quick to tidy.

- **It's always recording** while no project is open. Pauses make the boundaries between ideas. There's no Keep: it's there already.
- **It's a list by session**, newest first, headed by date and time: **Dec 28, 3:41pm**. In a project it's put away, behind a button, and opens down the right. Sessions since the app was opened are open; earlier ones are closed up.
- **Names** are when it began: **Dec 28, 3:45pm**, with a number if there are two. It can be renamed. The instrument isn't in it, since that can be changed.
- **Hear it**: click it. While it sounds, a button on it shows that, and stops it. The arrow keys go to the next, so a session can be gone through quickly.
- **Put it on a track**: drag it there, or use the button under it, which says where: the chosen track, or the first empty one, at the playhead. If something's there already, the first empty track; if none is, it asks. That button never covers anything.
  An idea that's on a track says so. It's a copy: neither has any more to do with the other.
- **Remove it**: the × on it, or Delete. It goes at once, without a question, and Undo brings it back. Several can be chosen and removed together.
- **Nothing is cleared by the app.** A session is cleared from its heading, which asks first.

## The ideas' window

Outside a project, ideas are shown as tracks are in one, so the two are learnt once. It fades while playing.

- **On top**: Metronome and its switch, BPM, the overall volume, and *Start blank project*. When the metronome finds its own tempo, BPM shows what it hears and can't be typed in.
- **Next idea** is what's about to be played. Its instrument is the one that's played on, and the idea keeps it.
- **Then the last three since the app was opened**, so it opens with only what's next. Putting a project away doesn't start that again. Each has play, name, instrument, its notes, *Add to new project* and ×. *Show previous ideas* has all of them, twenty to a page unless another number's chosen; with three showing it's called *Show more*.
- **An idea's instrument can be changed.** It's a setting of the whole idea, can be undone, and goes along when the idea starts a project. The notes stay as they were played.

**Saving and exporting**, outside a project, are for the ideas that are chosen, or else the latest that's shown; the menu says how many. An idea is chosen by its notes: a click chooses it and plays it, Ctrl adds or takes one away, and Shift chooses all between, both without a sound. Only what's in sight is ever chosen, so nothing is saved or deleted that can't be seen.

- Each idea has a folder of its own, or they're all in one zip. Save writes only what opens it again, with all of its notes; Export adds a WAV on its instrument, a MIDI file with its tempo, or both, as it's heard.
- One that's opened goes with the ideas, chosen, wherever its date puts it. It doesn't start a project: that's asked for. One that's here already, with the same notes, is only chosen.
- The same window asks what to export for an idea and for a project.

## Choosing an instrument

The Piano is there from the start. String Model, Concert Flute, French Horn and Reed Organ are each fetched the first time they're chosen, or the first time something played on them is heard; until then what was there before goes on sounding. The app opens on what was played last. A chord has all its notes on any of them, though the flute and the horn play one at a time otherwise.

**Editing a sound** (2 January 2027). Edit opens the synth's own page there, with every control it has, laid out as on its own: the owner chose all of them over a few. Its presets, undo and keys are flowStation's.

- A change is heard at once on what's played. It goes on what it was made for when the presets or the window are gone back to, as one step to undo, saved or not.
- Saved, it's a preset under *Yours*, first in its synth's list. A synth's own presets are never written over; one of theirs is, by Save, and *Save as new* makes another.
- **Saving a preset changes nothing that's on it.** Ideas and tracks have copies, and get the new one by choosing it again. So does what's for playing.
- **Multis** (2 January 2027): several voices of one synth, as one sound, chosen, edited, saved and kept as any other. Voices are all of the same synth, which is what the synths can do; a flute with a horn is two tracks. *Make multi* is beside Undo while there's one voice. Undoing it, or choosing a preset, is the way back.
- They're kept in this browser, and a project's file has the sounds it uses. Taking presets elsewhere wasn't wanted for now.

One large window in the middle of the screen, for what's next, an idea, a track or the chords: synths down the side, then one's presets in groups, and a search through all of them.

- **It's chosen by ear.** An idea is heard as soon as another's picked, and so is what's on a track, unless the tracks are playing. What's played on the keyboard meanwhile is heard on it too.
- It stays open until it's closed, so a few can be tried. What's for playing is as it was afterwards.

## Time

- **One steady tempo, or a track that conducts.** The first idea with a clear beat sets it, and a number can be typed instead. If its beat isn't clear, the metronome's tempo is used, and the app says so.
- Every idea lines up with it beat for beat, and keeps how it leans between beats. One plainly read at half or twice the speed is counted again; both are easily changed.
- **Any track can conduct.** The tempo then bends as everything on it was played, and the other tracks go with it, beat for beat. There's only ever one: making another the conductor takes over. Between two ideas on it, and after the last, the beat is even.
- An idea that starts a project conducts only if it was played to a metronome that followed (*Follow me*). Any other is steady until it's asked to conduct.
- What's recorded on the conducting track goes on setting the tempo when there was nothing to keep to: the metronome off, and nothing else sounding there. Played along to other tracks, it was played to their beat.
- **A project begins at bar 1.** Something put before bar 1 becomes bar 1, and everything else, chords and loop included, moves along by whole bars. So there's always room to drag to the left of it.
- Play goes through once. A loop is something you choose, for a stretch, along the bar numbers.

## Key

One setting for the project: a home note and a scale, or **Not decided**. It starts as a guess, marked with a question mark, with what else it could be.

- **Setting the key never changes a note.** It changes what's lit, how chords are named and offered, and what "in the key" means for what's asked next. To make a tune minor, there'll be *Change mode*.
- **The guess is from the notes alone, over the whole project.** Chords don't count, or placing one could change the key, and with it the map it came from. Only major and minor are guessed; any of twelve scales can be chosen.

## Chords

### The lane

Chords and nothing else. It's empty to begin with, and doesn't record.

- A chord can **start anywhere and last any time**, to half a beat, but only one sounds at once. What isn't covered is simply left open.
- Drag its middle to move it and its edges to change its length. One put over another trims it, or covers it. By keyboard: arrows, and Delete.
- It shows the chord's name and Roman numeral. With no key there's no numeral. Numerals are upper case for a major third and lower for a minor one, with ° for diminished, written against the scale in minor keys (III, VI, VII) and with flats in major ones (♭III, ♭VI, ♭VII).
- **Its notes are struck together and held**, the root low and the rest close together round middle C, on a Yamaha C5 unless another's chosen. A sound's arpeggiator is left off.
- **How often it sounds** is one choice for the lane: held, every bar, every half bar or every quarter note. It's always struck where it starts, then on the project's own bars and beats.
- Mute, solo, volume and instrument, as a track has.
- **Its notes light up** in all four tracks, for as long as it lasts, and while the map is open the scale shows as lighter rows.

### The map

Right under the lane. Chords in two dimensions. Across: Roman numerals. Up: how full. It stays put as things change, so people learn where sounds live.

| Row | Notes | In C major, on I |
|---|---|---|
| Five notes | Triad, 7th, 9th | Cmaj9 |
| Four notes | Triad, 7th | Cmaj7 |
| Three notes | Triad | C |
| Suspended | Root, 4th, 5th (2nd, where the scale has no perfect 4th) | Csus4 |
| Two notes | Root, 5th | C5 |

Chords are the scale's own notes stacked in thirds, so the 9th on iii is a ♭9. A chord without a perfect 5th has no suspended or two-note form. A menu says how wide it looks:

- *Chords in the key*.
- *In the key, plus borrowed*. In a major key: ♭III, iv, ♭VI, ♭VII. In a minor one: ♭II, IV, V, I.
- *Any root, major* and *Any root, minor*: all twelve. This is what's offered when there's no key.

### Where the next one goes

- **A dashed outline on the lane** shows it. It's dragged, stretched and nudged exactly as a chord is, or put somewhere by clicking the lane or dragging across it. The map goes by the notes under it, on all the tracks that can be heard.
- **It stays where it's put.** Choosing an idea or a loop doesn't move it. Placing a chord moves it to the next open place, as long as before, and deleting one moves it to the space that's left.
- When the map's opened it starts under the chosen idea, at the first bar that's open (all of an idea of about a bar), or else after the last chord.

### Trying and placing

- **Tap a chord to hear it there with the tracks.** It starts two beats early, so the change into it is heard. Nothing's placed.
- **Place** it, double-click it, or drag it to the lane. On the outline it fills it, and elsewhere it's as long.
- With a chord on the lane chosen, tapping another tries it there, and the button changes it.

### How well a chord fits

- *Fit* is the share of the notes' total length that belongs to the chord, shown as a line under it. A note on the beat counts for a little more, and a quick one between beats for half.
- The best four are listed, each with its reason in plain words, at most one for each root. To choose them, 0.2 is added if the lowest note is a bass note (below G3) and is the root. 0.06 is taken away for a four-note chord and 0.14 for anything else but a triad, so plainer chords win ties.
- With no notes there, it's the chords most tunes in the key are made of.
- **It goes by the notes as they'd be without snap**, or the chord that's there would always seem to suit them best.

*Only if the suggestions sound wrong:* weigh the chords either side, and count how long the pedal holds a note.

## Copying

- **An idea or a chord** that's chosen, or else **the bars that loop**: every track, and the chords. A copied melody goes alone: the chords under it stay where they are.
- **The usual keys.** Ctrl C, X and V, and Ctrl D for another right after it, which can be pressed again. Or drag it with Alt held. There are buttons for Duplicate, and for Copy and Paste where a mouse or a finger needs them.
- **Paste goes where the playhead's been put by hand**, or else right after what was copied, and pasting again follows on. An idea goes on the track it's from, or one that's been chosen since. If the end would be out of sight, the view zooms out until it isn't.
- **It keeps its place in the bar.** Something longer than half a bar follows by whole bars. An idea that's partly in the bars is copied as far as it is, and what's past its ends is still there.
- **On top of something, ideas merge and chords replace**, as when they're dropped. A last note that only rings on isn't on top of what follows it.
- **Copies never change when the original does**, nor the other way round. A copy keeps its changes, which can then be altered on their own. It remembers what it came from, for showing that, not for updating it.
- It works from one project to another.

## Changing an idea

Done to the idea that's chosen, under **Change**. Each does one thing people can predict, can be combined, and can be undone; **As played** takes them all off. (Quantizing is a setting of the same kind, with a button of its own.)

| | |
|---|---|
| **Transpose** | *In the key*: by steps of the scale, so distances between notes can change (the default). *Exactly*: by semitones, every distance kept. Shift with ↑ or ↓ is one step |
| **Octave** | Up or down |
| **Snap to chords** | Notes that aren't in the chord above them move to the nearest that is |

- With no key it's by semitones. A note outside the scale stays as far above the step below it.
- **A change remembers the key it was made in**, so setting the project's key later changes no note. While the key is only a guess, an idea goes on in the one it was first moved in, since moving it can change the guess.
- **Snap to chords** is *Off*, *Long notes* or *All notes*. Long means about a beat or more, so passing notes are left alone. **It stays on**: swap a chord and the melody follows. Notes
  with no chord are left as they are. Between two as near, it's the lower. A dashed outline shows where a moved note was, and the app says how many moved.
- They're applied in this order, after quantizing: transpose, octave, snap. Snap comes last, or its notes wouldn't stay in the chord.

# Next

In this order. The new layout was agreed on 1 January 2027, and comes first; the rest on 30 December 2026. Each is a PR of its own against `main`, playable from its preview.

## The new layout

[Mocked up](https://claude.ai/artifact/NYzvkStNcFsuJSpnqKJXPf) on the owner's private canvas. It's all built: the menu, the background, the two displays, Save and Export for ideas, and the first four synths beside the piano.

Nothing on that list is left. What's known to be wanted later:

- **Notes outside an instrument's range** make no sound: with each as it is, the flute goes from B3 to C♯7, the horn from B1 to F♯5, the reed organ from F1 to F6, and String Model from C1 up. Nothing says so yet.
- **How loud they are beside each other.** The flute and the horn are well above the piano for the same touch. A track's volume has range enough to even it out in a project; outside one there's only the overall volume.
- **More synths**, as they're ready.

## Playing a chord to choose it

A songwriter who plays two chords gets notes, and has to find those chords again on the map. Instead, with the map open, play a chord: it's named and chosen there, heard with the idea, and ready to place.

It only ever offers. To settle, by testing on real playing:

- One set of notes can be several chords: C6 and Am7. The bass, the key and what's around it decide, and the runner-up should be shown.
- Rolled chords, and ones held by the pedal, aren't struck together.
- Missing notes: a bare fifth, or a root and third.
- Inversions: is C/E its own chord here, or C?
- The voicing that was played: keep it, or use the lane's?
- It must be possible to ignore. Someone who only wants the notes shouldn't be interrupted.

*Later:* reading the chords in an idea, and offering them as a row. That also has to find where one chord ends and the next begins, under a melody played in the same hand.

## More changes

| | |
|---|---|
| **Change mode** | Major to minor, dorian and so on, keeping the home note. Each note keeps its degree of the scale and takes that degree's new pitch |
| **Stretch** | Half speed (every length and gap doubled) or double speed (halved). The tempo stays as it is |
| **Flip** | Every rise becomes the same fall, in scale steps, around the first note |
| **Reverse** | Last note first |

Mode and speed matter most, for hearing one theme in several moods.

- **Change mode**: a note outside the old scale keeps its distance from the degree below it. *Proposed:* it acts on the idea alone; then offer to change the project's key to match. Start with the seven-note scales, which line up degree for degree.
- **Stretch** can make an idea run into what follows it. *Proposed:* let it overlap and show it, rather than moving other things.
- *Proposed* order when several are on: quantize, reverse, stretch, change mode, flip, transpose, octave, snap.

## Versions

A copy **placed somewhere new** is built. This is the other outcome: one **kept as an alternative in the same spot**. They're worth most once there are changes to compare. **Mock it up first**: it's the least familiar part.

- An idea can have several, in the same place, one of them heard. They're the person's own work: copies, changed ones, or new playing. The app doesn't write any. They're made by asking for one, since dropping an idea on another merges them.
- **Switching is instant and doesn't stop playback**, from the same point.
- Comparing two starts a little before they begin (*proposed:* two beats), at the same loudness, so the join is judged too.
- Each can have a name, or a word for how it feels.
- Choosing one never deletes the others. The ones that aren't heard don't show.

They already exist in the data (`versions`, `pick`), with arrows to go between them, for the takes of looped projects from before. Build on that.

## Names for stretches of bars

Smaller than the sections first planned, since copying bars does most of what those were for, and Fit zooms out.

- Name a stretch along the bar numbers: Verse, Chorus, Hopeful. The name can be anything.
- *Proposed:* they cover all tracks, don't overlap, and parts of a project needn't be in one. Clicking a name chooses those bars, to loop or copy.

# Not now

**Changing meter.** It's three different things, and which is meant isn't settled:

1. *Count it differently.* The notes stay where they are and the bar lines move. The app does this already (beats in a bar).
2. *Refit it.* A 4/4 tune becomes 3/4, so every bar must lose a beat, or squeeze four into three. Each way gives a different tune, so the person would have to choose, probably bar by bar.
3. *Change the feel.* 4/4 to 6/8: the beats stay but divide in three rather than two. This is the most mechanical, and close to what swing in `quantize.js` does.

If it's taken up, start with 3. A project that changes meter part-way also needs the timeline, the metronome and the MIDI to follow.

**Suggesting what comes before or after.** Mocked up and set aside: help when stuck, but too easy a way out. See the first principle.

**Useful to one kind of person only:** lyrics, singing an idea in (needs a microphone and pitch detection), lining up with a film, and planned changes of tempo.

**Rhythm.** A rhythm track, and a groove to play along with. Dropped to keep the app small. The metronome stays.

**Later:** fixing a single note, *Make it playable* (a reduction for two hands of something that isn't), handing parts to other instruments, thinning and doubling.

**Never here:** waveform editing, automation, effects chains and mixing beyond mute, solo and volume. That's what the export is for.

# Building it

What to know before building the rest. CLAUDE.md has the rules for the code.

- **Changes** go in `change.js`, applied last in `beatsOf` (`timeline.js`), so they're drawn, played, exported and merged alike. Reverse and stretch move notes in time, which nothing there does yet.
- **Swapping what's heard without stopping** exists: `renew()` in `pieces.js` replaces only what changed. Versions can use it as it is.
- **Theory** (scales, chords, fit) is in `chords.js`. It, and anything like it, has no page code, and has tests.
- **Undo** covers a field only if it's in `FIELDS` (`history.js`). `piece.json` gains fields and never loses them.
- **Storage is shared** by every preview and the live page. Never change what's in someone's databases from a preview.

A project, in short; `timeline.js`, `chords.js` and `change.js` say what each field means. Places are in beats from bar 1.

```
name, created, saved, meter
tempo, bpm, steady, lead, conductor                  see Time
key         { home, scale }, { none: true }, or null while it's a guess
parts       [{ id, name?, sound?, picked?, volume, muted?, solo?, color }]        the four tracks
placed      [{ id, part, at, pick, from?,            from: what it was copied from
               versions: [{ id, name, events, before, sound, from, to, beats, times, quant?, change? }] }]
change      { steps, exact, key, octave, snap }      to come: mode, stretch, flip, reverse
chords      [{ id, at, length, root, notes }]        in order, never overlapping
chordTrack  { sound, volume, muted?, solo?, every? }
region      { from, to, on }                         the loop
aside       [ like placed ]                          only in older pieces: kept, but on no track
```

# How it got here

- **27 December.** Designed, after a mockup on the owner's private [design canvas](https://claude.ai/artifact/PXT2QotnQ6zYNqZPSpPZfC), with up to four parts in one roll, bars before bar 1, a rhythm track, and the first idea conducting.
- **28 December: fewer inventions.** After playing with the first two steps, the owner found it ignored too many conventions. It became four ordinary piano roll tracks and a chord track at one steady tempo, always beginning at bar 1. The rhythm track went.
- **29 December: recording is asked for.** Always recording, inside a project too, was too extreme: it kept forcing the app to assume what each recording was for. So playing and developing were kept apart. The looping window from before was taken out; looped projects open on four tracks as a copy, takes as versions.
- **30 December.** Chords, copying and the first changes were built. The outline for the next chord stopped moving by itself, and playing begins at bar 1 or the loop.
- **1 January 2027.** Pieces became projects, as in other DAWs, and the row of menus became one button. The painted lake and the photograph were taken out, leaving the aurora.

## Answered

| Asked | Answer |
|---|---|
| Does Keep stay? | No. Ideas are organized by session, and sessions by date |
| Are old sessions cleared? | No, only by hand |
| How does tempo work? | Steady, unless the idea that starts the project was played to *Follow me*. Any track can be made the conductor, at any time, and it takes over from whichever did |
| Where does playing along go? | On the armed track, if it's recorded. Otherwise it isn't kept |
| Does a track have one instrument? | Yes, the first idea sets it, and an idea from another goes by the track's and says so |
| What if something goes before bar 1? | The bars are counted again, so the project still begins at bar 1 |
| Where do playing and recording begin? | Bar 1, or the start of the loop |
| Does playing still hide the window? | Outside a project. In one, recording needs it in sight |
| What happens when an idea is dropped on another? | They merge, keeping all the notes. Once on a track, ideas needn't stay separate or linked to scratch |
| Can one wrong note be fixed? | Not for now |
| Where does the chord map go? | Right next to the chord lane |
| How does a chord sound? | All at once, for its whole length; or every bar, half bar or quarter note |
| Do chords come along when a melody is copied? | No, it copies alone. Copied bars bring theirs |
| What if a copy ends out of sight? | Zoom out |
| Do unheard versions show? | No |
| Drag or button? | Both. Neither is easier for everyone |
| Genre? | It isn't set |
| A "maybe" chord? | Not needed now |
