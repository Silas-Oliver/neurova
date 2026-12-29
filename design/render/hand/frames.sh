#!/bin/sh
# frames.sh OUT : renders the 51 pictures, OUT/f01.png (open) to OUT/f51.png (fist), each 860 x 1120 with a clear background.
# Two to four minutes each. Frames already in OUT are skipped, so it can be stopped and started again.
D=$(cd "$(dirname "$0")" && pwd); mkdir -p "$1"
for i in $(seq 1 51); do f="$1/f$(printf %02d "$i").png"; [ -s "$f" ] && continue
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python "$D/look.py" -- "$f" "$i" spp=32 || exit 1; done
