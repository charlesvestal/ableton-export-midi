import type { KeySignature } from "./model.js";

/** Sharps (+) or flats (-) of each major key, indexed by root pitch class (C = 0). */
const MAJOR_SHARPS_FLATS = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];

/** Key signature for Live's root note and scale name, or null if not major or minor. */
export function keySignatureFor(rootNote: number, scaleName: string): KeySignature | null {
  const pitchClass = ((Math.round(rootNote) % 12) + 12) % 12;
  const scale = scaleName.trim().toLowerCase();
  if (scale === "major" || scale === "ionian") {
    return { sharpsFlats: MAJOR_SHARPS_FLATS[pitchClass], minor: false };
  }
  if (scale === "minor" || scale === "aeolian") {
    return { sharpsFlats: MAJOR_SHARPS_FLATS[(pitchClass + 3) % 12], minor: true };
  }
  return null;
}
