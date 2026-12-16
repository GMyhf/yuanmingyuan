#!/bin/bash
set -euo pipefail
export PATH=/opt/homebrew/bin:/usr/bin:/bin
root=out/v83-film/3840
for s in 90 91 4 11; do
  test -d "$root/$s" || cp -cR "out/v7-film/3840/$s" "$root/$s"
done
test "$(find "$root" -name '[0-9][0-9][0-9][0-9].png' | wc -l)" -eq 2256
.venv/bin/python -u tools/cycles-film.py --v83
movie=out/yuanmingyuan-v83-4k.mp4
ffmpeg -nostdin -v error -y -i out/v83-picture.mp4 -i out/v83-film/mix.m4a -movie_timescale 1000 -map 0:v -map 1:a -map 0:a -c copy -metadata:s:a:0 language=zho -metadata:s:a:0 title=中文解说 -metadata:s:a:1 title=原声 -disposition:a:0 default -disposition:a:1 0 -movflags +faststart "$movie"
ffmpeg -nostdin -v error -xerror -i "$movie" -map 0:v -map 0:a -f null -
test "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,nb_frames -of csv=p=0 "$movie")" = '3840,2160,2220'
test "$(ffprobe -v error -select_streams a -show_entries stream=duration -of csv=p=0 "$movie" | grep -cx '92.500000')" = 2
echo DONE
