"""Checks a self-test export against the Live Set it came from.

Usage: python3 check.py <Set .als> <selftest .mid.json>

Works out the expected notes from the .als XML with its own unrolling code,
then compares them with the export model and the raw SDK clip data.
"""
import gzip
import json
import sys
import xml.etree.ElementTree as ET

als_path, json_path = sys.argv[1], sys.argv[2]
root = ET.fromstring(gzip.decompress(open(als_path, "rb").read()))
result = json.load(open(json_path))
TICK = 1 / 960
failures = []


def val(node, path, cast=float):
    raw = node.find(path).get("Value")
    return raw == "true" if cast is bool else cast(raw)


def clip_layout(clip):
    loop_start = val(clip, "Loop/LoopStart")
    return {
        "start": val(clip, "CurrentStart"),
        "end": val(clip, "CurrentEnd"),
        "looping": val(clip, "Loop/LoopOn", bool),
        "loop_start": loop_start,
        "loop_end": val(clip, "Loop/LoopEnd"),
        "start_marker": loop_start + val(clip, "Loop/StartRelative"),
        "disabled": val(clip, "Disabled", bool),
    }


def clip_notes(clip):
    for key_track in clip.findall(".//Notes/KeyTracks/KeyTrack"):
        pitch = int(key_track.find("MidiKey").get("Value"))
        for note in key_track.findall("Notes/MidiNoteEvent"):
            if note.get("IsEnabled") == "false":
                continue
            yield pitch, float(note.get("Time")), float(note.get("Duration"))


def expected_notes(layout, notes):
    """Timeline (start, pitch, duration) for one clip, written independently of unroll.ts."""
    out = []
    length = layout["end"] - layout["start"]
    if not layout["looping"]:
        segments = [(layout["start_marker"], layout["start_marker"] + length, layout["start"])]
    else:
        segments, at = [], layout["start"]
        loop_length = layout["loop_end"] - layout["loop_start"]
        # Live wraps a start marker past the loop end back into the loop (seen with Consolidate).
        seg_from = (layout["start_marker"] if layout["start_marker"] < layout["loop_end"]
                    else layout["loop_start"] + (layout["start_marker"] - layout["loop_start"]) % loop_length)
        while layout["end"] - at > 1e-9:
            seg_to = min(layout["loop_end"], seg_from + (layout["end"] - at))
            segments.append((seg_from, seg_to, at))
            at += seg_to - seg_from
            seg_from = layout["loop_start"]
    for seg_from, seg_to, at in segments:
        for pitch, time, duration in notes:
            if seg_from <= time < seg_to:
                start = at + time - seg_from
                end = min(start + duration, at + seg_to - seg_from)
                if round(end / TICK) - round(start / TICK) >= 1:
                    out.append((round(start / TICK), pitch, round(end / TICK) - round(start / TICK)))
    return out


model_tracks = {t["name"]: t for t in result["model"]["tracks"]}
raw_tracks = {t["track"]: t for t in result["raw"]}

for track in root.iter("MidiTrack"):
    name = track.find("Name/EffectiveName").get("Value")
    clips = track.findall(".//ArrangerAutomation/Events/MidiClip")
    expected = []
    for index, clip in enumerate(clips):
        layout = clip_layout(clip)
        raw = raw_tracks[name]["clips"][index]
        # What the SDK reports should match the .als.
        for als_key, sdk_key in [("start", "startTime"), ("end", "endTime"), ("loop_start", "loopStart"),
                                 ("loop_end", "loopEnd"), ("start_marker", "startMarker")]:
            if abs(layout[als_key] - raw[sdk_key]) > 1e-6:
                failures.append(f"{name} clip {index}: .als {als_key}={layout[als_key]} but SDK {sdk_key}={raw[sdk_key]}")
        if layout["looping"] != raw["looping"] or layout["disabled"] != raw["muted"]:
            failures.append(f"{name} clip {index}: looping/disabled differ (.als {layout['looping']}/{layout['disabled']}, SDK {raw['looping']}/{raw['muted']})")
        print(f"{name} clip {index}: {layout} | SDK endMarker={raw['endMarker']}")
        if not layout["disabled"]:
            expected += expected_notes(layout, list(clip_notes(clip)))
    actual = [(round(n["start"] / TICK), n["pitch"], round((n["start"] + n["duration"]) / TICK) - round(n["start"] / TICK))
              for n in model_tracks[name]["notes"]]
    expected.sort()
    actual.sort()
    if expected != actual:
        missing = sorted(set(expected) - set(actual))[:5]
        extra = sorted(set(actual) - set(expected))[:5]
        failures.append(f"{name}: expected {len(expected)} notes, got {len(actual)}; missing {missing}; extra {extra}")
    else:
        print(f"{name}: {len(actual)} notes match")

def session_expected(layout, notes):
    """A Session clip as it plays once: start to end marker; if looping, one loop, or the
    part before the loop plus one loop. Written independently of unroll.ts/sessionTiming."""
    loop_length = layout["loop_end"] - layout["loop_start"]
    if not layout["looping"]:
        length = layout["loop_end"] - layout["start_marker"]  # with looping off, LoopEnd is the end marker
    elif layout["start_marker"] < layout["loop_start"]:
        length = layout["loop_end"] - layout["start_marker"]
    else:
        length = loop_length
    return expected_notes({**layout, "start": 0.0, "end": length}, notes)


scene_models = result.get("scenes", [])
midi_tracks = list(root.iter("MidiTrack"))
for index, scene_model in enumerate(scene_models):
    expected_tracks = []
    for track in midi_tracks:
        slots = track.findall(".//MainSequencer/ClipSlotList/ClipSlot")
        clip = slots[index].find("ClipSlot/Value/MidiClip") if index < len(slots) else None
        if clip is None or val(clip, "Disabled", bool):
            continue
        layout = clip_layout(clip)
        notes = sorted(session_expected(layout, list(clip_notes(clip))))
        expected_tracks.append((track.find("Name/EffectiveName").get("Value"), notes))
    actual_tracks = [(t["name"], sorted((round(n["start"] / TICK), n["pitch"], round((n["start"] + n["duration"]) / TICK) - round(n["start"] / TICK)) for n in t["notes"]))
                     for t in scene_model["tracks"]]
    if expected_tracks != actual_tracks:
        names_e = [(n, len(x)) for n, x in expected_tracks]
        names_a = [(n, len(x)) for n, x in actual_tracks]
        detail = ""
        for (ne, xe), (na, xa) in zip(expected_tracks, actual_tracks):
            if xe != xa:
                detail = f"; first difference in {ne}: missing {sorted(set(xe) - set(xa))[:3]} extra {sorted(set(xa) - set(xe))[:3]}"
                break
        failures.append(f"scene {index + 1}: expected {names_e}, got {names_a}{detail}")
if scene_models:
    print(f"scenes: {len(scene_models)} checked")

print("\nFAIL\n  " + "\n  ".join(failures) if failures else "\nPASS")
sys.exit(1 if failures else 0)
