#!/bin/bash
set -eu
root=out/v1210
while ! grep -q 'Blender quit' "$root/bake.log"; do
    grep -q 'Traceback' "$root/bake.log" && exit 1
    sleep 4
done
out/studio-env/bin/python - <<'PY'
import numpy as np
for i in range(13,61):
    with np.load(f'out/v1210/geo/{i:04}.npz') as g:
        v=g['v']
        assert np.isfinite(v).all() and len(v)>100 and g['tri'].max()<len(v)
        print(i,len(v),len(g['SPRAY']),len(g['FOAM']))
PY
rsync -a -e 'ssh -p 2200' "$root/geo" sulabuser@100.100.56.83:yanhongfei/yuanmingyuan-v2/out/v1210/ &
gpu=$!
rsync -a "$root/geo" hfyan@100.75.220.69:ymy-cycles.C2DdBL/out/v1210/
wait "$gpu"
python3 -u tools/v83_queue.py --v1210 >>"$root/render.log" 2>>"$root/render.err"
uv run --offline --no-project --with pillow --with numpy python tools/v1210_finish.py
