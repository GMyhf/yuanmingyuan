#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p views
for id in {1..20}; do
  ffmpeg -nostdin -loglevel error -y -i "out/shot$id.png" -vf scale=800:450:flags=lanczos -q:v 3 "views/$id.jpg"
done
ffmpeg -nostdin -loglevel error -y -start_number 1 -i 'views/%d.jpg' \
  -vf 'scale=400:225:flags=lanczos,tile=4x5:padding=4:color=0xf6f2e7' -frames:v 1 -q:v 3 views/overview.jpg
