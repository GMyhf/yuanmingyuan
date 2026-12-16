#!/bin/bash
set -euo pipefail
export PATH=/opt/homebrew/bin:/usr/bin:/bin
state=out/v83-film
max=hfyan@100.75.220.69
dir=ymy-cycles.C2DdBL
until test -f "$state/collected"; do sleep 30; done
if ! test -s out/film/yuanmingyuan-v83-4k.mp4; then
  rsync -a --exclude='.*' "$state/3840/" "$max:$dir/$state/3840/"
  rsync -a out/v81/mix.m4a "$max:$dir/$state/"
  ssh "$max" "cd $dir && /bin/bash tools/v83_finish.sh >v83-finish.log 2>&1"
  rsync -a "$max:$dir/out/yuanmingyuan-v83-4k.mp4" out/film/
fi
/bin/bash tools/v83_delivery.sh release
/bin/bash tools/v83_delivery.sh notify
