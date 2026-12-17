# V13.20 海晏堂十二生肖喷流水效：镜头 17 帧 63–110 720p 动态样段

[对照页](../out/v1320/index.html) · [并排对照视频](../out/v1320/flight_compare.mp4) · [连续四帧局部](../out/v1320/details.jpg) · [校验统计](../out/v1320/validation.json) · [依据](../refs/V1320.md)

接 V13.19 静帧样片：在接入正片前用 48 帧连续运动段验证新增粒子水效的时间稳定性（不闪烁、不跳变）。

## 做法

- `tools/v83_queue.py` 新增 `--haiyan-motion`（在 `--haiyan` 基础上）：`out/v1320`、1280×720、20 samples、plan `{17: range(63,111)}`、env 同 V8.3 正片 + `YMY_HAIYAN=1`、code 快照 `out/v1320/code`。
- 三机队列：M4 Max 与 Studio 渲染（sulab 空闲卡优先策略保留、他人占用卡未抢占），48 帧约 70 秒内汇集。
- 基线：V8.3 正片同帧 4K 缩至 1280×720。

## 结果（`uv run --offline --no-project --with pillow --with numpy python tools/v1320_finish.py`，9 文件校验）

| 指标（47 对相邻帧） | 水效版 | 基线版 |
|---|---|---|
| 相邻帧平均绝对差 均值 | 6.635 | 7.373 |
| 中位 / 最大 | 6.815 / 7.149 | 7.544 / 7.954 |
| 标准差 | 0.426 | 0.470 |
| 尖峰比（最大/中位） | 1.049 | 1.054 |

- 相邻帧差曲线平滑无尖峰 → 破碎水串、飞滴、落水飞沫随帧连续推进，无闪烁/跳变；与 V8.3 同帧差异 >8 px 均值 127,448（约 13.8%，各帧 125,825–128,623 稳定）。
- 产物：`out/v1320/`（flight_haiyan.mp4、flight_base.mp4、flight_compare.mp4 左基线/右水效并排、details.jpg 帧 86–89 连续四帧上下对照、contact.jpg、validation.json、V13.20-review.zip）。

## 边界与下一步

- 仅 2 秒 720p 动态样段；模型/材质/光照/正片均未改；`out/v83-film` 未动；三机队列已退出，勿重启。
- 下一步：评审通过后以同方式扩为镜头 8/17 全段（210×2 帧 4K）重渲并拼入正片；或转入 16 舟行福海水面轮。
