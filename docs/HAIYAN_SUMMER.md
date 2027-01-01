# 海晏堂西面 · 第 10 镜三维候选

本轮先看静帧。入口为 `tools/v180_courtyard.py`。第 10 镜沿用 V17.9 的场景与渲染链，其他镜号原样交给 `v180_fix.main()`，包括 V18.0 新改的第 4、5、8、14、19 镜。现有版本的入口、场景和贴图不变。

## 先看两组图

![同一机位的原场景和夏庭](haiyan-summer/west.jpg)

上图为 V17.9 原场景，下图为夏庭。两张均用候选机位、第 72 帧、960 × 402、16 采样上限。上图为比较而重渲，和发行版构图有区别。下图来自重新打开的独立工程。可以先看瓦垄、门窗、树影和十二道水弧的落点。

![水钟近摄试样](haiyan-summer/water.jpg)

04 号机位，均为第 72 帧、800 × 336、14 采样上限。上图沿用主镜头的水法，下图收细飞滴和水柱外围的细丝，调整透光。下图是单独的近摄试样，默认主镜头不采用。两组图均在适配 V18.0 分发入口之前制作，仓库内为压缩预览。

## 复现第 10 镜

从仓库根目录运行。需要 Python 3.13、bpy 5.2.5、NumPy，以及 [第 10 镜单独场景包](https://github.com/GMyhf/yuanmingyuan/releases/tag/shot-10-scene)。按包内说明解到仓库根目录，确认有 `out/v140-test/scenes/8.blend`。素材已齐全的机器可跳过下载。

```sh
python tools/v150_fetch.py
python tools/check_haiyan.py --switches
python tools/v180_courtyard.py out/hy-test 640 16 10 72
```

渲染队列保留 16:9 源帧，随后按原项目裁切。单帧 CPU 试验设置 `SHOT10_CPU=2` 和 `HY10_LOCAL=1`，后者按建筑周边 68 米排除无关外围物体。队列默认保留外围。Windows 上也可使用下方的低负荷入口。每个对照请开新进程并用不同的输出目录。

```powershell
python tools/haiyan_quiet.py tools/v180_courtyard.py out/hy-cpu 640 16 10 72
```

### 可编辑工程

以下按需单独执行。输出请使用新文件名。前两行分别导出夏庭和轻量建模版。导出默认启用近区裁减，设 `HY10_LOCAL=0` 保留外围。

```sh
python tools/v180_courtyard.py --blend out/hy/hall.blend
python tools/v180_courtyard.py --blend out/hy/model.blend --model
python tools/check_haiyan.py --scene out/hy/hall.blend --report out/hy/check.json
python tools/haiyan_detail.py --scene out/hy/hall.blend --out out/hy/tight.png
```

- 夏庭内嵌贴图，10 个机位。01 号主镜头保留 0–143 帧、24 fps，运镜有调整。原生工程按 1920 × 804 取景，默认 50% 分辨率、CPU 两线程。
- 主水束、飞滴与溅水用几何节点和形态键驱动。截面模板、大树扫描网格和旧版泡沫取第 72 帧。独立工程未完整复刻上游的子帧运动模糊和逐帧回调。正式动态仍应从脚本入口试拍。
- 建模版保留第 72 帧静态水弧和简化树木。近摄脚本只接受夏庭完整版，使用 `--blend out/hy/tight.blend` 可另存近摄工程。
- 石材、池水和树的视觉调整只在第 10 镜内存副本中启用。第 11、12 镜需要另备 `17.blend`，目前只验证了调用回退。正式替换前须核对三镜衔接，再做动态。建筑细部、颜色、植栽与动物均为美术推演，形制待核。

### 分项对照

继承上游 `V179_OFF`，以英文逗号分隔且不留空格。例如 `V179_OFF=hy_sky,hy_grove` 关闭新增侧光、云层和树冠调整。V18.0 其他分镜的 `V180_OFF` 用法不变。

| 范围 | 可关闭项 |
| --- | --- |
| 水法 | `hy_landing`、`hy_depth`、`hy_clear`，末段下沉依赖落点修正 |
| 瓦垄、铜首、领口 | `hy_courses`、`hy_bronze`、`hy_collars` |
| 花台、麻雀、蜻蜓、砂砾水珠 | `hy_herbs`、`hy_bird`、`hy_blue`、`hy_dew` |
| 光照、树冠、近区裁减 | `hy_sky`、`hy_grove`、`hy_near` |
| 建筑与摄影基础层 | `shot10_camera`、`shot10_light`、`shot10_joinery`、`shot10_court`、`shot10_canopy`、`shot10_paving`、`shot10_roof`、`shot10_relief`、`shot10_spray`、`shot10_stone`、`shot10_pool` |
| 仅限近摄脚本 | `hy_lens_drops`、`hy_lens_stream` |

## 独立水岸生境

水岸可单独生成，无需下载海晏堂场景。内含 13 个机位、36 个可追加的集合。荷塘、柳树、游鱼保留在独立小景中。海晏堂只使用花台、草叶、麻雀和蜻蜓等局部模型。

```sh
python tools/garden_study.py --blend out/bank/water.blend --previews out/bank/cards
python tools/garden_check.py out/bank/water.blend --previews --report out/bank/check.json
python tools/garden_append_test.py out/bank/water.blend --report out/bank/append.json
python tools/garden_study.py --open out/bank/water.blend --render out/bank/bee.png --id 13 --frame 72 --width 800 --spp 16
```

第一次检查模型可省略生成和检查两行中的 `--previews` 选项及对应目录，节省缩略图渲染时间。模型更新后请换新预览目录以免复用旧图。使用外部资产库时保留同目录下的 `blender_assets.cats.txt`。单独追加昆虫集合时，若需要与花朵联动，还需带上小景中的父级实例。

`garden_append_test.py` 在独立后台进程中载入空场景，检验各集合能否脱离源文件实例化，并测量第 72 帧的空间尺寸。不要在有未保存内容的 Blender 交互会话中调用此检查。
