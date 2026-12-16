#!/bin/bash
set -euo pipefail
cd /Users/hfyan/git/yuanmingyuan
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
root=out/v1219
if test -f "$root/finish.done"; then exit 0; fi
if ! test -f "$root/collected"; then
    if test -f "$root/render.started"; then
        echo 'Inspect old workers and preserve existing frames before resuming' >&2
        exit 0
    fi
    touch "$root/render.started"
    python3 -u tools/v83_queue.py --v1219 >> "$root/render.log" 2>> "$root/render.err"
fi
uv run --offline --no-project --with pillow --with numpy python tools/v1219_finish.py > "$root/finish.log" 2> "$root/finish.err"
touch "$root/finish.done"
