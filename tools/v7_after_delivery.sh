#!/bin/bash
set -eu
test -s out/v61/release.done && test -s out/v61/notify.done || exit 0
test -s out/film/yuanmingyuan-v6.1-4k.mp4 || exit 1
root=out/v7-preview
test ! -e "$root/ready" || exit 0
export YMY_V5=1 YMY_V6=1 YMY_V7_SAMPLE=1 CYCLES_DEVICE=GPU
nice -n 12 out/studio-env/bin/python -u tools/cycles-render.py 17 3840 32 126
/opt/homebrew/bin/ffmpeg -nostdin -v error -y -ss 28 -i out/film/yuanmingyuan-v6.1-4k.mp4 -i "$root/3840/17/0126.png" -filter_complex '[0:v]crop=800:540:3040:340[a];[1:v]crop=800:540:3040:340[b];[a][b]hstack=inputs=2' -frames:v 1 "$root/bronze.png"
test -s "$root/bronze.png"
date > "$root/ready"
