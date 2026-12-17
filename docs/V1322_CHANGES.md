# V13.22 5 方壶胜境 / 4 蓬岛瑶台：大水面样片（第二轮推广 · 水面类）

[对照页](../out/v1322/index.html) · [四对并排](../out/v1322/compare.jpg) · [水面局部](../out/v1322/details.jpg) · [校验记录](../out/v1322/validation.json) · [依据](../refs/V1322.md)

接 V13.21（16 舟行福海贴水水面），把水面做法推广到两处鸟瞰大水面：5 方壶胜境、4 蓬岛瑶台。

## 改动

- `tools/fuhai_v1.py` `water(scene, wide=True)`：
  - 大尺度三级涟漪法线（涌浪 .14 / 细波 .9 / 碎波 3.2，各向异性拉伸，Bump Distance .030、Strength .42）；
  - 电介质水面：Metallic 0、IOR 1.333、Roughness .045（原 .47 / .11–.108）→ 掠射角按 Fresnel 反射天空与岸上建筑，俯视呈深青水色；
  - `_is_water()` 材质识别：`family='water'`，或（4 号 V4 路径无 YMY_V8）Base Color 接 `Tint` 顶点色、Metallic>.4、Roughness .04–.16 的初始水面材质。
- `tools/film_v4.py`：`YMY_FUHAI=1` 且 shot∈(4,5,16) 调 `fuhai_water(scene, wide=shot in (4,5))`；船周泡沫/竹篙涟漪的 `fuhai_setup` 仅 shot==16。
- `tools/v83_queue.py`：`--fuhai` root 加 `YMY_FUHAI_ROOT` 覆盖；plan `{5:[105,168],4:[105,168]}`；shot 4 强制 V4 同环境（`YMY_V4=1` + `YMY_FUHAI=1`），shot 5 用 V8.3 --film 环境 + `YMY_FUHAI=1`。
- 运维注记：队列运行时 root 默认仍为 out/v1321（V13.21 目录），4 帧落盘后已移入 `out/v1322/3840/`，日志同次重定向在 `out/v1322/render.log`；已加覆盖变量。

## 结果（4 帧 3840×2160 64 samples，sulab 空闲卡（5）+ M4 Max（4），约 2.5 分钟汇集）

| 帧 | 对照基线 | \|Δ\|>8 px | 占比 |
|---|---|---|---|
| 5/0105 | out/v83-film/3840/5 | 890,450 | 10.7% |
| 5/0168 | out/v83-film/3840/5 | 975,469 | 11.8% |
| 4/0105 | out/v4/3840/4（正片复用帧） | 542,533 | 6.5% |
| 4/0168 | out/v4/3840/4 | 551,036 | 6.6% |

- 目视：镜头 4 福海由深暗均匀青绿变为有深浅层次的水体，远岸方壶宫群与长堤树影倒映清晰、水面带细波；镜头 5 方壶俯视水面细波纹理/色调提升（俯角大、掠射反射面积小，变化较克制）。
- 产物：`out/v1322/`（4 帧 PNG、compare.jpg、details.jpg、index.html、validation.json、V13.22-review.zip）。

## 边界与下一步

- 仅水面材质层（法线/粗糙度/金属度）；建筑、植被、光照、构图未改；4 号水面之外全部沿用 V4 路径与正片帧一致；仅样片，未接入正片或发布；三机队列已退出，勿重启。
- 下一步候选：三组样片（海晏堂 8/17 V13.19–20、16 舟行福海 V13.21、4/5 大水面 V13.22）评审后择段扩为全段重渲拼入正片。
