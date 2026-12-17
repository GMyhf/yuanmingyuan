# 大水法经验推广汇总（V13.19–V13.26，六轮样片 + 一次成片落地）

> V13.27 更正：V13.24 将镜头13的53片 `custom` 当作水池是错误识别；它们是WebGL树根接触阴影代理。新版导出剔除 `aCt`/`veg:contact`，旧导出识别并跳过水平四顶点代理，保留真实 `waterSurface` 与树木位置。V13.26 的技术校验不代表视觉验收，后续全片重渲以样片人工验收为前提。见 [V13.27记录](V1327_CHANGES.md)。
大水法（镜头 9，V10–V12.18）积累的水效/材质经验，按「同构镜种 → 水面类 → 大水面 → 全园鸟瞰 → 穿廊水池 → 室内/案头」分级推广到其余镜头。六轮均为**样片轮**：只加水面/水效层（含一处 Cycles 材质归类修复），建筑、雕塑、植被与光照沿用正片；未接入正片、未发布。

## 六轮一览

| 轮次 | 轮次文档 | 镜头 | 主题 | 新增/改动 | 样片 | 与正片同帧差异（\|Δ\|>8 px） | 出图 |
|---|---|---|---|---|---|---|---|
| 第一轮 | V13.19（静帧）+ V13.20（动态验证） | 8 海晏堂 / 17 十二辰 | 十二生肖喷流水效（同构铜像+水池） | `tools/haiyan_v1.py`（破碎水串/飞滴/落水飞沫/薄雾；`film_v4` 挂 `YMY_HAIYAN`）；`v83_queue.py --haiyan / --haiyan-motion` | 静帧 5 张 4K 64 spp：8/118、168；17/63、126、189。动态 48 帧 1280×720 20 spp（17：63–110） | 静帧 1.4–2.7%（8/118 2.68%、8/168 2.07%、17/63 1.63%、17/126 1.42%、17/189 1.37%）；动态相邻帧差均值 6.635 vs 基线 7.373、尖峰比 1.049 vs 1.054 → 无闪烁 | 静帧 sulab 1 卡 + M4 Max（其余 3 卡他人占用未抢占）；动态 M4 Max + Studio（约 70 秒） |
| 第二轮 | V13.21 | 16 舟行福海 | 贴水水面 | `tools/fuhai_v1.py`（三级涟漪法线 + 清晰倒影；船体水线泡沫带 + 两圈涟漪；竹篙入水三圈涟漪；`tools/fuhai_boatline.json` 水线凸包）；`v83_queue.py --fuhai` | 3 张 4K 64 spp：16/54、84、105 | 5.6–10.9%（54 10.9%、84 8.0%、105 5.6%） | sulab 空闲卡（约 3 分钟） |
| 第三轮 | V13.22 | 5 方壶胜境 / 4 蓬岛瑶台 | 大水面 | `fuhai_v1.water(wide=True)`：大尺度涟漪（.14/.9/3.2）+ 电介质水面（Metallic 0、IOR 1.333、Roughness .045）；`_is_water()` 兼容 V4 路径；4 号用 V4 同环境 | 4 张 4K 64 spp：5/105、168；4/105、168 | 5 号 10.7% / 11.8%；4 号 6.5% / 6.6% | sulab（5）+ M4 Max（4），约 2.5 分钟 |
| 第四轮 | V13.23 | 11 万园之园 | 全园鸟瞰水面 | `film_v4` 把 `fuhai_water(wide)` 扩到 shot 11；全园湖面统一作用；11 号用 V4 同环境 | 3 张 4K 64 spp：11/54、105、168 | 17.6–18.0% | sulab 空闲卡（约 1.3 分钟） |
| 第五轮 | V13.24 | 13 穿廊（勤政亲贤游廊） | 廊侧水池 `custom` 网格误归 `other` 修复 + 水面升级 | `cycles-render.py` 对 shot 13 把 `custom` 计入 `wet`（53 片水色面片，原按 other 平涂、右池“波纹”实为铺地纹理）；`film_v4` `fuhai_water(wide)` 扩到 13；`YMY_FUHAI_ROOT=out/v1324` | 3 张 4K 64 spp：13/54、105、168 | 12.2–16.0%（54 16.0%、105 15.4%、168 12.2%） | sulab 空闲卡（约 1.5 分钟） |
| 第六轮 | V13.25 | 91 长春书屋 / 92 案上春秋 | 室内/案头水面（`cycles-study.py` 程序化场景） | 新增 `tools/desk_v1.py`（`YMY_DESK=1`）：案面青瓷笔洗/水盂/小茶盏清水面 + 笔筒墨面/砚池墨液面（细涟漪法线 + 电介质）；`v83_queue.py --desk`，91/92 均用 `cycles-study.py`，env `YMY_V4=1 YMY_V5=1 YMY_DESK=1` | 6 张 4K 64 spp：91/54、105、168；92/36、105、168 | 91 号 1.1–2.3%；92 号 0.07–0.43%（书卷特写仅笔筒/砚面在画内） | sulab 空闲卡（约 3 分钟） |
| 落地 | V13.26 | 8/17/13/16/5/4/11/91/92 全段 + 复用 90/9 | 六轮成果按段重渲并合成新正片 | `v83_queue.py --film2`（1884 帧 3840×2160 48 spp，按镜头选 env/脚本）；`cycles-film.py` 加 `YMY_FILM_ROOT/YMY_FILM_PICTURE`；`v1326_assemble.sh`/`v1326_finish.py`/`v1326_report.py`；防 OOM：film2 每卡 1 进程、最多 2 worker、27 GiB RAM guard | 新正片 `out/v1326/yuanmingyuan-v1326-4k.mp4`（2220 帧、92.5 s、双音轨）+ `index.html`/`compare.jpg` | 1884/1884 帧校验通过；成片 ffprobe 3840×2160、2220 帧、音轨 92.5×2 | 14:55 启动，16:30 sulab OOM/重启中断，18:40 collected，18:59 合成完成 |

## 对照基线

- 镜头 8/17/16/5/13：`out/v83-film/3840/<shot>/`（V8.3 正片）。镜头 91/92：`out/v5-film/3840/{91,92}/`（V5 轮生成，后续版本复用）。
- 镜头 4、11：正片帧为 V4 轮输出（后续版本复用），对照 `out/v4/3840/{4,11}/`（11 号 3 帧由 sulab 取回本地）；渲染用 V4 同环境（`YMY_V4=1`+`YMY_FUHAI=1`），差异只来自水面。

## 代码与开关

- `tools/haiyan_v1.py`：海晏堂 8/17 喷流粒子层（12 条弧线与 `film_v4.fountain` 同曲线，含 V81 蛇首修正；材质 `Zodiac spray` 透射+轻发光、`Zodiac haze` 薄雾）。
- `tools/fuhai_v1.py` + `tools/fuhai_boatline.json`：水面材质（wide 参数：大水面用 .14/.9/3.2、Roughness .045、Metallic 0；16 用 .34/2.6/7.5、Roughness .055、Metallic .52），船周泡沫与竹篙涟漪（仅 16）。
- `tools/film_v4.py`：`YMY_HAIYAN=1`（shot 8/17）、`YMY_FUHAI=1`（shot 4/5/11/13/16）；不设时与原正片行为一致。`tools/cycles-study.py`：`YMY_DESK=1`（shot 91/92）。
- `tools/cycles-render.py`：`wet = {"waterSurface","fountainPool"} | ({"custom"} if shot == 13 else set())`（V13.24，仅 shot 13 生效）。
- `tools/desk_v1.py`：91/92 案头水器与水面材质（`cycles-study.py` 在 `YMY_DESK=1` 时调用）。
- `tools/v83_queue.py`：`--haiyan`（out/v1319，5 帧 4K）、`--haiyan-motion`（out/v1320，48 帧 720p）、`--fuhai`（out/v1321–out/v1324，由 plan 与 `YMY_FUHAI_ROOT` 指定；shot 4/11 自动用 V4 环境）、`--desk`（out/v1325，91/92 各 3 帧 4K，`YMY_DESK_ROOT` 可覆盖）。
- 每轮产物：`out/v13xx/`（PNG、compare.jpg、details.jpg、index.html、validation.json、V13.xx-review.zip），文档 `docs/V13xx_CHANGES.md`、`refs/V13xx.md`。

## 未覆盖与后续

- 六轮已覆盖正片全部有水面/喷泉/案头的镜头；91/92 为 Blender 程序化室内/案头管线（`cycles-study.py`），其余走 Cycles 世界导出（`cycles-render.py` + `film_v4.py`）。
- 观察记录：镜头 13 帧 54 右池内有一株树立水中（正片同样存在，未改，属既有树木落位）。
- 已落地：V13.26 按段重渲 1884 帧并合成新正片 `out/v1326/yuanmingyuan-v1326-4k.mp4`（90/9 复用 V8.3）；下一步为评审后发布/替换当前正片（发布需用户指令），可选补强 92 案头水器入画机位与 16 动态水效段。
- V13.19–V13.25为样片轮；V13.26已落地完整成片，后续V13.30修订成片已发布为[cycles-v1330](https://github.com/GMyhf/yuanmingyuan/releases/tag/cycles-v1330)。三机队列已退出，勿重启。

## 提交与推送

- 样片轮提交：`eb4d9ba`(V13.19)、`50d9bd8`(V13.20)、`94a3d9b`(V13.21)、`5f79615`(V13.22)、`11db598`(V13.23)、`3c4555e`(五轮汇总)、`a85c167`(V13.24)、`444da4e`(V13.25)。
- 成片落地提交：`d984c00`→`02824f4`→`b791258`→`c5f99b4`→`3133180`→`fcdfd5b`→`ac76ace`→`11b96d9`（校验记录），均已推送，`origin/main` = `11b96d9`。
- 各轮交付物在 `out/v13xx/`（含 `V13.xx-review.zip`）；新正片在 `out/v1326/`，尚未发布为 GitHub release。
