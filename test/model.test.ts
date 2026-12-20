import { describe, expect, it } from "vitest";
import { countNotes, markersInRange, signatureOrDefault, type ExportModel } from "../src/model.js";

describe("markersInRange", () => {
  const markers = [
    { time: 16, name: "Chorus" },
    { time: 0, name: "Intro" },
    { time: 8, name: "Verse" },
  ];
  it("sorts by time when there is no range", () => {
    expect(markersInRange(markers).map((m) => m.name)).toEqual(["Intro", "Verse", "Chorus"]);
  });
  it("keeps markers in [start, end) and moves them by -start", () => {
    expect(markersInRange(markers, { start: 8, end: 16 })).toEqual([{ time: 0, name: "Verse" }]);
  });
});

describe("signatureOrDefault", () => {
  it("keeps a valid signature", () => {
    expect(signatureOrDefault(7, 8)).toEqual({ numerator: 7, denominator: 8 });
  });
  it("falls back to 4/4 for missing or invalid values", () => {
    expect(signatureOrDefault(-1, -1)).toEqual({ numerator: 4, denominator: 4 });
    expect(signatureOrDefault(3, 0)).toEqual({ numerator: 4, denominator: 4 });
    expect(signatureOrDefault(3, 6)).toEqual({ numerator: 4, denominator: 4 });
  });
});

describe("countNotes", () => {
  it("adds up notes across tracks", () => {
    const note = { pitch: 60, start: 0, duration: 1, velocity: 100, releaseVelocity: 64 };
    const model: ExportModel = {
      name: "x",
      tempo: 120,
      timeSignature: { numerator: 4, denominator: 4 },
      key: null,
      markers: [],
      tracks: [
        { name: "a", notes: [note, note] },
        { name: "b", notes: [note] },
      ],
    };
    expect(countNotes(model)).toBe(3);
  });
});
