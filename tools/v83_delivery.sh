#!/bin/bash
set -euo pipefail
export PATH=/opt/homebrew/bin:/usr/bin:/bin
state=out/v83-film
movie=out/film/yuanmingyuan-v83-4k.mp4
test ! -f "$state/$1.done" || exit 0
test -s "$movie" || exit 0
remote=(ssh -o BatchMode=yes -o ConnectTimeout=12 -o ServerAliveInterval=15 -o ServerAliveCountMax=3)
digest=$(shasum -a 256 "$movie" | cut -d' ' -f1)
copy=$("${remote[@]}" hfyan@100.75.220.69 'cd ymy-cycles.C2DdBL && grep -qx DONE v83-finish.log && shasum -a 256 out/yuanmingyuan-v83-4k.mp4' | cut -d' ' -f1)
test "$digest" = "$copy"
if [[ $1 == notify ]]; then
  test -s "$state/release.done" || exit 0
  "${remote[@]}" rocky@100.123.12.92 python3 - "$digest" < "$state/mail_done.py" | grep -qx SENT
elif [[ $1 == release ]]; then
  small=out/film/yuanmingyuan-v83-1080p.mp4
  jpg=out/film/yuanmingyuan-v83.jpg
  if ! test -s "$small"; then
    ffmpeg -nostdin -v error -xerror -y -i "$movie" -vf scale=1920:1080 -c:v libx264 -threads 6 -crf 17 -map 0:v -map 0:a -movie_timescale 1000 -c:a copy -movflags +faststart "$state/temp.mp4"
    test "$(ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=width,height,nb_read_frames -of csv=p=0 "$state/temp.mp4")" = "1920,1080,2220"
    mv "$state/temp.mp4" "$small"
  fi
  ffmpeg -nostdin -v error -y -i "$small" -vf "select='eq(n,144)+eq(n,440)+eq(n,650)+eq(n,860)+eq(n,1070)+eq(n,1280)+eq(n,1490)+eq(n,1700)+eq(n,1910)+eq(n,2120)',scale=480:270,tile=2x5" -frames:v 1 -q:v 2 "$jpg"
  test -s "$jpg"
  tag=cycles-v83
  repo=GMyhf/yuanmingyuan
  if ! gh release view "$tag" -R "$repo" >/dev/null 2>&1; then
    gh release create "$tag" -R "$repo" --draft --title '圆明园 · 水法遗影 V8.3（4K / 1080p）' --notes "Blender Cycles 三维动画，92.5 秒，24 fps。增加游廊宫人、福海船夫、书房窗景及五段中文合成解说，保留原声音轨。遗址、喷水报时与室内陈设为艺术推演，并非实测复原。4K SHA-256: $digest"
  fi
  if [[ $(gh release view "$tag" -R "$repo" --json isDraft -q .isDraft) == true ]]; then
    gh release upload "$tag" -R "$repo" "$movie" "$small" "$jpg" --clobber
    gh release edit "$tag" -R "$repo" --draft=false
  fi
  gh release view "$tag" -R "$repo" --json assets -q '.assets[].digest' | grep -Fx "sha256:$digest"
else
  exit 2
fi
date > "$state/$1.done"
