#!/bin/bash
set -euo pipefail
cd /Users/hfyan/git/yuanmingyuan
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
root=out/v1218
if test -f "$root/finish.done"; then exit 0; fi
while ! test -f "$root/baked.done" || ! grep -q 'Blender quit' "$root/bake.log"; do
    if ! pgrep -f 'Blender.*-P tools/v1218_bake.py' >/dev/null; then
        echo 'Bake ended without completed export; inspect bake.log and bake.err' >&2
        exit 0
    fi
    sleep 10
done
if ! test -f "$root/checked.done"; then
    out/studio-env/bin/python tools/v1218_check.py > "$root/check.log" 2> "$root/check.err"
fi
if ! test -f "$root/collected"; then
    if test -f "$root/render.started"; then
        echo 'Inspect old workers and synchronize existing frames before resuming' >&2
        exit 0
    fi
    ssh -oBatchMode=yes -oConnectTimeout=6 -p 2200 sulabuser@100.100.56.83 'mkdir -p yanhongfei/yuanmingyuan-v2/out/v1218'
    ssh -oBatchMode=yes -oConnectTimeout=6 hfyan@100.75.220.69 'mkdir -p ymy-cycles.C2DdBL/out/v1218'
    rsync -a --exclude=__pycache__ -e 'ssh -oBatchMode=yes -p 2200' "$root/code" "$root/geo" "$root/simulation.json" sulabuser@100.100.56.83:yanhongfei/yuanmingyuan-v2/out/v1218/ &
    sync_pid=$!
    rsync -a --exclude=__pycache__ -e 'ssh -oBatchMode=yes' "$root/code" "$root/geo" "$root/simulation.json" hfyan@100.75.220.69:ymy-cycles.C2DdBL/out/v1218/
    wait "$sync_pid"
    touch "$root/render.started"
    python3 -u tools/v83_queue.py --v1218 >> "$root/render.log" 2>> "$root/render.err"
fi
uv run --offline --no-project --with pillow --with numpy python tools/v1218_finish.py > "$root/finish.log" 2> "$root/finish.err"
touch "$root/finish.done"
