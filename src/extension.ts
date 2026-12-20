import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  initialize,
  MidiClip,
  MidiTrack,
  Scene,
  type ActivationContext,
  type ArrangementSelection,
  type ClipSlotSelection,
  type ContextMenuScope,
  type ExtensionContext,
} from "@ableton-extensions/sdk";
import {
  allMidiTracks,
  clipTrack,
  collectClipModel,
  collectModel,
  collectSceneModel,
  sceneIndex,
  selectedLanes,
  selectedSessionClips,
  toHandle,
  trackLane,
  type Lane,
  trackSessionClips,
} from "./collect.js";
import { logMenuUse, logRawClips, runSelfTest } from "./debug.js";
import { exportSummary, showMessage } from "./dialog.js";
import { countNotes, type ExportModel, type TimeRange } from "./model.js";
import {
  clipFileName,
  exportFileName,
  openFolder,
  revealFile,
  saveSeparateFiles,
  saveToFolder,
  sceneLabel,
  separateFileName,
  uniqueName,
} from "./save.js";
import { writeSmf } from "./smf.js";

type V = "1.0.0";
type Context = ExtensionContext<V>;
const TITLE = "Export MIDI";
const NO_NOTES = ["No MIDI notes found."];
/** Development only: log raw clip data, menu use and dialog events (set EXPORT_MIDI_DEBUG). */
const DEBUG = Boolean(process.env.EXPORT_MIDI_DEBUG);

/** What an export produced: the summary lines, and how to show the result in Finder/Explorer. */
interface ExportResult {
  lines: string[];
  reveal: () => void;
}

/** Where exports go. Developer Mode may not set a storage folder; installed extensions always get one. */
function exportsFolder(context: Context): string {
  return join(context.environment.storageDirectory ?? tmpdir(), "Exports");
}

/** Saves a model as one file, or one file per track. */
async function saveModel(context: Context, model: ExportModel, fileName: string, separate: boolean): Promise<ExportResult> {
  const folder = exportsFolder(context);
  if (separate) {
    const exportFolder = join(folder, uniqueName(folder, fileName.replace(/\.mid$/, "")));
    const paths = await saveSeparateFiles(exportFolder, model);
    return { lines: exportSummary(model, exportFolder, paths.length), reveal: () => openFolder(exportFolder) };
  }
  const path = await saveToFolder(folder, uniqueName(folder, fileName), writeSmf(model));
  return { lines: exportSummary(model, path), reveal: () => revealFile(path) };
}

/** Exports the Arrangement MIDI of `lanes` (optionally only `range`). Returns the result, or null if no notes. */
async function exportTracks(
  context: Context,
  lanes: Lane[],
  label: string,
  range: TimeRange | undefined,
  separate: boolean,
): Promise<ExportResult | null> {
  if (DEBUG) logRawClips(lanes, range);
  const song = context.application.song;
  const fileName = exportFileName(Number(song.tempo), new Date(), label);
  const model = collectModel(song, lanes, { name: fileName.replace(/\.mid$/, ""), range });
  if (countNotes(model) === 0) return null;
  return saveModel(context, model, fileName, separate);
}

/** Exports one clip as it plays, starting at bar 1. */
async function exportClip(context: Context, clip: MidiClip<V>): Promise<ExportResult | null> {
  const fileName = clipFileName(clipTrack(clip)?.name ?? "", clip.name);
  const model = collectClipModel(context.application.song, clip, fileName.replace(/\.mid$/, ""));
  if (countNotes(model) === 0) return null;
  return saveModel(context, model, fileName, false);
}

/** Exports Session clips as one file each, numbered in order, into one folder named with `label`. */
async function exportSessionClips(context: Context, clips: MidiClip<V>[], label: string): Promise<ExportResult | null> {
  const song = context.application.song;
  const folder = exportsFolder(context);
  const exportFolder = join(folder, uniqueName(folder, exportFileName(Number(song.tempo), new Date(), label).replace(/\.mid$/, "")));
  const exported: ExportModel[] = [];
  for (const [index, clip] of clips.entries()) {
    const clipName = clipFileName(clipTrack(clip)?.name ?? "", clip.name).replace(/\.mid$/, "");
    const model = collectClipModel(song, clip, clipName);
    if (countNotes(model) === 0) continue;
    await saveToFolder(exportFolder, separateFileName(index, clips.length, clipName), writeSmf(model));
    exported.push(model);
  }
  if (exported.length === 0) return null;
  const combined = { ...exported[0], markers: [], tracks: exported.flatMap((model) => model.tracks) };
  return { lines: exportSummary(combined, exportFolder, exported.length, "clip"), reveal: () => openFolder(exportFolder) };
}

/** Exports a scene's row of clips as one multitrack file, or one file per track. */
async function exportScene(context: Context, scene: Scene<V>, separate: boolean): Promise<ExportResult | null> {
  const song = context.application.song;
  const index = sceneIndex(song, scene);
  const label = sceneLabel(scene.name, index);
  const model = collectSceneModel(song, index, label);
  // Named after the scene's tempo, which may differ from the Set's current tempo.
  const fileName = exportFileName(model.tempo, new Date(), label);
  model.name = fileName.replace(/\.mid$/, "");
  if (countNotes(model) === 0) return null;
  return saveModel(context, model, fileName, separate);
}

const REVEAL_LABEL = process.platform === "win32" ? "Show in Explorer" : "Reveal in Finder";

/**
 * Runs one menu item's export and shows its summary (with a Reveal button), "no notes",
 * or the error. Finder/Explorer opens only if asked, after the dialog has closed:
 * opening it while the dialog shows takes focus from Live and the dialog can go blank.
 */
async function run(context: Context, exportFn: () => Promise<ExportResult | null>): Promise<void> {
  try {
    const result = await exportFn();
    if (!result) {
      await showMessage(context.ui, TITLE, NO_NOTES);
      return;
    }
    if (DEBUG) console.log("[dialog] opening summary");
    const choice = await showMessage(context.ui, TITLE, result.lines, [{ label: REVEAL_LABEL, value: "reveal" }]);
    if (DEBUG) console.log(`[dialog] closed with ${choice}`);
    if (choice === "reveal") result.reveal();
  } catch (error) {
    console.error("Export MIDI failed", error);
    const message = error instanceof Error ? error.message : String(error);
    await showMessage(context.ui, `${TITLE} failed`, [message]).catch(() => undefined);
  }
}

function selectionRange(selection: ArrangementSelection): TimeRange {
  return { start: Number(selection.time_selection_start), end: Number(selection.time_selection_end) };
}

interface MenuItem {
  scope: ContextMenuScope<V>;
  title: string;
  command: string;
  exportFn: (context: Context, arg: unknown) => Promise<ExportResult | null>;
}

const MENU: MenuItem[] = [
  {
    scope: "MidiClip",
    title: "Export Clip…",
    command: "midiExport.clip",
    exportFn: (context, arg) => exportClip(context, context.getObjectFromHandle(toHandle(arg), MidiClip)),
  },
  {
    scope: "ClipSlotSelection",
    title: "Export Clips…",
    command: "midiExport.sessionClips",
    exportFn: (context, arg) =>
      exportSessionClips(context, selectedSessionClips(context, (arg ?? {}) as ClipSlotSelection), "clips"),
  },
  {
    scope: "MidiTrack",
    title: "Export Track (Arrangement)…",
    command: "midiExport.track",
    exportFn: (context, arg) => {
      const track = context.getObjectFromHandle(toHandle(arg), MidiTrack);
      return exportTracks(context, [trackLane(track)], track.name, undefined, false);
    },
  },
  ...[false, true].map(
    (separate): MenuItem => ({
      scope: "MidiTrack",
      title: `Export All Tracks (Arrangement, ${separate ? "Separate" : "Combined"})…`,
      command: `midiExport.allTracks${separate ? ".separate" : ""}`,
      exportFn: (context) => exportTracks(context, allMidiTracks(context.application.song).map(trackLane), "", undefined, separate),
    }),
  ),
  {
    scope: "MidiTrack",
    title: "Export Track's Session Clips…",
    command: "midiExport.trackSessionClips",
    exportFn: (context, arg) => {
      const track = context.getObjectFromHandle(toHandle(arg), MidiTrack);
      return exportSessionClips(context, trackSessionClips(track), `${track.name} clips`);
    },
  },
  ...[false, true].map(
    (separate): MenuItem => ({
      scope: "Scene",
      title: `Export Scene (${separate ? "Separate" : "Combined"})…`,
      command: `midiExport.scene${separate ? ".separate" : ""}`,
      exportFn: (context, arg) => exportScene(context, context.getObjectFromHandle(toHandle(arg), Scene), separate),
    }),
  ),
  ...[false, true].map(
    (separate): MenuItem => ({
      scope: "MidiTrack.ArrangementSelection",
      title: `Export Selection (${separate ? "Separate" : "Combined"})…`,
      command: `midiExport.selection${separate ? ".separate" : ""}`,
      exportFn: (context, arg) => {
        const selection = (arg ?? {}) as ArrangementSelection;
        return exportTracks(context, selectedLanes(context, selection), "selection", selectionRange(selection), separate);
      },
    }),
  ),
];

export function activate(activation: ActivationContext) {
  const context = initialize(activation, "1.0.0");

  // Development only: export the open Set straight away, without UI.
  const selfTestPath = process.env.EXPORT_MIDI_SELFTEST;
  if (selfTestPath) runSelfTest(context.application.song, selfTestPath);

  for (const item of MENU) {
    context.commands.registerCommand(item.command, (arg: unknown) => {
      if (DEBUG) logMenuUse(context, item.command, arg);
      void run(context, () => item.exportFn(context, arg));
    });
    void context.ui.registerContextMenuAction(item.scope, item.title, item.command);
  }
}
