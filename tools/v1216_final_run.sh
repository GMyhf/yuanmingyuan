#!/bin/bash
set -euo pipefail
cd /Users/hfyan/git/yuanmingyuan
root=out/v1216-final
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
if test -f "$root/finish.done"; then exit 0; fi
if ! test -f "$root/collected"; then
python3 -u tools/v83_queue.py --v1216-final >> "$root/render.log" 2>> "$root/render.err"
fi
uv run --offline --no-project --with pillow --with numpy python tools/v1216_finish.py --final
touch "$root/finish.done"
