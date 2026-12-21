"""Builds a Live Set for comparing Live's own Export MIDI Clip with Export Clip.

Usage: python3 make_export_compare.py <fixture Project dir> <output Project dir>

Starts from the fixture Set (see make_fixture.py) and sets up three named clips
whose notes have varied velocity and release velocity, a deactivated note, a note
with 50% chance and a note with velocity deviation:

  A-loop   2-MIDI, Arrangement: 1-bar loop in a 14-beat clip
  S-loop   3-MIDI, Session slot 1: plain 1-bar loop
  S-intro  4-MIDI, Session slot 1: start marker 2 beats before a 2-beat loop
"""
import gzip
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

fixture_dir, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
ARR = ".//ArrangerAutomation/Events/MidiClip"
SES = ".//MainSequencer/ClipSlotList/ClipSlot/ClipSlot/Value/MidiClip"

# (track, clip path, index) -> (clip name, loop change or None)
CLIPS = {
    ("2-MIDI", ARR, 1): ("A-loop", None),
    ("3-MIDI", SES, 0): ("S-loop", None),
    ("4-MIDI", SES, 0): ("S-intro", {"LoopStart": 2, "LoopEnd": 4, "StartRelative": -2,
                                     "HiddenLoopStart": 2, "HiddenLoopEnd": 4, "OutMarker": 4}),
}


def vary_notes(clip):
    """Distinct velocities in time order, plus one each of: deactivated, 50% chance, deviation."""
    events = sorted(clip.iter("MidiNoteEvent"), key=lambda e: float(e.get("Time")))
    for i, event in enumerate(events):
        event.set("Velocity", str(min(127, 10 + i * 11)))
        event.set("OffVelocity", str(min(127, 20 + i * 9)))
        event.set("IsEnabled", "false" if i == 2 else "true")
        event.set("Probability", "0.5" if i == 3 else "1")
        event.set("VelocityDeviation", "30" if i == 4 else "0")
    return len(events)


root = ET.fromstring(gzip.decompress((fixture_dir / "fixture.als").read_bytes()))
for track in root.iter("MidiTrack"):
    name = track.find("Name/EffectiveName").get("Value")
    for (track_name, path, index), (clip_name, loop) in CLIPS.items():
        if track_name != name:
            continue
        clip = track.findall(path)[index]
        clip.find("Name").set("Value", clip_name)
        for key, value in (loop or {}).items():
            clip.find(f"Loop/{key}").set("Value", str(value))
        print(f"{clip_name}: {vary_notes(clip)} notes")

if out_dir.exists():
    shutil.rmtree(out_dir)
shutil.copytree(fixture_dir, out_dir, ignore=shutil.ignore_patterns("Backup", "*.als"))
(out_dir / "export-compare.als").write_bytes(gzip.compress(ET.tostring(root, xml_declaration=True, encoding="UTF-8")))
print(out_dir / "export-compare.als")
