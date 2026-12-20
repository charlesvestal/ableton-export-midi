import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DataModelObject, MidiClip, type ExtensionContext, type Song } from "@ableton-extensions/sdk";
import { allMidiTracks, collectModel, collectSceneModel, toHandle, trackLane, type Lane } from "./collect.js";
import type { TimeRange } from "./model.js";
import { writeSmf } from "./smf.js";

type V = "1.0.0";

const toJson = (value: unknown) =>
  JSON.stringify(value, (_key, v: unknown) => (typeof v === "bigint" ? Number(v) : v), 2);

/** What the SDK reports for each Arrangement clip, unprocessed. */
function rawClips(lanes: Lane[]) {
  return lanes.map((lane) => ({
    track: lane.name,
    clips: lane.clips.map((clip) => ({
      isMidi: clip instanceof MidiClip,
      muted: clip.muted,
      startTime: clip.startTime,
      endTime: clip.endTime,
      startMarker: clip.startMarker,
      endMarker: clip.endMarker,
      looping: clip.looping,
      loopStart: clip.loopStart,
      loopEnd: clip.loopEnd,
      notes: clip instanceof MidiClip ? clip.notes : [],
    })),
  }));
}

/** Logs the raw clip data (EXPORT_MIDI_DEBUG). */
export function logRawClips(lanes: Lane[], range?: TimeRange): void {
  console.log(`[debug] range ${toJson(range ?? null)}`);
  console.log(`[debug] ${toJson(rawClips(lanes))}`);
}

/**
 * Exports the whole Set to `path` without any UI, and writes the raw SDK data,
 * the export model and every scene's model to `<path>.json` (EXPORT_MIDI_SELFTEST).
 */
export function runSelfTest(song: Song<V>, path: string): void {
  try {
    const lanes = allMidiTracks(song).map(trackLane);
    const model = collectModel(song, lanes, { name: "selftest" });
    writeFileSync(path, writeSmf(model));
    const scenes = song.scenes.map((_scene, index) => collectSceneModel(song, index, `scene ${index + 1}`));
    const sessionLanes = allMidiTracks(song).map((track) => ({
      name: track.name,
      clips: track.clipSlots.flatMap((slot) => (slot.clip ? [slot.clip] : [])),
    }));
    writeFileSync(`${path}.json`, toJson({ raw: rawClips(lanes), rawSession: rawClips(sessionLanes), model, scenes }));
    console.log(`[selftest] wrote ${path}`);
  } catch (error) {
    console.error("[selftest] failed", error);
  }
}

/** The SDK class name of the object behind a context-menu handle, and its name if it has one. */
function describeObject(context: ExtensionContext<V>, arg: unknown) {
  try {
    const object = context.getObjectFromHandle(toHandle(arg), DataModelObject);
    const className = (object.constructor as { className?: string }).className ?? "?";
    const name = (object as { name?: unknown }).name;
    return { className, name: typeof name === "string" ? name : undefined };
  } catch (error) {
    return { className: "unresolved", error: String(error) };
  }
}

/** A short description of what a context-menu command received. */
function describeArg(context: ExtensionContext<V>, arg: unknown) {
  if (arg && typeof arg === "object" && "time_selection_start" in arg) {
    const selection = arg as { time_selection_start: number; time_selection_end: number; selected_lanes?: unknown[] };
    return {
      kind: "ArrangementSelection",
      start: selection.time_selection_start,
      end: selection.time_selection_end,
      lanes: (selection.selected_lanes ?? []).map((lane) => describeObject(context, lane)),
    };
  }
  if (arg && typeof arg === "object" && "selected_clip_slots" in arg) {
    const slots = (arg as { selected_clip_slots?: unknown[] }).selected_clip_slots ?? [];
    return { kind: "ClipSlotSelection", slots: slots.map((slot) => describeObject(context, slot)) };
  }
  return { kind: "object", argType: typeof arg, ...describeObject(context, arg) };
}

/**
 * Records which menu item was used and what Live passed, to learn which context-menu
 * scopes Live shows together. Written to menu-log.jsonl in the storage folder.
 */
export function logMenuUse(context: ExtensionContext<V>, commandId: string, arg: unknown): void {
  try {
    const line = toJson({ time: new Date().toISOString(), command: commandId, arg: describeArg(context, arg) });
    console.log(`[menu] ${line}`);
    const folder = context.environment.storageDirectory ?? tmpdir();
    mkdirSync(folder, { recursive: true });
    appendFileSync(join(folder, "menu-log.jsonl"), `${line.replace(/\n\s*/g, " ")}\n`);
  } catch (error) {
    console.error("[menu] could not log", error);
  }
}
