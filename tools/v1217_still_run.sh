#!/bin/bash
set -euo pipefail
cd /Users/hfyan/git/yuanmingyuan
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
root=out/v1217-still
if test -f "$root/finish.done"; then exit 0; fi
if ! test -f "$root/collected"; then
    if test -f "$root/started"; then
        echo 'Stopped: inspect old workers before any resume' >&2
        exit 0
    fi
    touch "$root/started"
    python3 -u tools/v83_queue.py --v1217-still >> "$root/render.log" 2>> "$root/render.err"
fi
uv run --offline --no-project --with pillow --with numpy python tools/v1217_finish.py --final --still > "$root/finish.log" 2> "$root/finish.err"
touch "$root/finish.done"
