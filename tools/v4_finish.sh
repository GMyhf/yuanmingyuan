#!/bin/bash
set -eu
export PATH=/opt/homebrew/bin:$PATH
mkdir -p out/v4/3840
remote=sulab:yanhongfei/yuanmingyuan-v2/out/v4/3840/
while true; do
  if rsync -a --exclude='.*' --timeout=180 "$remote" out/v4/3840/ && test -f out/v4/3840/COMPLETE; then
    rsync -a --exclude='.*' "$remote" out/v4/3840/
    break
  fi
  sleep 45
done
.venv/bin/python -u tools/cycles-film.py --v4
movie=out/yuanmingyuan-v4-4k.mp4
ffmpeg -v error -xerror -i "$movie" -f null -
test "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,nb_frames -of csv=p=0 "$movie")" = '3840,2160,2220'
rsync -a "$movie" hfyan@100.76.69.33:git/yuanmingyuan/out/film/
echo DONE
