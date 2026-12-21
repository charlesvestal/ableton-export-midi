# Export MIDI

An Ableton Live extension that exports MIDI in bulk.

Live exports MIDI one clip at a time. Export MIDI exports more in one go, as a single multitrack MIDI file or one file per track:

- the whole Arrangement, or one track of it
- a time selection in the Arrangement, across one or more tracks or take lanes
- a Session scene
- a Session track's clips, or any selected Session clips (one file per clip)
- a single clip, exactly as it plays (loop repeats included)

Files include tempo, time signature, key and locators, so they open in another DAW or notation app ready to go.

## Getting started

### 1. Check you can run it

You need Ableton Live Suite with Extensions support: Live 12.4.5 Suite beta or later, or the Live 13 beta, on macOS or Windows.

### 2. Install

1. Download `Export-MIDI-<version>.ablx` from [Releases](../../releases).
2. Open it, or drag it onto Live.

To update later, remove the old version in **Settings > Extensions** first, then install the new one.

### 3. Export something

1. In Live, right-click a MIDI clip, a scene, a MIDI track header, or a time selection in the Arrangement.
2. Open the **Export MIDI** submenu and pick an item.
3. A summary dialog lists what was exported. Click **Reveal in Finder** (Windows: **Show in Explorer**) to open the folder, then drag the file where you want it.

That's it. The table below lists every menu item.

## What you can export

| Right-click on | Item | You get |
|---|---|---|
| A MIDI clip (Arrangement or Session) | Export Clip… | That clip as it plays, starting at bar 1. A looping Session clip gives one pass of the loop. |
| Several selected Session clips | Export Clips… | One file per clip, in a folder |
| A scene (a numbered row in the Main column) | Export Scene (Combined)… | One file with a track for each MIDI track's clip in that row |
| | Export Scene (Separate)… | One file per track, in a folder |
| A MIDI track header | Export Track (Arrangement)… | That track's Arrangement MIDI |
| | Export All Tracks (Arrangement, Combined)… | Every MIDI track's Arrangement MIDI in one multitrack file |
| | Export All Tracks (Arrangement, Separate)… | One file per MIDI track, in a folder |
| | Export Track's Session Clips… | One file per clip in that track's Session slots, in a folder |
| A time selection in the Arrangement | Export Selection (Combined)… / (Separate)… | The selected MIDI tracks (or take lanes) in that range, moved to start at bar 1 |

**Combined** means one multitrack file. **Separate** means one file per track.

## Where files are saved

Live doesn't let extensions show a save dialog or write outside their own folder, so every export goes to:

- macOS: `~/Library/Application Support/Ableton/Extensions Data/<extension id>/Exports/`

Use the **Reveal** button in the summary dialog to get there. Exports never overwrite each other: if a name is taken, the new file gets " 2", " 3", and so on.

## What's in the file

- A standard MIDI file (Type 1, 960 ticks per quarter note) with one track per Live track or clip, named after it.
- The Set's tempo, the first scene's time signature, the Set's key (major and minor scales only), and locators as markers. A scene export uses the scene's own tempo and time signature if it has them.
- Looped clips are written out the way Live plays them. A 2-bar loop in a 16-bar Arrangement clip becomes 16 bars of notes.
- A selected take lane is exported as its own track, named "<track> - <lane>".
- Files in a folder are numbered in order (`01 Bass.mid`, `02 Keys.mid`, …).

Left out:

- Audio tracks, and tracks or clips with no notes.
- Deactivated notes. Deactivated clips too, unless you picked the clip yourself (Export Clip, Export Clips).
- Tempo and time-signature changes, automation, MIDI CC and pitch bend. Live doesn't give extensions access to these yet.

## Troubleshooting

- **Nothing happens when I pick a menu item.** Live must be the active app. If another app is in front when you right-click, Live shows the menu but doesn't run the item. Click into Live and try again.
- **Track items say "(Arrangement)" even in Session View.** Live doesn't tell extensions which view you right-clicked in, so track-header items always export the Arrangement, except Export Track's Session Clips.
- **The export is missing a track.** Only MIDI tracks with notes are exported. Check the track isn't audio and its clips aren't deactivated.

## Contributing

See [DEVELOPMENT.md](DEVELOPMENT.md) for building, testing and the code layout.

## License

MIT. See [LICENSE](LICENSE).
