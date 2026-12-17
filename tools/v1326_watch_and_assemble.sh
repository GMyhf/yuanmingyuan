#!/bin/bash
# V13.26 自动收尾：等待渲染队列写出 out/v1326/collected 后，依次执行合成（v1326_assemble.sh）与帧校验（v1326_finish.py），
# 结束后写 out/v1326/film.done。日志 out/v1326/auto.log。可脱离会话后台运行（nohup）。
set -uo pipefail
cd /Users/hfyan/git/yuanmingyuan
log=out/v1326/auto.log
echo "$(date '+%F %T') watcher start pid=$$" >> "$log"
while [ ! -f out/v1326/collected ]; do
  if ! pgrep -f "v83_queue.py --film2" >/dev/null; then
    echo "$(date '+%F %T') queue process missing; recheck in 60s" >> "$log"
    sleep 60
    if [ ! -f out/v1326/collected ]; then
      echo "$(date '+%F %T') queue exited without collected; abort" >> "$log"
      exit 1
    fi
  fi
  sleep 30
done
echo "$(date '+%F %T') collected; assembling" >> "$log"
bash tools/v1326_assemble.sh >> "$log" 2>&1 || { echo "$(date '+%F %T') assemble failed" >> "$log"; exit 1; }
echo "$(date '+%F %T') assemble ok; validating frames" >> "$log"
uv run --offline --no-project --with pillow --with numpy python tools/v1326_finish.py >> "$log" 2>&1 || { echo "$(date '+%F %T') finish failed" >> "$log"; exit 1; }
touch out/v1326/film.done
echo "$(date '+%F %T') ALL_DONE" >> "$log"
