import {
  ClipSlot,
  DataModelObject,
  MidiClip,
  MidiTrack,
  TakeLane,
  Track,
  type ArrangementSelection,
  type ClipSlotSelection,
  type ExtensionContext,
  type Handle,
  type Scene,
  type Song,
} from "@ableton-extensions/sdk";
import { keySignatureFor } from "./key.js";
import { markersInRange, signatureOrDefault, type ExportModel, type TimeRange } from "./model.js";
import { sessionTiming, unrollClip, type ClipNote, type ClipTiming } from "./unroll.js";

type V = "1.0.0";

/** The handle a context-menu command receives: a Handle, or (in some versions) its bare bigint id. */
export function toHandle(arg: unknown): Handle {
  return typeof arg === "bigint" ? { id: arg } : (arg as Handle);
}

/** The Set's MIDI tracks, in Set order. Group tracks are not MIDI tracks, so groups flatten out. */
export function allMidiTracks(song: Song<V>): MidiTrack<V>[] {
  return song.tracks.filter((track): track is MidiTrack<V> => track instanceof MidiTrack);
}

/** MIDI tracks touched by an Arrangement selection (tracks or their take lanes), in Set order. */
export function selectedMidiTracks(context: ExtensionContext<V>, selection: ArrangementSelection): MidiTrack<V>[] {
  const ids = new Set<bigint>();
  for (const handle of selection.selected_lanes ?? []) {
    let object: DataModelObject<V>;
    try {
      object = context.getObjectFromHandle(handle, DataModelObject);
    } catch {
      continue; // a lane type the SDK doesn't know, e.g. an automation lane
    }
    if (object instanceof MidiTrack) {
      ids.add(object.handle.id);
    } else if (object instanceof TakeLane && object.parent instanceof MidiTrack) {
      ids.add(object.parent.handle.id);
    }
  }
  return allMidiTracks(context.application.song).filter((track) => ids.has(track.handle.id));
}

function clipTiming(clip: MidiClip<V>): ClipTiming {
  return {
    startTime: Number(clip.startTime),
    endTime: Number(clip.endTime),
    startMarker: Number(clip.startMarker),
    endMarker: Number(clip.endMarker),
    looping: Boolean(clip.looping),
    loopStart: Number(clip.loopStart),
    loopEnd: Number(clip.loopEnd),
  };
}

function clipNotes(clip: MidiClip<V>): ClipNote[] {
  return clip.notes.map((note) => ({
    pitch: Number(note.pitch),
    startTime: Number(note.startTime),
    duration: Number(note.duration),
    velocity: note.velocity === undefined ? undefined : Number(note.velocity),
    releaseVelocity: note.releaseVelocity === undefined ? undefined : Number(note.releaseVelocity),
    muted: Boolean(note.muted),
  }));
}

export interface CollectOptions {
  /** Name written into the conductor track. */
  name: string;
  /** Only export this Arrangement range, moved to start at 0. */
  range?: TimeRange;
}

export function collectModel(song: Song<V>, tracks: MidiTrack<V>[], options: CollectOptions): ExportModel {
  const { range } = options;
  const exportTracks = tracks.map((track) => ({
    name: track.name,
    notes: track.arrangementClips
      .filter((clip): clip is MidiClip<V> => clip instanceof MidiClip && !clip.muted)
      .flatMap((clip) => unrollClip(clipTiming(clip), clipNotes(clip), range))
      .sort((a, b) => a.start - b.start || a.pitch - b.pitch),
  }));

  return { ...setInfo(song, options.name, range), tracks: exportTracks };
}

/** Tempo, time signature, key and markers (in `range`, if given) for an export named `name`. */
function setInfo(song: Song<V>, name: string, range?: TimeRange): Omit<ExportModel, "tracks"> {
  const firstScene = song.scenes[0];
  const markers = song.cuePoints.map((cuePoint) => ({ time: Number(cuePoint.time), name: cuePoint.name }));
  return {
    name,
    tempo: Number(song.tempo),
    timeSignature: signatureOrDefault(
      Number(firstScene?.signatureNumerator ?? -1),
      Number(firstScene?.signatureDenominator ?? -1),
    ),
    key: keySignatureFor(Number(song.rootNote), song.scaleName),
    markers: markersInRange(markers, range),
  };
}

/** The track a clip belongs to, through its clip slot (Session) or take lane. */
export function clipTrack(clip: MidiClip<V>): Track<V> | null {
  let object = clip.parent;
  while (object && !(object instanceof Track)) object = object.parent;
  return object;
}

/**
 * One clip as it plays, starting at 0, as a one-track model named after its track.
 * An Arrangement clip keeps the locators inside it; a Session clip plays one pass
 * (or one loop) and has no locators. The clip is exported even if deactivated,
 * since the user picked it; deactivated notes are still skipped.
 */
export function collectClipModel(song: Song<V>, clip: MidiClip<V>, name: string): ExportModel {
  const timing = clipTiming(clip);
  const isSession = clip.parent instanceof ClipSlot;
  const range = isSession ? undefined : { start: timing.startTime, end: timing.endTime };
  const notes = isSession ? sessionClipNotes(clip) : unrollClip(timing, clipNotes(clip), range);
  const info = setInfo(song, name, range);
  return {
    ...info,
    markers: isSession ? [] : info.markers,
    tracks: [{ name: clipTrack(clip)?.name ?? clip.name, notes }],
  };
}

/** The MIDI clips in a Session clip slot selection, in selection order. Empty slots and audio clips are skipped. */
export function selectedSessionClips(context: ExtensionContext<V>, selection: ClipSlotSelection): MidiClip<V>[] {
  const clips: MidiClip<V>[] = [];
  for (const handle of selection.selected_clip_slots ?? []) {
    try {
      const clip = context.getObjectFromHandle(handle, ClipSlot).clip;
      if (clip instanceof MidiClip) clips.push(clip);
    } catch {
      // not a clip slot the SDK can resolve
    }
  }
  return clips;
}

/** A Session clip's notes as it plays: one pass, or one loop from its start marker, starting at 0. */
function sessionClipNotes(clip: MidiClip<V>) {
  return unrollClip(sessionTiming(clipTiming(clip)), clipNotes(clip));
}

/** The active (not deactivated) MIDI clips in a track's Session clip slots, top to bottom. */
export function trackSessionClips(track: MidiTrack<V>): MidiClip<V>[] {
  return track.clipSlots
    .map((slot) => slot.clip)
    .filter((clip): clip is MidiClip<V> => clip instanceof MidiClip && !clip.muted);
}

/** The scene's position in the Set, or -1. */
export function sceneIndex(song: Song<V>, scene: Scene<V>): number {
  return song.scenes.findIndex((candidate) => candidate.handle.id === scene.handle.id);
}

/**
 * A scene as one model: one track per MIDI track that has an active clip in the
 * scene's row, each clip one pass (or one loop) from 0. No locators.
 */
export function collectSceneModel(song: Song<V>, index: number, name: string): ExportModel {
  const tracks = allMidiTracks(song).flatMap((track) => {
    const clip = track.clipSlots[index]?.clip;
    return clip instanceof MidiClip && !clip.muted ? [{ name: track.name, notes: sessionClipNotes(clip) }] : [];
  });
  return { ...setInfo(song, name), markers: [], tracks };
}
