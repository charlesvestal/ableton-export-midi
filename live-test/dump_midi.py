"""Prints every event in one or more Standard MIDI Files, one line per event.

Usage: python3 dump_midi.py <file.mid> [...]

Times are in beats (ticks / ticks-per-quarter), so files with different
resolutions line up. Diff two dumps to compare exports.
"""
import struct
import sys

META = {0x01: "text", 0x03: "name", 0x06: "marker", 0x2F: "end", 0x51: "tempo",
        0x58: "timesig", 0x59: "keysig", 0x21: "port", 0x20: "channel-prefix"}
STATUS = {0x80: "note-off", 0x90: "note-on", 0xA0: "poly-at", 0xB0: "cc",
          0xC0: "program", 0xD0: "chan-at", 0xE0: "pitch-bend"}


def varlen(data, pos):
    value = 0
    while True:
        byte = data[pos]
        pos += 1
        value = (value << 7) | (byte & 0x7F)
        if byte < 0x80:
            return value, pos


def meta_text(kind, body):
    if kind == 0x51:
        tempo = int.from_bytes(body, "big")
        return f"{60_000_000 / tempo:.3f} bpm"
    if kind == 0x58:
        return f"{body[0]}/{2 ** body[1]}"
    if kind == 0x59:
        return f"sharps={struct.unpack('b', body[:1])[0]} {'minor' if body[1] else 'major'}"
    if kind in (0x01, 0x03, 0x06):
        return repr(body.decode("latin-1"))
    return body.hex()


def dump(path):
    data = open(path, "rb").read()
    fmt, ntracks, division = struct.unpack(">HHH", data[8:14])
    print(f"== {path}\nformat {fmt}, {ntracks} tracks, {division} ticks/quarter")
    pos = 8 + struct.unpack(">I", data[4:8])[0]
    for track in range(ntracks):
        assert data[pos:pos + 4] == b"MTrk"
        end = pos + 8 + struct.unpack(">I", data[pos + 4:pos + 8])[0]
        pos += 8
        tick, running = 0, None
        print(f"-- track {track}")
        while pos < end:
            delta, pos = varlen(data, pos)
            tick += delta
            beat = f"{tick / division:10.4f}"
            status = data[pos]
            if status == 0xFF:
                kind, length = data[pos + 1], 0
                length, pos = varlen(data, pos + 2)
                body = data[pos:pos + length]
                pos += length
                print(f"{beat}  {META.get(kind, hex(kind))} {meta_text(kind, body)}")
                continue
            if status in (0xF0, 0xF7):
                length, pos = varlen(data, pos + 1)
                print(f"{beat}  sysex {data[pos:pos + length].hex()}")
                pos += length
                continue
            if status & 0x80:
                running = status
                pos += 1
            kind, channel = running & 0xF0, running & 0x0F
            size = 1 if kind in (0xC0, 0xD0) else 2
            args = data[pos:pos + size]
            pos += size
            if kind == 0xE0:
                text = f"{(args[1] << 7 | args[0]) - 8192}"
            else:
                text = " ".join(str(a) for a in args)
            print(f"{beat}  ch{channel + 1} {STATUS[kind]} {text}")


for p in sys.argv[1:]:
    dump(p)
