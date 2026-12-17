# V13.17 导览与影片映射表（WebGL 二十景 ↔ Cycles 正片十段）

由 `node tools/v1317_map.mjs` 从 `src/world/shots.js`、`tools/cycles-film.py`、`tools/cycles-render.py`、`tools/v83_queue.py` 源码抽取并校验（6/6 断言），机读版见 [`out/v1317/guide-film-map.json`](../out/v1317/guide-film-map.json)。

## 1. Cycles v4+ 正片 10 段（`tools/cycles-film.py` 动画路线，2220 帧 @24fps = 92.5 s）

| 段 | Cycles 镜头 | 片名／副题 | 帧数 | 对应 WebGL 导览机位 | 场景导出 | 渲染脚本 |
|---|---|---|---|---|---|---|
| 1 | 9 | 大水法「遗址与复原意象」 | 336（0–143 取目录 90「水法遗影 · 残迹意象 · 非现状实测」，108–143 叠化进 9） | 9 大水法 | `out/cycles/9.json` | `cycles-render.py`（`YMY_V6=1` 走 `dashuifa_v6.render`；首段前 144 帧由 `opening_v2.py` 残迹化，镜头 90 同读 `9.json`） |
| 2 | 8 | 海晏堂「十二生肖 · 喷水报时演绎」 | 210 | 8 海晏堂西面 | `out/cycles/8.json` | `cycles-render.py`（`YMY_V6=1`） |
| 3 | 17 | 十二辰「兽首喷泉 · 造型推演」 | 210 | 17 海晏堂兽首 | `out/cycles/8.json`（v4+ 复用 8 号导出，`cycles-render.py:14`） | `cycles-render.py`（`YMY_V6=1`） |
| 4 | 13 | 穿廊「勤政亲贤」 | 210 | 13 勤政亲贤游廊 | `out/cycles/13.json` | `cycles-render.py`（`YMY_V6=1`） |
| 5 | 91 | 长春书屋「九州清晏 · 室内陈设为艺术推演」 | 210 | —（无导览机位） | — | `cycles-study.py`（Blender 程序化室内） |
| 6 | 92 | 案上春秋「书卷与笔墨 · 陈设示意」 | 210 | —（无导览机位） | — | `cycles-study.py`（`v83_queue.py`：`script='study' if s==92`） |
| 7 | 16 | 舟行福海「隔水望蓬岛」 | 210 | 16 画舫望蓬岛 | `out/cycles/16.json` | `cycles-render.py` |
| 8 | 4 | 蓬岛瑶台「湖中三岛」 | 210 | 4 蓬岛瑶台 | `out/cycles/4.json` | `cycles-render.py` |
| 9 | 5 | 方壶胜境「福海北岸」 | 210 | 5 方壶胜境 | `out/cycles/5.json` | `cycles-render.py` |
| 10 | 11 | 万园之园「圆明三园 · 数字重建」 | 204 | 11 全园鸟瞰 | `out/cycles/11.json` | `cycles-render.py` |

- 同名映射 8 个：4、5、8、9、11、13、16、17（Cycles 镜头号 = WebGL 机位号）。
- 派生 3 个：90（首段残迹开场，别名读 `9.json`）、17（别名读 `8.json`）、92（Blender 案头静物）；91 亦为 Blender 室内。
- 帧目录：`out/v83-film/3840/<shot>/%04d.png`（V8.3 正片，三机分工见 `AGENTS.md`；汇齐后 `tools/v83_finish.sh` 复用 V7 的 90/91/4/11 并合成 `out/yuanmingyuan-v83-4k.mp4`）。

## 2. 无影片对应的 WebGL 导览机位（12 个）

1 正大光明 · 2 九州清晏 · 3 上下天光 · 6 谐奇趣南面 · 7 万花阵 · 10 远瀛观 · 12 荷塘望九州清晏 · 14 叠石拱桥 · 15 正大光明铜鹤 · 18 大水法石作 · 19 万花阵 · 20 院外古松

（18 大水法石作仅出现在 v3 静帧幻灯路线「石作与水光」，v4+ 动画路线 `route[4:]` 起自 17，不含 18。）

## 3. 可复现入口与资产路径

| 步骤 | 入口 | 产物 |
|---|---|---|
| 导览（实时） | 浏览器 `/?mode=still&shot=<1–20>`；机位 `src/world/shots.js`（`SHOTS`+`CLOSE_SHOTS`→`ALL_SHOTS`），光照 `src/world/looks.js` | 无帧文件 |
| 场景导出 | `node tools/cycles-export.mjs <id…>`（对 WebGL 同号机位场景网格打包） | `out/cycles/<id>.json` + `.bin` |
| 渲染 | `python tools/cycles-render.py <shot> <width> <samples> --queue`；环境变量在 `tools/v83_queue.py` `launch()`：`YMY_V4=1 YMY_V5=1 YMY_V6={8,9,13,17} YMY_V7_SAMPLE={8,17} YMY_FIXES=1 YMY_V8=1 YMY_V81=1 YMY_V82=1 YMY_V83=<root>` | `out/<root>/3840/<shot>/NNNN.png` |
| 正片合成 | `.venv/bin/python tools/cycles-film.py --v83` → `tools/v83_finish.sh`（`mix.m4a`、校验 3840×2160×2220、发布 cycles-v83） | `out/yuanmingyuan-v83-4k.mp4` |

## 4. 版本清单（与 `AGENTS.md` 一致）

- **v3 静帧幻灯**：12 项（含 90、18）各 185 帧，缩放平移幻灯。
- **v4 → v5 → v6 → v6.1 → v7 → v8.1/v8.2**：10 段动画路线；V7 正片 32 samples 3 机分工；V8.1/V8.2 为 9 号大水法与 16 号船夫修订轮。
- **V8.3 正片**（当前）：`out/v83-film/3840`，2220 帧 4K，`tools/v83_queue.py --film` 三机（sulab 优先、两台 Mac 补位）渲染新 7 镜（9 108–335、8、17、13、16、92、5），复用 V7 的 90、91、4、11。
- **V9 – V12.15 样片**：独立 `out/v9…v1215` 目录（4K 静帧、720p/4K 动态与大水法铜雕迭代），均未接入正片；逐轮记录见 `docs/V13xx_CHANGES.md` 与 `AGENTS.md`。
