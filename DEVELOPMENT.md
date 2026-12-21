# Developing Export MIDI

## Setup

You need the Ableton Extensions SDK tarballs (`ableton-extensions-sdk-*.tgz` and `ableton-extensions-cli-*.tgz`) from Ableton's beta program, copied into `vendor/`. They are not included here. Then:

    npm install
    npm test          # unit tests (Vitest)
    npm start         # build and run in Live (Settings > Extensions > Developer Mode on)
    npm run package   # build the .ablx

`EXTENSION_HOST_PATH` in `.env` must point to Live's `ExtensionHostNodeModule.node`, for example `/Applications/Ableton Live 13 Beta.app/Contents/Helpers/ExtensionHost/ExtensionHostNodeModule.node`.

## Code layout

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

## Testing against Live

- `EXPORT_MIDI_DEBUG=1 npm start` logs raw clip data, menu use and dialog events. Installed extensions log to `~/Library/Preferences/Ableton/Live <version>/ExtensionHost.txt`.
- `EXPORT_MIDI_SELFTEST=<path.mid> npm start` exports the open Set as soon as the extension loads, and writes the raw SDK data to `<path.mid>.json`.
- `live-test/run_set.sh <Set.als>` opens a Set in Live, runs the self-test export and checks every Arrangement track and every scene against the `.als`. Live's Factory Pack demo songs make good test Sets (work on copies).
- `live-test/make_fixture.py` builds a test Set with tricky loop layouts from a template Set; `live-test/check.py` checks a self-test export against it; `live-test/compare-consolidated.ts` compares an export with one taken after Live's Consolidate (Cmd+J), which shows how Live really plays loops.
