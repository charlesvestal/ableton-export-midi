#!/bin/zsh
# Opens a Live Set, runs the self-test export (Developer Mode must be on), and checks it.
# Usage: live-test/run_set.sh "<path to Set .als>" [Live version, default 13.0b32]
# Run `npm run build:dev` first. Work on copies of Sets: Live may ask to save.
SET="$1"; VERSION="${2:-13.0b32}"
EXT="${0:A:h:h}"
NAME=$(basename "$SET" .als)
OUT="$EXT/live-test/out/$NAME.mid"
LOG=~/Library/Preferences/Ableton/"Live $VERSION"/Log.txt
APP=$(ls -d /Applications/Ableton\ Live*.app | grep -m1 "${VERSION%%.*}")
mkdir -p "$EXT/live-test/out"
N=$(wc -l < "$LOG")
open -a "$APP" "$SET"
for i in $(seq 1 90); do sleep 1; tail -n +$((N+1)) "$LOG" | grep -q "Loading document \"$SET\"" && break; done
tail -n +$((N+1)) "$LOG" | grep -q "Loading document \"$SET\"" || { echo "TIMEOUT: Live did not load $NAME (waiting on a save prompt?)"; exit 2; }
sleep 6
rm -f "$OUT" "$OUT.json"
(cd "$EXT" && EXPORT_MIDI_SELFTEST="$OUT" npx ableton-extensions-cli run > "$OUT.log" 2>&1 &)
for i in $(seq 1 30); do sleep 1; [ -f "$OUT.json" ] && break; done
pkill -f "ableton-extensions-cli run"; sleep 1
[ -f "$OUT.json" ] || { echo "NO EXPORT for $NAME"; tail -5 "$OUT.log"; exit 3; }
echo "== $NAME"
python3 "$EXT/live-test/check.py" "$SET" "$OUT.json" | grep -vE " clip [0-9]+: \{"
