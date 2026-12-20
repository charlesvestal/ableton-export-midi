import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import type { ExportModel } from "./model.js";
import { writeSmf } from "./smf.js";

const pad = (n: number) => String(n).padStart(2, "0");

/** A file name like "MIDI Export 124bpm [label ]2026-12-20 09-05.mid". */
export function exportFileName(tempo: number, when: Date, label = ""): string {
  const date = `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`;
  const time = `${pad(when.getHours())}-${pad(when.getMinutes())}`;
  const labelPart = safeName(label) ? ` ${safeName(label)}` : "";
  return `MIDI Export ${Number(tempo.toFixed(2))}bpm${labelPart} ${date} ${time}.mid`;
}

/** `name`, or "name 2", "name 3", … (before any extension) if `folder` already has it. Never overwrites. */
export function uniqueName(folder: string, name: string): string {
  // Only .mid/.midi count as an extension: folder names like "123.46bpm …" have dots too.
  const extension = /\.midi?$/i.test(name) ? extname(name) : "";
  const base = name.slice(0, name.length - extension.length);
  let candidate = name;
  for (let n = 2; existsSync(join(folder, candidate)); n++) candidate = `${base} ${n}${extension}`;
  return candidate;
}

/**
 * Writes the file into `folder` (created if missing) and returns its path.
 * Installed extensions may only write their own storage and temp folders, and
 * importIntoProject rejects .mid files, so exports go to the storage folder.
 */
export async function saveToFolder(folder: string, fileName: string, data: Uint8Array): Promise<string> {
  await mkdir(folder, { recursive: true });
  const path = join(folder, fileName);
  await writeFile(path, data);
  return path;
}

/** "01 Bass.mid": numbered in Set order, padded to the track count, unsafe characters replaced. */
export function separateFileName(index: number, trackCount: number, trackName: string): string {
  const digits = Math.max(2, String(trackCount).length);
  return `${String(index + 1).padStart(digits, "0")} ${safeName(trackName) || "Track"}.mid`;
}

/** Characters that aren't allowed in file names on macOS or Windows become "-". */
function safeName(name: string): string {
  return name.replace(/[/\\:*?"<>|]/g, "-").trim();
}

/** A scene's name, or "Scene N" (counting from 1) if it has none. */
export function sceneLabel(name: string, index: number): string {
  return name.trim() || `Scene ${index + 1}`;
}

/** "Bass - Verse riff.mid", or "Bass.mid" if the clip has no name. */
export function clipFileName(trackName: string, clipName: string): string {
  const parts = [safeName(trackName) || "Track", safeName(clipName)].filter(Boolean);
  return `${parts.join(" - ")}.mid`;
}

/**
 * Writes one file per track that has notes into `folder` (created if missing).
 * Each file has that track plus the model's tempo, time signature, key and markers.
 * Returns the paths written, in Set order.
 */
export async function saveSeparateFiles(folder: string, model: ExportModel): Promise<string[]> {
  const paths: string[] = [];
  for (const [index, track] of model.tracks.entries()) {
    if (track.notes.length === 0) continue;
    const fileName = separateFileName(index, model.tracks.length, track.name);
    paths.push(await saveToFolder(folder, fileName, writeSmf({ ...model, tracks: [track] })));
  }
  return paths;
}

/** The command that shows a file selected in Finder or Explorer, or null if unsupported. */
export function revealCommand(platform: string, path: string): [string, string[]] | null {
  if (platform === "darwin") return ["open", ["-R", path]];
  // Explorer only understands /select,"path" with the quotes inside; see revealFile.
  if (platform === "win32") return ["explorer.exe", [`/select,"${path}"`]];
  return null;
}

/** Shows the file in Finder or Explorer. Failures are ignored: the dialog still shows the path. */
export function revealFile(path: string): void {
  const command = revealCommand(process.platform, path);
  // Verbatim, so Node doesn't wrap the whole /select,"…" argument in another pair of quotes.
  if (command) execFile(command[0], command[1], { windowsVerbatimArguments: true }, () => undefined);
}

/** The command that opens a folder in Finder or Explorer, or null if unsupported. */
export function openFolderCommand(platform: string, folder: string): [string, string[]] | null {
  if (platform === "darwin") return ["open", [folder]];
  if (platform === "win32") return ["explorer.exe", [folder]];
  return null;
}

/** Opens the folder in Finder or Explorer. Failures are ignored: the dialog still shows the path. */
export function openFolder(folder: string): void {
  const command = openFolderCommand(process.platform, folder);
  if (command) execFile(command[0], command[1], () => undefined);
}
