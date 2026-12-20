"""Builds a Live Set with tricky clip loop layouts from a template Set.

Usage: python3 make_fixture.py <template Project dir> <template .als name> <output Project dir>
"""
import gzip
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

template_dir, als_name, out_dir = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])

# (track name, clip index) -> loop layout. start marker = LoopStart + StartRelative.
LAYOUTS = {
    ("2-MIDI", 0): {"disabled": True},  # deactivated clip
    ("2-MIDI", 1): {"loop": (0, 4), "start_rel": 0, "length": 14},  # 1-bar loop, 3.5 passes
    ("2-MIDI", 2): {"loop": (2, 6), "start_rel": 1, "length": 10},  # start marker inside loop
    ("3-MIDI", 0): {"loop": (4, 8), "start_rel": -3.0, "length": 12},  # start marker before loop
    ("4-MIDI", 0): {"disabled": False, "loop": (0, 4), "start_rel": 5, "length": 9},  # start marker after loop end
}


def set_value(parent, path, value):
    parent.find(path).set("Value", str(value).lower() if isinstance(value, bool) else str(value))


root = ET.fromstring(gzip.decompress((template_dir / als_name).read_bytes()))
for track in root.iter("MidiTrack"):
    name = track.find("Name/EffectiveName").get("Value")
    for index, clip in enumerate(track.findall(".//ArrangerAutomation/Events/MidiClip")):
        layout = LAYOUTS.get((name, index))
        if not layout:
            continue
        if "disabled" in layout:
            set_value(clip, "Disabled", layout["disabled"])
        if "loop" in layout:
            loop_start, loop_end = layout["loop"]
            loop = clip.find("Loop")
            set_value(loop, "LoopOn", True)
            set_value(loop, "LoopStart", loop_start)
            set_value(loop, "LoopEnd", loop_end)
            set_value(loop, "StartRelative", layout["start_rel"])
            set_value(loop, "OutMarker", loop_end)
            set_value(loop, "HiddenLoopStart", loop_start)
            set_value(loop, "HiddenLoopEnd", loop_end)
            start = float(clip.find("CurrentStart").get("Value"))
            set_value(clip, "CurrentEnd", start + layout["length"])

if out_dir.exists():
    shutil.rmtree(out_dir)
shutil.copytree(template_dir, out_dir, ignore=shutil.ignore_patterns("Backup", "*.als"))
(out_dir / "fixture.als").write_bytes(gzip.compress(ET.tostring(root, xml_declaration=True, encoding="UTF-8")))
print(out_dir / "fixture.als")
