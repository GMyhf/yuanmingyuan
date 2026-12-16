#!/bin/bash
set -eu
export PATH=/opt/homebrew/bin:$PATH
root=out/v6-film/3840
mkdir -p "$root"
studio=hfyan@100.76.69.33:git/yuanmingyuan
for shot in 90 91 92 16 5 11; do
  test -d "$root/$shot" || cp -cR "out/v5-film/3840/$shot" "$root/$shot"
done
until rsync -a --exclude='.*' --timeout=180 "sulab:yanhongfei/yuanmingyuan-v2/$root/" "$root/" &&
      rsync -a --exclude='.*' --timeout=180 "$studio/$root/" "$root/" &&
      test -f "$root/STUDIO_DONE" && test -f "$root/MAX_DONE" && test -f "$root/SULAB_DONE"; do
  sleep 45
done
.venv/bin/python -u tools/cycles-film.py --v6
movie=out/yuanmingyuan-v6-4k.mp4
ffmpeg -v error -xerror -i "$movie" -f null -
test "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,nb_frames -of csv=p=0 "$movie")" = '3840,2160,2220'
rsync -a "$movie" "$studio/out/film/"
echo DONE
