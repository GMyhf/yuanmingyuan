#!/bin/bash
set -eu
export PATH=/opt/homebrew/bin:$PATH
root=out/v7-film/3840
mkdir -p "$root"
studio=hfyan@100.76.69.33:git/yuanmingyuan
for shot in 90 91 16 4 11; do
  test -d "$root/$shot" || cp -cR "out/v61/3840/$shot" "$root/$shot"
done
until rsync -a --exclude='.*' --timeout=180 "sulab:yanhongfei/yuanmingyuan-v2/$root/" "$root/" &&
      rsync -a --exclude='.*' --timeout=180 "$studio/$root/" "$root/" &&
      test -f "$root/STUDIO_DONE" && test -f "$root/MAX_DONE" && test -f "$root/SULAB_DONE" &&
      test "$(find "$root/8" "$root/17" "$root/9" "$root/5" "$root/13" "$root/92" -name '[0-9][0-9][0-9][0-9].png' | wc -l)" -eq 1278; do
  sleep 45
done
.venv/bin/python -u tools/cycles-film.py --v7
movie=out/yuanmingyuan-v7-4k.mp4
ffmpeg -v error -xerror -i "$movie" -f null -
test "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,nb_frames -of csv=p=0 "$movie")" = '3840,2160,2220'
rsync -a "$movie" "$studio/out/film/"
echo DONE
