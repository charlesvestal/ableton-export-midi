import { describe, expect, it } from "vitest";
import { liveTiming, sessionTiming, unrollClip, type ClipNote, type ClipTiming } from "../src/unroll.js";

const clip = (c: Partial<ClipTiming>): ClipTiming => ({
  startTime: 0,
  endTime: 4,
  startMarker: 0,
  endMarker: 4,
  looping: false,
  loopStart: 0,
  loopEnd: 4,
  ...c,
});
const note = (startTime: number, duration = 0.5, extra: Partial<ClipNote> = {}): ClipNote => ({
  pitch: 60,
  startTime,
  duration,
  velocity: 90,
  releaseVelocity: 40,
  ...extra,
});
const starts = (notes: { start: number }[]) => notes.map((n) => n.start);

describe("unrollClip, not looping", () => {
  it("places notes on the timeline and cuts them at the clip end", () => {
    const out = unrollClip(clip({ startTime: 8, endTime: 12 }), [note(0, 1), note(3.5, 2)]);
    expect(out).toEqual([
      { pitch: 60, start: 8, duration: 1, velocity: 90, releaseVelocity: 40 },
      { pitch: 60, start: 11.5, duration: 0.5, velocity: 90, releaseVelocity: 40 },
    ]);
  });

  it("starts playback at startMarker", () => {
    const out = unrollClip(clip({ startTime: 0, endTime: 4, startMarker: 1, endMarker: 5 }), [note(0), note(1)]);
    expect(starts(out)).toEqual([0]);
  });
});

describe("unrollClip, looping", () => {
  it("repeats the loop until the clip end and cuts notes at the loop end", () => {
    const out = unrollClip(
      clip({ looping: true, loopStart: 0, loopEnd: 2, startTime: 0, endTime: 5 }),
      [note(0, 0.5), note(1.5, 1)],
    );
    expect(starts(out)).toEqual([0, 1.5, 2, 3.5, 4]);
    expect(out.map((n) => n.duration)).toEqual([0.5, 0.5, 0.5, 0.5, 0.5]);
  });

  it("plays from a startMarker inside the loop first", () => {
    const out = unrollClip(
      clip({ looping: true, loopStart: 0, loopEnd: 4, startMarker: 2, startTime: 10, endTime: 16 }),
      [note(0, 0.25), note(3, 0.25)],
    );
    expect(starts(out)).toEqual([11, 12, 15]);
  });

  it("plays the part before loopStart once when startMarker is earlier", () => {
    const out = unrollClip(
      clip({ looping: true, loopStart: 2, loopEnd: 4, startMarker: 0, startTime: 0, endTime: 6 }),
      [note(0, 0.25), note(2, 0.25)],
    );
    expect(starts(out)).toEqual([0, 2, 4]);
  });

  it("keeps notes exactly one tick long wherever they start", () => {
    const notes = Array.from({ length: 200 }, (_, i) => note(i * 0.0137 + 0.1, 1 / 960));
    const out = unrollClip(clip({ endTime: 4, endMarker: 4 }), notes);
    expect(out).toHaveLength(200);
  });

  it("wraps a startMarker past loopEnd back into the loop, as Live does", () => {
    // Checked against Live 13.0b32: Consolidate on loop 0-4 with start marker 5 starts at loop position 1.
    const out = unrollClip(
      clip({ looping: true, loopStart: 0, loopEnd: 4, startMarker: 5, startTime: 0, endTime: 9 }),
      [note(0, 0.25), note(1.5, 0.25)],
    );
    expect(starts(out)).toEqual([0.5, 3, 4.5, 7, 8.5]);
  });

  it("drops notes cut to less than one tick", () => {
    const out = unrollClip(clip({ looping: true, loopStart: 0, loopEnd: 2, endTime: 2 }), [note(1.9995, 1)]);
    expect(out).toEqual([]);
  });
});

describe("unrollClip, note fields", () => {
  it("skips deactivated notes", () => {
    expect(unrollClip(clip({}), [note(0, 1, { muted: true })])).toEqual([]);
  });

  it("defaults velocity to 100 and release velocity to 64", () => {
    const out = unrollClip(clip({}), [{ pitch: 62, startTime: 0, duration: 1 }]);
    expect(out).toEqual([{ pitch: 62, start: 0, duration: 1, velocity: 100, releaseVelocity: 64 }]);
  });
});

describe("unrollClip, with a range", () => {
  it("keeps notes starting inside the range, cuts at its end, moves by -start", () => {
    const out = unrollClip(clip({ endTime: 8, endMarker: 8 }), [note(1, 2), note(3, 4), note(7, 0.5)], {
      start: 2,
      end: 6,
    });
    expect(out).toEqual([{ pitch: 60, start: 1, duration: 3, velocity: 90, releaseVelocity: 40 }]);
  });
});

describe("sessionTiming", () => {
  it("places a non-looping clip at 0, from start marker to end marker", () => {
    const timing = sessionTiming(clip({ startTime: 0, endTime: 99, startMarker: 1, endMarker: 5 }));
    expect(timing).toMatchObject({ startTime: 0, endTime: 4, startMarker: 1, endMarker: 5, looping: false });
  });

  it("plays the part before the loop plus one loop when the start marker is before the loop", () => {
    const timing = sessionTiming(clip({ looping: true, loopStart: 4, loopEnd: 8, startMarker: 0, endTime: 99 }));
    expect(timing).toMatchObject({ startTime: 0, endTime: 8, startMarker: 0 });
    const out = unrollClip(timing, [note(1), note(5)]);
    expect(starts(out)).toEqual([1, 5]);
  });

  it("gives a looping clip one loop's length, starting at its start marker", () => {
    const timing = sessionTiming(clip({ looping: true, loopStart: 2, loopEnd: 6, startMarker: 3, endTime: 99 }));
    expect(timing).toMatchObject({ startTime: 0, endTime: 4, startMarker: 3, looping: true });
    const out = unrollClip(timing, [note(2), note(3), note(5.5)]);
    expect(starts(out)).toEqual([0, 2.5, 3]);
  });
});

describe("liveTiming", () => {
  it("uses loopEnd as the end marker when looping is off", () => {
    // Checked in Live 13.0b32: a Loop-off Session clip showed End 9.1.1 (beat 32)
    // while the SDK's endMarker said 4 (Live's stale OutMarker).
    expect(liveTiming(clip({ looping: false, startMarker: 0, endMarker: 4, loopStart: 0, loopEnd: 32 }))).toMatchObject({
      endMarker: 32,
    });
  });
  it("leaves a looping clip alone", () => {
    const looping = clip({ looping: true, endMarker: 7.5, loopStart: 0, loopEnd: 4 });
    expect(liveTiming(looping)).toEqual(looping);
  });
  it("makes a Loop-off Session clip play to its real end", () => {
    const timing = sessionTiming(liveTiming(clip({ looping: false, startMarker: 0, endMarker: 4, loopStart: 0, loopEnd: 32 })));
    expect(timing.endTime).toBe(32);
  });
});
