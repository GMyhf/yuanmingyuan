#!/bin/sh
set -eu
base=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ -f "$base/reproduce.py" ]; then base="$base/../.."; fi
bin="${BLENDER_EXE:-blender}"
if [ "$bin" = blender ] && [ -x "/Applications/Blender.app/Contents/MacOS/Blender" ]; then
  bin="/Applications/Blender.app/Contents/MacOS/Blender"
fi
exec "$bin" --background --factory-startup --disable-autoexec --python-exit-code 5 --python "$base/tools/film9/reproduce.py" -- "$@"
