import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Midi } from "@tonejs/midi";
import { describe, expect, it } from "vitest";
import type { ExportModel } from "../src/model.js";
import {
  clipFileName,
  exportFileName,
  openFolderCommand,
  revealCommand,
  saveSeparateFiles,
  saveToFolder,
  sceneLabel,
  separateFileName,
  uniqueName,
} from "../src/save.js";

describe("exportFileName", () => {
  const when = new Date(2026, 11, 20, 9, 5);
  it("names the file after the tempo and the local time", () => {
    expect(exportFileName(124, when)).toBe("MIDI Export 124bpm 2026-12-20 09-05.mid");
  });
  it("rounds fractional tempos to 2 decimals and adds a label", () => {
    expect(exportFileName(123.456, when, "selection")).toBe("MIDI Export 123.46bpm selection 2026-12-20 09-05.mid");
  });
  it("makes the label safe for file names", () => {
    expect(exportFileName(120, when, "A/B")).toBe("MIDI Export 120bpm A-B 2026-12-20 09-05.mid");
  });
});

describe("saveToFolder", () => {
  it("creates the folder if needed and writes the file", async () => {
    const folder = join(mkdtempSync(join(tmpdir(), "midi-export-test-")), "exports");
    const path = await saveToFolder(folder, "a.mid", Uint8Array.from([1, 2, 3]));
    expect(path).toBe(join(folder, "a.mid"));
    expect(Array.from(readFileSync(path))).toEqual([1, 2, 3]);
  });
});

describe("revealCommand", () => {
  it("uses open -R on macOS", () => {
    expect(revealCommand("darwin", "/x/a.mid")).toEqual(["open", ["-R", "/x/a.mid"]]);
  });
  it("uses explorer /select on Windows, quoting the path itself (names have spaces)", () => {
    expect(revealCommand("win32", "C:\\x y\\a b.mid")).toEqual(["explorer.exe", ['/select,"C:\\x y\\a b.mid"']]);
  });
  it("returns null elsewhere", () => {
    expect(revealCommand("linux", "/x/a.mid")).toBeNull();
  });
});

describe("separateFileName", () => {
  it("numbers files in Set order and keeps the track name", () => {
    expect(separateFileName(0, 3, "Bass")).toBe("01 Bass.mid");
    expect(separateFileName(11, 12, "Keys")).toBe("12 Keys.mid");
  });
  it("uses 3 digits when there are more than 99 tracks", () => {
    expect(separateFileName(4, 120, "Pad")).toBe("005 Pad.mid");
  });
  it("replaces characters that aren't allowed in file names", () => {
    expect(separateFileName(0, 1, 'a/b\\c:d*e?f"g<h>i|j')).toBe("01 a-b-c-d-e-f-g-h-i-j.mid");
  });
  it("names unnamed tracks", () => {
    expect(separateFileName(1, 2, "  ")).toBe("02 Track.mid");
  });
});

describe("clipFileName", () => {
  it("names a clip file after its track and clip", () => {
    expect(clipFileName("Bass", "Verse riff")).toBe("Bass - Verse riff.mid");
  });
  it("leaves out an empty clip name and replaces unsafe characters", () => {
    expect(clipFileName("Keys", " ")).toBe("Keys.mid");
    expect(clipFileName("A/B", "x:y")).toBe("A-B - x-y.mid");
  });
});

describe("sceneLabel", () => {
  it("uses the scene's name", () => {
    expect(sceneLabel("Chorus", 2)).toBe("Chorus");
  });
  it("falls back to the scene number, counting from 1", () => {
    expect(sceneLabel("  ", 2)).toBe("Scene 3");
  });
});

describe("saveSeparateFiles", () => {
  const note = { pitch: 60, start: 0, duration: 1, velocity: 100, releaseVelocity: 64 };
  const model: ExportModel = {
    name: "MIDI Export 120bpm",
    tempo: 120,
    timeSignature: { numerator: 3, denominator: 4 },
    key: { sharpsFlats: 0, minor: false },
    markers: [{ time: 4, name: "Verse" }],
    tracks: [
      { name: "Bass", notes: [note] },
      { name: "Empty", notes: [] },
      { name: "Keys", notes: [note, { ...note, pitch: 64 }] },
    ],
  };

  it("writes one file per track with notes into the folder, numbered in Set order", async () => {
    const folder = join(mkdtempSync(join(tmpdir(), "midi-export-test-")), "MIDI Export 120bpm");
    const paths = await saveSeparateFiles(folder, model);
    expect(paths).toEqual([join(folder, "01 Bass.mid"), join(folder, "03 Keys.mid")]);
    expect(readdirSync(folder).sort()).toEqual(["01 Bass.mid", "03 Keys.mid"]);
  });

  it("gives each file one track plus the tempo, time signature, key and markers", async () => {
    const folder = mkdtempSync(join(tmpdir(), "midi-export-test-"));
    const [, keys] = await saveSeparateFiles(folder, model);
    const midi = new Midi(readFileSync(keys));
    expect(midi.tracks.map((t) => t.name)).toEqual(["Keys"]);
    expect(midi.tracks[0].notes.map((n) => n.midi)).toEqual([60, 64]);
    expect(midi.header.tempos[0].bpm).toBeCloseTo(120, 3);
    expect(midi.header.timeSignatures[0].timeSignature).toEqual([3, 4]);
    expect(midi.header.keySignatures[0]).toMatchObject({ key: "C", scale: "major" });
    expect(midi.header.meta.filter((m) => m.type === "marker").map((m) => m.text)).toEqual(["Verse"]);
  });
});

describe("openFolderCommand", () => {
  it("uses open on macOS and explorer on Windows", () => {
    expect(openFolderCommand("darwin", "/x/f")).toEqual(["open", ["/x/f"]]);
    expect(openFolderCommand("win32", "C:\\x\\f")).toEqual(["explorer.exe", ["C:\\x\\f"]]);
    expect(openFolderCommand("linux", "/x/f")).toBeNull();
  });
});

describe("uniqueName", () => {
  it("keeps a name that isn't taken", () => {
    const folder = mkdtempSync(join(tmpdir(), "midi-export-test-"));
    expect(uniqueName(folder, "a.mid")).toBe("a.mid");
  });
  it("adds 2, 3, … before the extension when the name is taken", () => {
    const folder = mkdtempSync(join(tmpdir(), "midi-export-test-"));
    writeFileSync(join(folder, "a.mid"), "");
    expect(uniqueName(folder, "a.mid")).toBe("a 2.mid");
    writeFileSync(join(folder, "a 2.mid"), "");
    expect(uniqueName(folder, "a.mid")).toBe("a 3.mid");
  });
  it("works for folder names without an extension", () => {
    const folder = mkdtempSync(join(tmpdir(), "midi-export-test-"));
    mkdirSync(join(folder, "MIDI Export 120bpm 2026-12-20 10-58"));
    expect(uniqueName(folder, "MIDI Export 120bpm 2026-12-20 10-58")).toBe("MIDI Export 120bpm 2026-12-20 10-58 2");
  });
  it("doesn't mistake a decimal tempo for an extension", () => {
    const folder = mkdtempSync(join(tmpdir(), "midi-export-test-"));
    mkdirSync(join(folder, "MIDI Export 123.46bpm 2026-12-20 10-58"));
    expect(uniqueName(folder, "MIDI Export 123.46bpm 2026-12-20 10-58")).toBe("MIDI Export 123.46bpm 2026-12-20 10-58 2");
    writeFileSync(join(folder, "MIDI Export 123.46bpm 2026-12-20 10-58.mid"), "");
    expect(uniqueName(folder, "MIDI Export 123.46bpm 2026-12-20 10-58.mid")).toBe("MIDI Export 123.46bpm 2026-12-20 10-58 2.mid");
  });
  it("returns a name when the parent folder doesn't exist yet", () => {
    expect(uniqueName(join(tmpdir(), "midi-export-missing-folder"), "a.mid")).toBe("a.mid");
  });
});
