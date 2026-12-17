# V13.26 第七轮：按段重渲并拼入正片（V13.19–V13.25 六轮推广成果落地）

> V13.27 更正：V13.24 将镜头13的53片 `custom` 当作水池是错误识别；它们是WebGL树根接触阴影代理。新版导出剔除 `aCt`/`veg:contact`，旧导出识别并跳过水平四顶点代理，保留真实 `waterSurface` 与树木位置。V13.26 的技术校验不代表视觉验收，后续全片重渲以样片人工验收为前提。见 [V13.27记录](V1327_CHANGES.md)。
**状态：已完成。** 1884 帧全部重渲并合成新正片 `out/v1326/yuanmingyuan-v1326-4k.mp4`（3840×2160、2220 帧、92.5 s、双音轨）。

## 范围

按 V13_GENERALIZE_SUMMARY 的六轮推广，将正片全部有水面/喷泉/案头的段以新效果重渲，拼接为 V13.26 正片（与 V8.3 正片同结构：10 段 2220 帧 3840×2160 @24fps）：

| 镜头 | 帧数 | 重渲环境（均 48 spp，3840×2160） |
|---|---|---|
| 8 海晏堂 | 210 | V8.3 --film 基础 env + `YMY_HAIYAN=1` |
| 17 十二辰 | 210 | 同上（V6/V7_SAMPLE） |
| 13 穿廊 | 210 | 基础 env + `YMY_FUHAI=1`（含 `cycles-render.py` shot 13 `custom→wet` 修正） |
| 16 舟行福海 | 210 | 基础 env + `YMY_FUHAI=1`（船周泡沫/竹篙涟漪） |
| 5 方壶胜境 | 210 | 基础 env + `YMY_FUHAI=1`（wide） |
| 4 蓬岛瑶台 | 210 | V4 环境（`YMY_V4=1`）+ `YMY_FUHAI=1`（wide） |
| 11 万园之园 | 204 | V4 环境 + `YMY_FUHAI=1`（wide） |
| 91 长春书屋 | 210 | `cycles-study.py`，`YMY_V4=1 YMY_V5=1 YMY_DESK=1` |
| 92 案上春秋 | 210 | 同上 |
| 90 / 9 大水法 | 144 / 228 | 复用 `out/v83-film/3840/{90,9}` 不重渲 |

合计新渲 1884 帧；新根 `out/v1326`（`out/v1326/3840/<shot>/`），code 快照 `out/v1326/code`（含本轮 tools：film_v4/haiyan_v1/fuhai_v1/desk_v1/cycles-render/cycles-study）。

## 队列与工具

- `tools/v83_queue.py` 新增 `--film2` 模式：root `out/v1326`（`YMY_FILM2_ROOT` 可覆盖）；plan 为上述 9 镜全段；按镜头选择环境与脚本（91/92 走 `cycles-study.py`，4/11 走 V4 环境，8/17 `YMY_HAIYAN`，13/16/5 `YMY_FUHAI`）；`film` 调度行为（三机 20/60 秒复查、sulab 空闲卡优先、每卡最多两进程、RAM/占用保护同 V8.3）。
- `tools/cycles-film.py`：新增 `YMY_FILM_ROOT` / `YMY_FILM_PICTURE` 环境变量覆盖（不设时与原行为一致），用于以新帧根合成同结构 10 段片（复用 90/9 帧目录）。
- `tools/v1326_assemble.sh`：M4 Max 上合成（max 有 out/score.wav、out/v83-film/mix.m4a、.venv）：同步新帧 → `cycles-film.py --v83` 产出 `out/v1326/picture.mp4` → 混入 `mix.m4a`（同 v83_finish 命令与校验：3840×2160×2220、双音轨 92.5 s）→ 回传 `out/v1326/yuanmingyuan-v1326-4k.mp4`。
- `tools/v1326_finish.py`：校验 1884 帧齐全（抽样尺寸/亮度）并写 validation.json。

## 启动记录

- 14:55 启动（pid 写入 out/v1326/queue.pid，日志 out/v1326/render.log）：sulab 空闲卡 GPU-2d78（双进程）+ M4 Max 立即接单（镜头 8 起），Studio 视利用率随后加入；sulab 其余 3 卡被他人任务占用（未抢占）。
- 渲染预计数小时（视 sulab 空闲卡数）。已启动脱离会话的自动收尾 watcher：`tools/v1326_watch_and_assemble.sh`（out/v1326/auto.pid、日志 out/v1326/auto.log）——检测到 `out/v1326/collected` 后自动依次执行 `v1326_assemble.sh`（M4 Max 合成 + 混流 + 校验 + 回传成片）与 `v1326_finish.py`（1884 帧校验），完成后写 `out/v1326/film.done`。
- 15:15 起 sulab 原空闲卡 GPU-2d78 被他人任务占用（外部 pid 2020412，util 100%），按规则让卡后三机中仅 M4 Max + Studio 出力（约 10 帧/分）；队列每 20 秒复查，sulab 任一卡释放会自动回归。
- 15:38 起 sulab 多张卡陆续释放（GPU-2d78 / e2b6 / 9833），队列自动接管各 2 进程，加上两台 Mac 共 8 worker，速度升至约 14 帧/分。
- **16:30 事故与恢复**：sulab 主机突然不可达（ssh 255 → 随后 ping/端口全超时）；旧队列（pid 98980）因 lost worker 抛错退出，watcher 记录 queue missing。处理：停止旧 watcher → 给 `v83_queue.py` 加韧性（启动时宿主不可达只记日志不中断；lost worker 帧回队并要求恢复后核验远端旧进程）→ 16:32 重启队列（pid 12155）与 watcher（pid 12156），已完成 846 帧不重渲；sulab 恢复前由 M4 Max + Studio 继续，队列每 20 秒探测 sulab，恢复后自动回归并拉回漏帧。
- **16:46 sulab 恢复（已重启）**：`uptime` 显示 up 0 min——16:30 的 OOM 之后主机崩溃/重启，他人 VLLM 任务（9 小时+）与我们 6 个 worker 一并消失；磁盘帧未丢（sulab 仍有 8:86/17:69/13:128/16:117，本地已同步 871/1884）。新队列（pid 13959，带 film2 防护：每卡 1 进程 + MemAvailable 预留 12 GiB/进程、留 16 GiB）立即在 4 张空卡各起 1 个 shot 5 worker。
- **OOM 受害者归属**：内核杀的 python 是 pid **1626260**（anon-rss 17.6 GB、total-vm 37.9 GB、UID 1000、oom_score_adj 0），而当时我们的 6 个 worker pid 为 **2078156/2078421/2078808/2079093/2079383/2079643**；1626260 的 pid 还早于 VLLM EngineCore（1858951/1858961/1858971，约 05:43 启动），说明它是更早就存在的长驻 python（VLLM 侧或他人任务），**不是本项目的 cycles-render 进程**。但触发因素很可能是我们 16:27:39–16:28:15 六个 worker 同时加载镜头 5 重场景造成的内存峰值（各卡显存 2.5→15 GB），内核按 rss 选了最大者。重启后 `journalctl -k -b -1` 无权限/无留存，无法再取完整 oom 报告。
- 防复发加强（16:50–16:51）：实测 shot 5 单进程 host RSS 约 27 GB，原 12 GiB 预留低估；改为 film2 **sulab 同时最多 2 个 worker**、RAM guard floor=27 GiB / 主机留 24 GiB；重启队列（pid 14868）与 watcher（pid 14917），并清掉上一代队列遗留的 4 个孤儿 worker（2837/2838/2839/2840），主机内存回到 used 38 GB / available 86 GB。
- **他人 VLLM 未随重启恢复**（16:51 检查）：`pgrep -fa vllm|VLLM|EngineCore` 为空；无 systemd user 服务、crontab 仅每日 00:05 `docker pull vllm/vllm-openai:latest`（只拉镜像不启动）→ 原三个 VLLM EngineCore 需其属主手动重新拉起，我不代他人重启服务。

## 边界

## 结果

- **帧**：`out/v1326/3840/<shot>/` 共 1884 帧（8/17/13/16/5/4/91/92 各 210，11 为 204），`tools/v1326_finish.py` 校验通过（63 张抽样尺寸/亮度）；`out/v1326/validation.json`。
- **成片**：`out/v1326/yuanmingyuan-v1326-4k.mp4`，443,986,788 字节；ffprobe：3840×2160、2220 帧、24 fps；音轨 1（中文解说）与音轨 2（原声）各 92.5 s；远端与本地双重校验通过。
- **报告页**：`out/v1326/index.html` + `compare.jpg`（9 组同帧对照：8/118、17/126、13/105、16/54、5/105、4/105、11/105、91/105、92/36，左旧右新）。
- **时间线**：14:55 启动 → 16:30 sulab OOM/重启中断 → 16:32/16:45/16:50 三次韧性重启（最终 pid 14868）→ 18:40:45 COLLECTED → 18:59 FILM_DONE → 19:00 回传并校验完成。

## 合成阶段的两处修正

- `tools/v1326_assemble.sh` 的远端 heredoc 未设 PATH，`cycles-film.py` 调 `ffmpeg` 报 `FileNotFoundError`（非登录 shell 无 `/opt/homebrew/bin`）→ 远端脚本加 `export PATH=/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin`。
- `tools/v1326_watch_and_assemble.sh` 用 `python3` 调 `v1326_finish.py` 缺 PIL → 改为 `uv run --offline --no-project --with pillow --with numpy python …`；本次因 watcher 已在 18:54 因上一步失败退出，合成由手工重跑（`out/v1326/assemble.log`）。
- `tools/v1326_finish.py` 的 render.err 断言放宽为「只允许 16:30 那一次 lost worker Traceback」（历史事故记录，见上）。

## 音画同步与首尾帧检查（12-18）

- **时长与帧数**：视频 2220 帧 @24fps = 92.500000 s；音轨 1（中文解说，48 kHz）与音轨 2（原声，44.1 kHz）duration 均 92.500000 s；容器 duration 92.500000 s，无长度错配。
- **音轨一致性**：新片音轨 1 抽出后与 V8.3 正片同轨 **sha256 完全相同**（3412df58b6b128bf…），首/末包 pts 亦相同（-0.023220 → 92.485079，AAC 23.2 ms 编码器 priming 属正常）→ 与已验收版本同步关系一致。
- **章节对齐**：10 章时间轴与段长严格对应（336/210×8/204 帧 → 14.000 / 22.750 / 31.500 / 40.250 / 49.000 / 57.750 / 66.500 / 75.250 / 84.000 / 92.500 s）。
- **画面内容对齐**：抽帧比对确认段边界正确——第 965 帧 = 新 13/0209（mean 3.84，与旧基线差 15.1% 说明新水效已入片）、第 966 帧 = 新 91/0000（mean 2.89）、第 2016 帧 = 新 11/0000（mean 4.16）；第 1900 帧对 5/0094 最优（mean 6.62，相邻 0093/0095 为 11.2/11.3）→ 无整帧偏移。
- **编码损耗**：38 Mbps h264 下多数段与源帧 mean 差 2.6–4.2；镜头 5（鸟瞰细叶+水面高频）偏高（mean 6.6、|Δ|>8 约 24%），属码率限制而非画面错误；如需更干净可提高码率或改 CRF 重编。
- **首尾帧**：第 0 帧为 90「水法遗影」开场（灰化叠印，mean 98.0、无黑边/坏块；动画路径与 V8.3 一致，片头不做淡入）；第 2218 帧已进入淡出（mean≈0.1 级暗场），第 2219 帧全黑（fade-out 尾 36 帧生效）。
- 抽样文件：`out/v1326/check/`（n_0/12/24/2183/2196/2218/2219、b_965/966/1900/2015/2016、new_a2.m4a）。

## 边界

- 未发布；V8.3 旧正片与 `out/v83-film` 未改动；新帧与成片均在 `out/v1326`；三机队列已退出（1884 帧齐备），勿重复启动。
