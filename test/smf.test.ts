import { Midi } from "@tonejs/midi";
import { describe, expect, it } from "vitest";
import type { ExportModel } from "../src/model.js";
import { vlq, writeSmf } from "../src/smf.js";

const model: ExportModel = {
  name: "MIDI Export 124bpm",
  tempo: 124,
  timeSignature: { numerator: 3, denominator: 4 },
  key: { sharpsFlats: 1, minor: false },
  markers: [
    { time: 0, name: "Intro" },
    { time: 8, name: "Verse" },
  ],
  tracks: [
    {
      name: "Bass",
      notes: [
        { pitch: 36, start: 0, duration: 1, velocity: 100, releaseVelocity: 64 },
        { pitch: 36, start: 1, duration: 0.5, velocity: 200, releaseVelocity: -5 },
      ],
    },
    { name: "Empty", notes: [] },
  ],
};

describe("vlq", () => {
  it("encodes variable-length quantities", () => {
    expect(vlq(0)).toEqual([0x00]);
    expect(vlq(127)).toEqual([0x7f]);
    expect(vlq(128)).toEqual([0x81, 0x00]);
    expect(vlq(0x3fff)).toEqual([0xff, 0x7f]);
    expect(vlq(0x200000)).toEqual([0x81, 0x80, 0x80, 0x00]);
  });
});

describe("writeSmf", () => {
  const bytes = writeSmf(model);
  // @tonejs/midi reads the conductor track into midi.header and leaves it out of midi.tracks.
  const midi = new Midi(bytes);

  it("writes a Type 1 header with a conductor track plus one track per Live track at 960 PPQ", () => {
    expect(Array.from(bytes.slice(0, 14))).toEqual([
      0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 3, 0x03, 0xc0,
    ]);
    expect(midi.header.ppq).toBe(960);
    expect(midi.tracks).toHaveLength(2);
    expect(midi.header.name).toBe("MIDI Export 124bpm");
  });

  it("writes tempo, time signature, key signature and markers", () => {
    expect(midi.header.tempos[0].bpm).toBeCloseTo(124, 3);
    expect(midi.header.timeSignatures[0].timeSignature).toEqual([3, 4]);
    expect(midi.header.keySignatures[0]).toMatchObject({ key: "G", scale: "major" });
    const markers = midi.header.meta.filter((m) => m.type === "marker").map((m) => [m.text, m.ticks]);
    expect(markers).toEqual([
      ["Intro", 0],
      ["Verse", 7680],
    ]);
  });

  it("writes named note tracks with clamped velocities and full-length back-to-back notes", () => {
    expect(midi.tracks[0].name).toBe("Bass");
    const notes = midi.tracks[0].notes.map((n) => [
      n.midi,
      n.ticks,
      n.durationTicks,
      Math.round(n.velocity * 127),
      Math.round(n.noteOffVelocity * 127),
    ]);
    expect(notes).toEqual([
      [36, 0, 960, 100, 64],
      [36, 960, 480, 127, 0],
    ]);
    expect(midi.tracks[0].channel).toBe(0);
  });

  it("writes empty tracks", () => {
    expect(midi.tracks[1].name).toBe("Empty");
    expect(midi.tracks[1].notes).toHaveLength(0);
  });

  it("works without TextEncoder, which Live's Extension Host sandbox does not provide", () => {
    const saved = globalThis.TextEncoder;
    // @ts-expect-error simulating the Extension Host's globals
    delete globalThis.TextEncoder;
    try {
      const names = new Midi(writeSmf({ ...model, markers: [{ time: 0, name: "Café" }] }));
      expect(names.tracks[0].name).toBe("Bass");
      expect(names.header.meta[0].text).toBe(Buffer.from("Café", "utf8").toString("latin1"));
    } finally {
      globalThis.TextEncoder = saved;
    }
  });

  it("omits the key signature when key is null", () => {
    const noKey = new Midi(writeSmf({ ...model, key: null, markers: [] }));
    expect(noKey.header.keySignatures).toHaveLength(0);
    expect(noKey.header.meta.filter((m) => m.type === "marker")).toHaveLength(0);
  });
});
