# V13.24 13 穿廊（勤政亲贤游廊）：廊侧水池水面修复与升级（第二轮推广 · 水面类续）

[对照页](../out/v1324/index.html) · [三对并排](../out/v1324/compare.jpg) · [右侧水池局部](../out/v1324/details.jpg) · [校验记录](../out/v1324/validation.json) · [依据](../refs/V1324.md)

第五轮推广：给 13 穿廊套用水面经验时，发现廊侧水池在 Cycles 里根本不是水面材质，本轮先修归类再把水面做法用上。

## 发现与修复

- 调试（局部射线逐层拾取 + 顶点数匹配 manifest）：廊两侧水池是 `custom` 网格（53 片，212 顶点，统一水色 0.12/0.26/0.27）；`classify()` 把 `custom` 归为 `other` 家族，渲染为平涂（右池「波纹」实为下层铺地纹理），`cycles-render.py` 的 `wet` 集也不含它。waterSurface（Garden.415）在本镜头未出现在画面上。
- 修复：`tools/cycles-render.py` `wet = {"waterSurface","fountainPool"} | ({"custom"} if shot == 13 else set())`（仅 shot 13 生效）。
- 升级：`tools/film_v4.py` `YMY_FUHAI=1` 且 shot∈(4,5,11,13,16) → `fuhai_water(scene, wide=shot in (4,5,11,13))`（大尺度涟漪法线 + 电介质水面）。
- `tools/v83_queue.py`：`--fuhai` plan `{13:[54,105,168]}`、order `[13]`、root `YMY_FUHAI_ROOT=out/v1324`。

## 结果（3 帧 3840×2160 64 samples，sulab 空闲卡约 1.5 分钟汇集）

| 帧 | \|Δ\|>8 px | 占比 |
|---|---|---|
| 13/0054 | 1,326,377 | 16.0% |
| 13/0105 | 1,277,719 | 15.4% |
| 13/0168 | 1,013,467 | 12.2% |

- 目视：右池由平涂+砖纹变为清晰倒映檐柱、殿宇与绿化、带细波的水面；左池为带反射梯度的青绿水。彩画、柱子、人物与光照未改。
- 观察（未改，记录）：帧 54 可见一株树立在右池水中（正片基线同样存在，属既有树木落位，待后续核对是否本应在岸上）。
- 产物：`out/v1324/`（3 帧 PNG、compare.jpg、details.jpg、index.html、validation.json、V13.24-review.zip）。

## 边界与下一步

- `custom→water` 仅 shot 13 生效；其余镜头行为不变。仅样片，未接入正片或发布；三机队列已退出，勿重启。
