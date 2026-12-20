/** All times are in beats (quarter notes). */
export interface ExportNote {
  pitch: number;
  start: number;
  duration: number;
  velocity: number;
  releaseVelocity: number;
}

export interface ExportTrack {
  name: string;
  notes: ExportNote[];
}

export interface ExportMarker {
  time: number;
  name: string;
}

export interface TimeSignature {
  numerator: number;
  denominator: number;
}

/** sharpsFlats: -7..7, negative for flats. */
export interface KeySignature {
  sharpsFlats: number;
  minor: boolean;
}

export interface ExportModel {
  name: string;
  tempo: number;
  timeSignature: TimeSignature;
  key: KeySignature | null;
  markers: ExportMarker[];
  tracks: ExportTrack[];
}

/** A time range in beats: [start, end). */
export interface TimeRange {
  start: number;
  end: number;
}

/** Markers sorted by time; with a range, only those in [start, end), moved by -start. */
export function markersInRange(markers: ExportMarker[], range?: TimeRange): ExportMarker[] {
  const kept = range
    ? markers
        .filter((m) => m.time >= range.start && m.time < range.end)
        .map((m) => ({ time: m.time - range.start, name: m.name }))
    : markers.map((m) => ({ ...m }));
  return kept.sort((a, b) => a.time - b.time);
}

/** The given signature if valid (denominator a power of 2), else 4/4. */
export function signatureOrDefault(numerator: number, denominator: number): TimeSignature {
  const valid = numerator > 0 && denominator > 0 && Number.isInteger(Math.log2(denominator));
  return valid ? { numerator, denominator } : { numerator: 4, denominator: 4 };
}

/** `tempo` if it is a positive number (a scene without its own tempo reports -1), else `fallback`. */
export function tempoOrDefault(tempo: number, fallback: number): number {
  return Number.isFinite(tempo) && tempo > 0 ? tempo : fallback;
}

export function countNotes(model: ExportModel): number {
  return model.tracks.reduce((sum, track) => sum + track.notes.length, 0);
}
