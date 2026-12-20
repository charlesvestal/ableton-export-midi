# Export MIDI

An Ableton Live extension that exports MIDI from clips, Session clips, scenes, tracks and Arrangement selections, as one multitrack MIDI file or one file per track.

Live can only export one MIDI clip at a time. This exports a whole song, a scene, or a selection in one go, with tempo, key, time signature and locators.

## Requirements

Ableton Live Suite with Extensions support: Live 12.4.5 Suite beta or later, or the Live 13 beta. macOS or Windows.

## Install

Download `Export-MIDI-<version>.ablx` from [Releases](../../releases) and open it in Live (or drag it onto Live).

To update, remove the old version in **Settings > Extensions** first, then install the new one.

## Use

Right-click in Live and open the extension's submenu:

| Right-click on | Item | Exports |
|---|---|---|
| A MIDI clip (Arrangement or Session) | Export Clip… | That clip as it plays, starting at bar 1. A Session clip plays once, or one loop if it loops. |
| Several selected Session clips | Export Clips… | One file per clip, in a folder |
| A scene (a numbered row in the Main column) | Export Scene (Combined)… / (Separate)… | The clips in that row, one track per MIDI track: one file, or one file per track in a folder |
| A MIDI track header | Export Track (Arrangement)… | That track's Arrangement MIDI |
| A MIDI track header | Export All Tracks (Arrangement, Combined)… / (Separate)… | Every MIDI track's Arrangement MIDI: one multitrack file, or one file per track in a folder |
| A MIDI track header | Export Track's Session Clips… | One file per clip in that track's Session slots, in a folder |
| A time selection in Arrangement | Export Selection (Combined)… / (Separate)… | The selected MIDI tracks (or take lanes) in that range, moved to start at bar 1 |

Track-header items say "(Arrangement)" because Live doesn't tell extensions which view you right-clicked in.

Live must be the active app: if you right-click in Live while another app is in front, Live shows the menu but doesn't run the item.

## What's in the file

- Type 1 Standard MIDI File, 960 ticks per quarter note.
- One track per Live track (or clip), named after it.
- Tempo, the time signature of the first scene, the Set's key (major and minor scales only), and locators as markers. A scene export uses the scene's own tempo and time signature if it has them.
- A selected take lane is exported as its own track, named "<track> - <lane>".
- Looped clips are written out the way Live plays them.
- Deactivated notes are skipped. Deactivated clips are skipped, except when you pick a clip yourself (Export Clip, Export Clips).
- Separate files are numbered in order (`01 Bass.mid`, `02 Keys.mid`, …). Tracks or clips without notes are skipped.

Not included, because the Extensions SDK doesn't expose them: tempo and time-signature changes, automation, MIDI CC, pitch bend.

## Where files go

Extensions may only write to their own folder, and the SDK has no save dialog, so exports are saved in:

- macOS: `~/Library/Application Support/Ableton/Extensions Data/<extension id>/Exports/`

The summary dialog has a **Reveal in Finder** (Windows: **Show in Explorer**) button, so you can drag the file where you want it. An earlier export is never overwritten: a taken name gets " 2", " 3", …

## Develop

You need the Ableton Extensions SDK tarballs (`ableton-extensions-sdk-*.tgz` and `ableton-extensions-cli-*.tgz`) from Ableton's beta program, copied into `vendor/`. They are not included here. Then:

    npm install
    npm test          # unit tests (Vitest)
    npm start         # build and run in Live (Settings > Extensions > Developer Mode on)
    npm run package   # build the .ablx

`EXTENSION_HOST_PATH` in `.env` must point to Live's `ExtensionHostNodeModule.node`, for example `/Applications/Ableton Live 13 Beta.app/Contents/Helpers/ExtensionHost/ExtensionHostNodeModule.node`.

Code layout:

| File | Does |
|---|---|
| `src/extension.ts` | Menu items and the export flow |
| `src/collect.ts` | Reads the Live Set into a plain export model |
| `src/unroll.ts` | Turns a clip's loop settings and notes into timeline notes |
| `src/smf.ts` | Writes Standard MIDI Files |
| `src/key.ts` | Root note and scale to MIDI key signature |
| `src/save.ts` | File names, saving, revealing in Finder/Explorer |
| `src/dialog.ts` | The summary dialog |
| `src/debug.ts` | Development-only logging and self-test |

Testing against Live:

- `EXPORT_MIDI_DEBUG=1 npm start` logs raw clip data, menu use and dialog events. Installed extensions log to `~/Library/Preferences/Ableton/Live <version>/ExtensionHost.txt`.
- `EXPORT_MIDI_SELFTEST=<path.mid> npm start` exports the open Set as soon as the extension loads, and writes the raw SDK data to `<path.mid>.json`.
- `live-test/run_set.sh <Set.als>` opens a Set in Live, runs the self-test export and checks every Arrangement track and every scene against the `.als`. Live's Factory Pack demo songs make good test Sets (work on copies).
- `live-test/make_fixture.py` builds a test Set with tricky loop layouts from a template Set; `live-test/check.py` checks a self-test export against it; `live-test/compare-consolidated.ts` compares an export with one taken after Live's Consolidate (Cmd+J), which shows how Live really plays loops.

## License

MIT. See [LICENSE](LICENSE).
