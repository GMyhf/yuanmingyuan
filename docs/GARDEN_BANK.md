# 水岸生境 · 可独立追加的自然模型

这是一处独立的荷塘和堤岸小景。36 个集合可用作 Blender 资产，另有 13 个检视机位。树形、花期、物种和分布是美术推演，未作特定园址的历史考证。脚本不读取海晏堂场景，不接入正片分镜、相机或调度。

![水岸小景实渲选帧](garden-bank/stills.jpg)

## 快速生成

从仓库根目录运行，使用 Python 3.13、bpy 5.2.5 和 NumPy。下面各命令使用不同的新输出名，避免覆盖旧版本。

```sh
python tools/garden_study.py --blend out/bank/water.blend
python tools/garden_check.py out/bank/water.blend --report out/bank/check.json
python tools/garden_append_test.py out/bank/water.blend --report out/bank/append.json
```

需要在资产浏览器内显示预览时，可改用以下命令生成带缩略图的版本。首次需要依次渲染 36 张小图。同名 PNG 会复用，模型变更后请指定新目录。

```sh
python tools/garden_study.py --blend out/bank/library.blend --previews out/bank/cards
python tools/garden_check.py out/bank/library.blend --previews
python tools/garden_study.py --open out/bank/library.blend --render out/bank/bee.png --id 13 --frame 72 --width 800 --spp 16
```

## 把模型用到另一镜

1. 选择「文件 → 追加」，打开生成的工程，在 `Collection` 中选所需的命名集合。亦可将所在目录设为资产库，保留同目录的 `blender_assets.cats.txt`。
2. 按米制原始比例摆放。检查脚爪、茎根与地表是否相接。集合实例共享原件，单独编辑前应复制原件或使实例真实化。
3. 小景中的部分动作依靠实例父级，例如花蕾与蜻蜓、白菊与蜜蜂。单独追加昆虫不会带入它的花朵或场景级路径，要保留接触动作请同时带走相应父级。

| 类别 | 集合数 | 内容 |
| --- | ---: | --- |
| 水生植物 | 10 | 浮叶、立叶、莲花、花苞和莲蓬 |
| 岸花与草叶 | 14 | 玉簪、菊花、芦苇、莎草、苔藓等 |
| 乔木 | 4 | 两种树冠和两种堤柳 |
| 飞鸟与小动物 | 6 | 树麻雀、凤蝶、赤蜻、蓝蜻、蜜蜂和蜗牛 |
| 水下生灵 | 2 | 丹白鲤和朱金鲤 |

## 检查范围

- 0–143 帧，24 fps。工程停在第 72 帧。01 荷风、02 莲房、03 小荷、04 堤柳、05 栖石、06 访花、07 玉簪、08 水下游鱼、09 临波、10 碧叶、11 逐波、12 苔上、13 采粉。
- `garden_check.py` 检查结构、动作、昆虫落足和三条鱼的接近情况。鱼体与鱼鳍逐帧检查，不计鱼鳞外缘。水面和动物动作使用程序动画。
- `garden_append_test.py` 在独立进程中清空场景再追加全部资产，核对网格、外链和尺寸。请勿在有未保存内容的交互窗口中执行。
