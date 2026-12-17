# V13.21 16 舟行福海：贴水水面（第二轮推广 · 水面类）样片

[对照页](../out/v1321/index.html) · [三对并排](../out/v1321/compare.jpg) · [水面局部放大](../out/v1321/details.jpg) · [校验记录](../out/v1321/validation.json) · [依据](../refs/V1321.md)

按「大水法经验推广到其他镜头」第二档（水面类）：16 舟行福海是贴水机位（眼高约 1.1 m），本轮只加水面层把水面从哑光暗绿提升为清晰细波倒影，并补船体水线泡沫与竹篙入水涟漪；船、人物、建筑、光照沿用 V8.3 正片。

## 改动

- 新增 `tools/fuhai_v1.py`：
  - `water(scene)`：对 `family='water'` 材质叠加三级各向异性涟漪法线（涌浪 .34 / 细波 2.6 / 碎波 7.5）经 Bump（Distance .020、Strength .42）覆盖 Principled Normal；Roughness .055、IOR 1.333、Metallic .52。
  - `setup(scene, shot)`：船体水线泡沫带（沿 `tools/fuhai_boatline.json` 凸包，宽 7 cm、透明混 .55）＋两圈外扩涟漪线（1.09/1.17×）；竹篙入水三圈交替扩散椭圆涟漪（读 Boatman 的 Bamboo 曲线当前帧最低点）。
- 新增 `tools/fuhai_boatline.json`：由 `out/cycles/16.json` 的 `props-craft-close` 在 z=−1.10 水线带（±4 cm）点集做凸包（37 点）。
- `tools/film_v4.py`：`YMY_FUHAI=1` 且 shot==16 时在 look_v9 之后调 `fuhai_water` / `fuhai_setup`，帧循环 `move(f)` 之后调更新器。
- `tools/v83_queue.py`：新增独立 `--fuhai`（out/v1321、3840×2160、64 spp、plan `{16:[54,84,105]}`、code 快照 `out/v1321/code`）。调试：初版 `return update` 误缩进导致更新器未挂（材质生效而泡沫/涟漪缺失），红色自发光定位后修复。

## 结果（3 帧 3840×2160 64 samples：16/0054、0084、0105，sulab 空闲卡约 3 分钟内汇集）

| 帧 | 与 V8.3 同帧 \|Δ\|>8 px | 占比 |
|---|---|---|
| 16/0054 | 903,686 | 10.9% |
| 16/0084 | 665,969 | 8.0% |
| 16/0105 | 465,263 | 5.6% |

- 目视：水面由暗绿哑光变为带纵向细波的清晰倒影（石阶、石灯、红柱、船身）；船底出现白色水线泡沫与两道外扩涟漪；竹篙入水点出现同心扩散涟漪。
- 产物：`out/v1321/`（3 帧 PNG、compare.jpg、details.jpg、index.html、validation.json、V13.21-review.zip）。

## 边界与下一步

- 仅水面层（材质法线/粗糙度、船周泡沫与涟漪）；船、人物、建筑、植被、光照未改；仅样片，未接入正片或发布；三机队列已退出，勿重启。
- 下一步候选：① 16 动态验证（48 帧 720p，检查涟漪随时间扩散/倒影稳定）；② 5 方壶 / 4 蓬岛大水面；③ 海晏堂 8/17 全段重渲决策。
