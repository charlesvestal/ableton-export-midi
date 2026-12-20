import type { ExportNote, TimeRange } from "./model.js";

/** Arrangement clip timing, in beats. Same names as the SDK's Clip getters. */
export interface ClipTiming {
  startTime: number;
  endTime: number;
  startMarker: number;
  endMarker: number;
  looping: boolean;
  loopStart: number;
  loopEnd: number;
}

/** The fields of the SDK's NoteDescription that the export uses. Times in clip beats. */
export interface ClipNote {
  pitch: number;
  startTime: number;
  duration: number;
  velocity?: number;
  releaseVelocity?: number;
  muted?: boolean;
}

/** One tick at 960 PPQ. */
const MIN_LENGTH = 1 / 960;

/** One straight run through the clip: clip time [from, to) plays at timeline `at`. */
interface Pass {
  from: number;
  to: number;
  at: number;
}

function clipPasses(clip: ClipTiming): Pass[] {
  const length = clip.endTime - clip.startTime;
  if (length <= 0) return [];

  if (!clip.looping) {
    const to = Math.min(clip.endMarker, clip.startMarker + length);
    return to > clip.startMarker ? [{ from: clip.startMarker, to, at: clip.startTime }] : [];
  }

  const loopLength = clip.loopEnd - clip.loopStart;
  if (loopLength <= 0) return [];
  const passes: Pass[] = [];
  let at = clip.startTime;
  // A start marker past the loop end wraps back into the loop (checked against Live's Consolidate).
  let from =
    clip.startMarker < clip.loopEnd
      ? clip.startMarker
      : clip.loopStart + ((((clip.startMarker - clip.loopStart) % loopLength) + loopLength) % loopLength);
  while (clip.endTime - at >= MIN_LENGTH) {
    const to = Math.min(clip.loopEnd, from + (clip.endTime - at));
    passes.push({ from, to, at });
    at += to - from;
    from = clip.loopStart;
  }
  return passes;
}

/**
 * Turns a clip's notes into timeline notes, unrolling loops. With a range,
 * keeps only notes that start inside it, cut at its end and moved by -range.start.
 */
export function unrollClip(clip: ClipTiming, notes: ClipNote[], range?: TimeRange): ExportNote[] {
  const out: ExportNote[] = [];
  for (const pass of clipPasses(clip)) {
    const passEnd = pass.at + (pass.to - pass.from);
    for (const note of notes) {
      if (note.muted) continue;
      if (note.startTime < pass.from || note.startTime >= pass.to) continue;
      let start = pass.at + (note.startTime - pass.from);
      let end = Math.min(start + note.duration, passEnd);
      if (range) {
        if (start < range.start || start >= range.end) continue;
        end = Math.min(end, range.end);
        start -= range.start;
        end -= range.start;
      }
      // Compare in whole ticks: float subtraction can make a 1-tick note look shorter.
      if (Math.round(end / MIN_LENGTH) - Math.round(start / MIN_LENGTH) < 1) continue;
      out.push({
        pitch: note.pitch,
        start,
        duration: end - start,
        velocity: note.velocity ?? 100,
        releaseVelocity: note.releaseVelocity ?? 64,
      });
    }
  }
  return out.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

/**
 * Timing for a Session clip, which has no place on the timeline: put it at 0 and
 * give it one pass (start marker to end marker). If looping, one loop; if the start
 * marker is before the loop, the part before the loop plus one loop.
 */
export function sessionTiming(clip: ClipTiming): ClipTiming {
  const loopLength = clip.loopEnd - clip.loopStart;
  const length = !clip.looping
    ? clip.endMarker - clip.startMarker
    : clip.startMarker < clip.loopStart
      ? clip.loopEnd - clip.startMarker
      : loopLength;
  return { ...clip, startTime: 0, endTime: Math.max(0, length) };
}

/**
 * Clip timing as Live plays it. With looping off, the SDK's endMarker reports Live's
 * OutMarker, which can be stale (e.g. 4 for a clip Live shows ending at beat 32);
 * the real end marker is in loopEnd. Checked in Live 13.0b32.
 */
export function liveTiming(clip: ClipTiming): ClipTiming {
  return clip.looping ? clip : { ...clip, endMarker: clip.loopEnd };
}
