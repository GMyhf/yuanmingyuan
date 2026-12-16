#!/bin/bash
set -euo pipefail
root=out/v1213
test -f "$root/collected"
uv run --offline --no-project --with pillow --with numpy python tools/v1213_finish.py
digest=$(shasum -a 256 "$root/Dashuifa-V12.13-4K.mp4" | cut -d' ' -f1)
ssh -o BatchMode=yes -o ConnectTimeout=10 rocky@100.123.12.92 python3 - "$digest" < "$root/mail_done.py" | grep -x SENT
date > "$root/notify.done"
