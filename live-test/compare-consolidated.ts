// Runs the current unrolling on raw SDK data saved before Consolidate, and compares
// the notes with the export taken after Consolidate (Live's own unrolled result).
// Usage: npx tsx live-test/compare-consolidated.ts <before.json> <after.json>
import { readFileSync } from "node:fs";
import { unrollClip } from "../src/unroll.js";

const [beforePath, afterPath] = process.argv.slice(2);
const before = JSON.parse(readFileSync(beforePath, "utf8"));
const after = JSON.parse(readFileSync(afterPath, "utf8"));
const ticks = (beats: number) => Math.round(beats * 960);
const key = (n: { start: number; duration: number; pitch: number }) =>
  `${ticks(n.start)}:${n.pitch}:${ticks(n.start + n.duration) - ticks(n.start)}`;

let ok = true;
for (const track of before.raw) {
  const ours = track.clips
    .filter((c: { isMidi: boolean; muted: boolean }) => c.isMidi && !c.muted)
    .flatMap((c: Parameters<typeof unrollClip>[0] & { notes: Parameters<typeof unrollClip>[1] }) => unrollClip(c, c.notes))
    .map(key)
    .sort();
  const live = after.model.tracks.find((t: { name: string }) => t.name === track.track).notes.map(key).sort();
  const same = JSON.stringify(ours) === JSON.stringify(live);
  ok &&= same;
  console.log(`${track.track}: ${ours.length} vs Live ${live.length} ${same ? "identical" : "DIFFERENT"}`);
}
console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
