# 海晏堂 · 第 10 镜细部

在仓库根目录用 `tools/v180_courtyard.py` 代替 `tools/v180_fix.py` 试第 10 镜。其余镜号直接调用 V18.0 入口，不改原脚本、原场景和贴图。

## 默认画面

![第 10 镜第 72 帧，上为原场景，下为细部版](haiyan-summer/west.jpg)

第 72 帧，原机位。上图来自 V17.9 原版第 10 镜，V18.0 沿用这一镜。下图来自本次候选。两张均为 640 × 360、16 采样，按成片比例裁切。下图用本地近区模式试渲。低分辨率静帧仅供比构图和遮挡。

- 保留 V18.0 相机、运镜、太阳、天空、曝光、石材和树木。镜头仍为 0–143 帧、24 fps。不会调整第 11、12 镜。
- 增补大门木线、环扣与窗格。两向瓦垄复用原屋面 `Garden.057` 的材料和绿釉顶点色，不改底层屋面。筒瓦搭接与构件尺寸为建模推演。
- 保留原水盘，不增加高瓶。栏杆圆花、贝壳两侧卷草和山花团花默认不生成。
- 沿用上游水束参数，补喷口透明度和水弧入池修正。无额外补光，不改池水材质。落点检查以参考水面为准。

## 试渲

使用 Python 3.13、bpy 5.2.5 和 NumPy。按[第 10 镜场景包](https://github.com/GMyhf/yuanmingyuan/releases/tag/shot-10-scene)内说明解压，确认已有 `out/v140-test/scenes/8.blend`。配套素材未齐时运行 `python tools/v150_fetch.py`。每次使用新目录。

```sh
python tools/check_haiyan.py --switches
python tools/v180_courtyard.py out/hy-test 640 16 10 0 72 143
```

检查短动态时请看细窗格、檐口瓦垄、喷水末端与反光，尤其关注相机升起过程中细线是否闪动。用上游渲染队列检查运动模糊和剪裁。静帧与数值检查不能代替这一步。

### 单项对照

默认命令无需附加变量。上轮为了保留原机位、光线、石色所用的 `shot10_camera`、`shot10_light`、`shot10_stone` 已无需再关。本次入口没有这些覆盖项。

| 目的 | 环境变量 |
| --- | --- |
| 不加门窗 | `V179_OFF=shot10_joinery` |
| 不加筒瓦 | `V179_OFF=hy_courses`，也认旧名 `shot10_roof` |
| 只看门窗和瓦垄，水法完全沿用上游 | `V179_OFF=hy_landing,hy_clear` |
| 单独关末段下沉或喷口通透度 | `V179_OFF=hy_depth` 或 `V179_OFF=hy_clear` |
| 复看待核的圆花、卷草和团花 | `HY10_ON=relief` |
| 试小瓶，沿用水盘石材和顶点色 | `HY10_ON=vase` |

两个试验项独立。可用 `HY10_ON=relief,vase` 同开，`V179_OFF=shot10_relief,shot10_vase` 优先关闭。小瓶高约 0.49 米，径向尺寸为上一候选的 34%，不代表已考证形制。请在新进程里改开关。

## 可选的本地检查

```sh
python tools/v180_courtyard.py --blend out/hy/hall.blend
python tools/check_haiyan.py --scene out/hy/hall.blend --report out/hy/check.json
python tools/v180_courtyard.py --blend out/hy/model.blend --model
```

工程检查针对默认配置，包含原机位位置和朝向、瓦色、门窗、装饰缺省状态以及水束轨迹。01 为原机位，02–07 供检视。完整工程把水束和飞滴烘成逐帧形态键，主水束截面模板、扫描树和旧版泡沫取第 72 帧。建模版仅保留第 72 帧水弧和树木轮廓。原生文件用于检查，正式出帧仍从脚本入口运行。

导出默认将 68 米以外无关园区从渲染中排除。可设置 `HY10_LOCAL=0` 保留外围，正常渲染队列默认保留。Windows 上可用以下双线程入口试单帧，它在子进程中设置 `SHOT10_CPU=2`、默认开启近区模式，并监测电量和内存余量。

```powershell
python tools/haiyan_quiet.py tools/v180_courtyard.py out/hy-cpu 640 16 10 72
```
