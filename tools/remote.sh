#!/usr/bin/env bash
# 在远程 GPU 渲染节点（MacBook Pro M4 Max）上执行命令。
# 流程：同步代码 → 远程执行 → 把 out/ 拉回本地。
#   tools/remote.sh node tools/render.mjs --shot 1 --quality preview
#   tools/remote.sh --setup                 # 首次：npm install
#   tools/remote.sh --pull                  # 只拉回 out/ 的 JPEG 预览与日志
#   tools/remote.sh --get out/shot1.png     # 拉回指定的原始文件（PNG 较大，按需取）
# 链路带宽有限（约 200 KB/s）：渲染结果在远端转成 JPEG（out/jpg/，质量 88）后只回传 JPEG。
# 环境变量：RENDER_HOST（默认 hfyan@100.75.220.69）、RENDER_DIR（默认 yuanmingyuan）
set -euo pipefail
HOST="${RENDER_HOST:-hfyan@100.75.220.69}"
RDIR="${RENDER_DIR:-yuanmingyuan}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=10 "$HOST")
RPATH='export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH'

push() { rsync -az --delete --exclude node_modules --exclude out --exclude .git --exclude 'generated/*.bin.tmp' "$ROOT/" "$HOST:$RDIR/"; }
# 远端：把比 JPEG 新的 PNG 转成 out/jpg/<同名>.jpg
TOJPG='cd out 2>/dev/null || exit 0; find . -name "*.png" -not -path "./jpg/*" | while read -r f; do j="jpg/${f#./}"; j="${j%.png}.jpg"; if [ ! -f "$j" ] || [ "$f" -nt "$j" ]; then mkdir -p "$(dirname "$j")"; ffmpeg -loglevel error -y -i "$f" -q:v 3 "$j"; fi; done'
pull() {
  mkdir -p "$ROOT/out"
  "${SSH[@]}" "$RPATH; cd $RDIR && $TOJPG" || true
  rsync -az --include '*/' --include '*.jpg' --include '*.log' --include '*.json' --include '*.txt' --exclude '*' "$HOST:$RDIR/out/" "$ROOT/out/" 2>/dev/null || true
}

case "${1:-}" in
  --pull) pull; exit 0 ;;
  --get) shift; for f in "$@"; do mkdir -p "$ROOT/$(dirname "$f")"; rsync -az "$HOST:$RDIR/$f" "$ROOT/$f"; done; exit 0 ;;
  --setup) push; "${SSH[@]}" "$RPATH; cd $RDIR && npm install --no-audit --no-fund"; exit 0 ;;
  "") echo "用法: tools/remote.sh <命令...> | --setup | --pull" >&2; exit 2 ;;
esac

push
set +e
"${SSH[@]}" "$RPATH; cd $RDIR && $(printf '%q ' "$@")"
rc=$?
set -e
pull
exit $rc
