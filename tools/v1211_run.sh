#!/bin/bash
set -eu
root=out/v1211
if test -e "$root/Dashuifa-V12.11-4K.mp4"; then exit 0; fi
while ! grep -q 'Blender quit' "$root/bake.log"; do
    if ! launchctl list | grep -Eq '^[0-9]+[[:space:]]+.*org.yuanmingyuan.v1211.bake'; then
        grep -q 'Blender quit' "$root/bake.log" || exit 1
    fi
    sleep 10
done
out/studio-env/bin/python - <<'PY'
import numpy as np
for i in range(13,109):
    with np.load(f'out/v1211/geo/{i:04}.npz') as g:
        v=g['v']
        assert np.isfinite(v).all() and len(v)>100 and g['tri'].max()<len(v)
        print(i,len(v),len(g['SPRAY']),len(g['FOAM']))
PY
rsync -a -e 'ssh -p 2200' "$root/code" "$root/geo" sulabuser@100.100.56.83:yanhongfei/yuanmingyuan-v2/out/v1211/ &
gpu=$!
rsync -a "$root/code" "$root/geo" hfyan@100.75.220.69:ymy-cycles.C2DdBL/out/v1211/
wait "$gpu"
python3 -u tools/v83_queue.py --v1211 >>"$root/render.log" 2>>"$root/render.err"
uv run --offline --no-project --with pillow --with numpy python tools/v1211_finish.py
