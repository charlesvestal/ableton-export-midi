import type { ExportModel, ExportTrack } from "./model.js";

export const PPQ = 960;

/** Events at the same tick are written in this order. */
const META = 0;
const NOTE_OFF = 1;
const NOTE_ON = 2;

interface TrackEvent {
  tick: number;
  order: number;
  bytes: number[];
}

const toTicks = (beats: number) => Math.max(0, Math.round(beats * PPQ));
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, Math.round(value)));

/** MIDI variable-length quantity. */
export function vlq(value: number): number[] {
  let n = value >>> 0;
  const bytes = [n & 0x7f];
  n >>>= 7;
  while (n > 0) {
    bytes.unshift((n & 0x7f) | 0x80);
    n >>>= 7;
  }
  return bytes;
}

function textMeta(type: number, text: string): number[] {
  // Buffer, not TextEncoder: Live's Extension Host sandbox only provides Buffer.
  const data = Array.from(Buffer.from(text, "utf8"));
  return [0xff, type, ...vlq(data.length), ...data];
}

function pushAll(target: number[], source: number[]): void {
  for (const byte of source) target.push(byte);
}

function chunk(id: string, body: number[]): number[] {
  const length = body.length;
  const out = [...id].map((c) => c.charCodeAt(0));
  out.push((length >>> 24) & 0xff, (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff);
  pushAll(out, body);
  return out;
}

function trackChunk(events: TrackEvent[]): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const body: number[] = [];
  let lastTick = 0;
  for (const event of sorted) {
    pushAll(body, vlq(event.tick - lastTick));
    pushAll(body, event.bytes);
    lastTick = event.tick;
  }
  pushAll(body, [0x00, 0xff, 0x2f, 0x00]);
  return chunk("MTrk", body);
}

function conductorEvents(model: ExportModel): TrackEvent[] {
  const microsPerBeat = Math.round(60_000_000 / model.tempo);
  const { numerator, denominator } = model.timeSignature;
  const events: TrackEvent[] = [
    { tick: 0, order: META, bytes: textMeta(0x03, model.name) },
    {
      tick: 0,
      order: META,
      bytes: [0xff, 0x51, 0x03, (microsPerBeat >>> 16) & 0xff, (microsPerBeat >>> 8) & 0xff, microsPerBeat & 0xff],
    },
    { tick: 0, order: META, bytes: [0xff, 0x58, 0x04, numerator, Math.round(Math.log2(denominator)), 24, 8] },
  ];
  if (model.key) {
    events.push({
      tick: 0,
      order: META,
      bytes: [0xff, 0x59, 0x02, model.key.sharpsFlats & 0xff, model.key.minor ? 1 : 0],
    });
  }
  for (const marker of model.markers) {
    events.push({ tick: toTicks(marker.time), order: META, bytes: textMeta(0x06, marker.name) });
  }
  return events;
}

function noteTrackEvents(track: ExportTrack): TrackEvent[] {
  const events: TrackEvent[] = [{ tick: 0, order: META, bytes: textMeta(0x03, track.name) }];
  for (const note of track.notes) {
    const pitch = clamp(note.pitch, 0, 127);
    const on = toTicks(note.start);
    const off = Math.max(on + 1, toTicks(note.start + note.duration));
    events.push({ tick: on, order: NOTE_ON, bytes: [0x90, pitch, clamp(note.velocity, 1, 127)] });
    events.push({ tick: off, order: NOTE_OFF, bytes: [0x80, pitch, clamp(note.releaseVelocity, 0, 127)] });
  }
  return events;
}

/** The model as a Type 1 Standard MIDI File. */
export function writeSmf(model: ExportModel): Uint8Array {
  const trackCount = model.tracks.length + 1;
  const out = chunk("MThd", [0x00, 0x01, (trackCount >>> 8) & 0xff, trackCount & 0xff, (PPQ >>> 8) & 0xff, PPQ & 0xff]);
  pushAll(out, trackChunk(conductorEvents(model)));
  for (const track of model.tracks) pushAll(out, trackChunk(noteTrackEvents(track)));
  return Uint8Array.from(out);
}
