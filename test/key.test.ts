import { describe, expect, it } from "vitest";
import { keySignatureFor } from "../src/key.js";

describe("keySignatureFor", () => {
  it.each([
    [0, 0],
    [7, 1],
    [2, 2],
    [5, -1],
    [1, -5],
    [6, 6],
    [10, -2],
  ])("major root %i has %i sharps/flats", (root, sf) => {
    expect(keySignatureFor(root, "Major")).toEqual({ sharpsFlats: sf, minor: false });
  });

  it.each([
    [9, 0],
    [4, 1],
    [2, -1],
    [0, -3],
  ])("minor root %i has %i sharps/flats", (root, sf) => {
    expect(keySignatureFor(root, "Minor")).toEqual({ sharpsFlats: sf, minor: true });
  });

  it("accepts Ionian and Aeolian, any case", () => {
    expect(keySignatureFor(0, "ionian")).toEqual({ sharpsFlats: 0, minor: false });
    expect(keySignatureFor(9, "AEOLIAN")).toEqual({ sharpsFlats: 0, minor: true });
  });

  it("returns null for other scales", () => {
    expect(keySignatureFor(2, "Dorian")).toBeNull();
    expect(keySignatureFor(0, "")).toBeNull();
  });

  it("wraps root notes outside 0-11", () => {
    expect(keySignatureFor(19, "Major")).toEqual({ sharpsFlats: 1, minor: false });
  });
});
