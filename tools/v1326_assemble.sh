#!/bin/bash
# V13.26 正片合成：本地已 collected 后，把新帧与 tools 同步到 M4 Max（有 out/score.wav、out/v83-film/mix.m4a、.venv、v83 的 9/90 帧），
# 在 max 上以 cycles-film.py --v83 合成分段（复用 90/9），混入 mix.m4a，校验 3840×2160×2220 与双音轨 92.5 s，回传成片。
set -euo pipefail
cd /Users/hfyan/git/yuanmingyuan
root=out/v1326
test -f "$root/collected"
rsync -a --exclude=__pycache__ -e 'ssh -oBatchMode=yes' "$root/3840/" hfyan@100.75.220.69:ymy-cycles.C2DdBL/out/v1326/3840/
rsync -a -e 'ssh -oBatchMode=yes' tools/cycles-film.py hfyan@100.75.220.69:ymy-cycles.C2DdBL/tools/
ssh -oBatchMode=yes hfyan@100.75.220.69 'bash -s' <<'REMOTE'
set -euo pipefail
export PATH=/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin
cd ymy-cycles.C2DdBL
root=out/v1326
mkdir -p $root/film/3840
for s in 90 9; do mkdir -p $root/film/3840/$s; rsync -a out/v83-film/3840/$s/ $root/film/3840/$s/; done
for s in 8 17 13 16 5 4 11 91 92; do ln -sfn "$(pwd)/$root/3840/$s" $root/film/3840/$s; done
YMY_FILM_ROOT=$root/film/3840 YMY_FILM_PICTURE=$root/picture.mp4 .venv/bin/python -u tools/cycles-film.py --v83
movie=$root/yuanmingyuan-v1326-4k.mp4
ffmpeg -nostdin -v error -y -i $root/picture.mp4 -i out/v83-film/mix.m4a -movie_timescale 1000 -map 0:v -map 1:a -map 0:a -c copy -metadata:s:a:0 language=zho -metadata:s:a:0 title=中文解说 -metadata:s:a:1 title=原声 -disposition:a:0 default -disposition:a:1 0 -movflags +faststart "$movie"
ffmpeg -nostdin -v error -xerror -i "$movie" -map 0:v -map 0:a -f null -
test "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,nb_frames -of csv=p=0 "$movie")" = '3840,2160,2220'
test "$(ffprobe -v error -select_streams a -show_entries stream=duration -of csv=p=0 "$movie" | grep -cx '92.500000')" = 2
echo FILM_DONE
REMOTE
scp -q hfyan@100.75.220.69:ymy-cycles.C2DdBL/out/v1326/yuanmingyuan-v1326-4k.mp4 "$root/"
echo assembled "$root/yuanmingyuan-v1326-4k.mp4"
