# 第 16、17 镜 · 从纸卷到福海

两条独立的 Blender 候选。先看下方静帧，点片名下载无声 MP4。两镜均为 1920 × 804、24 fps、方形像素、BT.709。画面已经裁到成片比例，留给剪辑端叠加章名和声音。

| [16 · 纸上春秋](preview/Ink-16.mp4) · 5 秒 | [17 · 方壶胜境落日](preview/Fanghu-17.mp4) · 7 秒 |
| --- | --- |
| [![笔锋移焦到诗卷](preview/Ink-16.jpg)](preview/Ink-16.jpg) | [![隔水横移看向方壶胜境](preview/Fanghu-17.jpg)](preview/Fanghu-17.jpg) |

**审片建议**　先看第 16 镜前 1.5 秒，视线能否从湿毫自然落到诗行。接着看朱印切到水面逆光，再看中亭逐渐靠近画面中央，能否接住下一镜的宝顶。第 17 镜保留了较明显的水雾和暖色逆光，建议与 V16.0 盛夏晴天的第 18 镜一起判断。

下列命令从仓库根目录执行。只看片无需安装 Blender。第一行只用 Python 标准库，第二行使用 FFmpeg 和 FFprobe 逐帧检查，并将两个片段直接封装到一个新文件。拼接后再核对解码顺序和全部 288 个画面。

```sh
python tools/film16_17/verify.py
python tools/film16_17/verify.py --join out/film16_17/ink-fanghu.mp4
```

## 切点与版本

按 24 fps 从 0 计帧，入点包含，出点不含。两镜以 V15.2 为创作参考。[V16.0 版](../../docs/V160_RELEASE.md) 已分别修改诗卷、角梁和天气。下表按 [CUTS](../v140_sound.py) 换算了新时间线。

| 镜号 | 镜内帧号 | V15.2 帧区间 | V16.0 帧区间 | V16.0 时间 |
| --- | --- | --- | --- | --- |
| 16 | 0000–0119 | [1836, 1956) | [1806, 1926) | 75.25–80.25 秒 |
| 17 | 0000–0167 | [1956, 2124) | [1926, 2094) | 80.25–87.25 秒 |

这里的 PNG 和 MP4 已经经过 AgX 显示变换、构图和本镜调色。接到 [合成脚本](../v140_full_film.py) 时请跳过对原始 16∶9 帧的二次取景和原镜头的调色。保留第 17 镜的「落日」章名轨。此目录只提供候选，不改变正片、Web 场景、素材缓存和调度配置。

## 从源码建模

两镜可以分开准备。建议使用独立 Python 环境，装好 NumPy、Pillow，并将 Blender 加入 PATH。实测使用 Python 3.14.11、NumPy 2.5.5、Pillow 13.0.0 和 Blender 5.2.5 LTS 建模。命令里的字体、浏览器和 Blender 路径可按本机替换。

第 16 镜用本地中文字体生成宣纸、印章和诗卷。参考字形为方正舒体。TTC 字体可用 `--font-index` 指定字面。

```sh
python -m pip install numpy Pillow
python tools/film16_17/prepare.py 16 --font "/path/to/handwriting.ttf"
blender -b --factory-startup --disable-autoexec -t 2 --python-exit-code 1 --python tools/film16_17/build.py -- 16 --out out/film16_17/ink.blend
```

第 17 镜还用到 Node.js 24、仓库锁定的依赖和本机 Chrome 或 Edge。浏览器只在临时配置中离线绘制彩画和树叶。匾额需要包含「哕鸾殿」的单字面中文 TTF，参考字体为华文楷体，随附样片用的就是它。重新生成并公开发布时，建议换成开源的[霞鹜文楷](https://github.com/lxgw/LxgwWenKai)（SIL OFL 1.1，v1.530 三字齐全）。1080p 成片里匾额只有十几个像素宽，字认不出来，现有画面不必为此重渲。已有第 9 镜的材质库可用 `--materials out/film9/input/materials` 替换 `--download`，文件名见[素材清单](SOURCES.md)。

```sh
npm ci --ignore-scripts
python tools/film16_17/prepare.py 17 --font "/path/to/kaiti.ttf" --browser "/path/to/chrome" --blender blender --download
blender -b --factory-startup --disable-autoexec -t 2 --python-exit-code 1 --python tools/film16_17/build.py -- 17 --out out/film16_17/fanghu.blend
```

输入写入 `out/film16_17/<镜号>/inputs`。脚本从临时目录生成，通过校验才放入目标目录，已有输入和同名工程不会被覆盖。构建后可直接打开 .blend，图像已打包，几何、镜头、材质和光源可编辑。

- 复用输入时运行 `python tools/film16_17/prepare.py 17 --check`，第 16 镜将镜号改成 16。
- 加上 `--exact` 还要求每个输入与 [参考摘要](reference.json) 逐字节一致。换字体、浏览器、数值库或平台后可能产生差异。普通模式会列出差异并校验本次生成的摘要。四份外部贴图始终核对来源文件的摘要。
- 如果只想比较画面，请使用随附样片。字体文件、生成的文字遮罩、浮雕网格、原始纹理和 .blend 均不随源码分发。

## 单帧试渲与续算

每次只跑一个镜头。以下命令各出一帧 960 × 402 的低采样 CPU 小样。预览和整段请用不同的输出目录。第 16 镜的默认帧为 71，第 17 镜为 84。

```sh
blender -b out/film16_17/ink.blend --disable-autoexec -t 2 --python-exit-code 1 --python tools/film16_17/render.py -- --out out/film16_17/test16 --linear
blender -b out/film16_17/fanghu.blend --disable-autoexec -t 2 --python-exit-code 1 --python tools/film16_17/render.py -- --out out/film16_17/test17 --linear
```

- `--frames 0,70-72,119` 可指定单帧和闭区间，`--frames all` 才出整段。默认 12 采样、双线程 CPU。可选 `--device OPTIX`、`CUDA` 或 `METAL`，`--device-index` 指定同一后端中的一张卡，默认 0。
- 本次两镜都由 Blender 5.3.1、Cycles OptiX 从 3840 × 1608 渲染源编码。复现画面时使用 `--width 3840 --samples 112 --linear`，第 17 镜另加 `--gpu-denoise`。第 16 镜在 CPU 降噪。不同渲染器版本和硬件可能有细微差异。
- `--pause 105` 设置帧间休息秒数。Windows 单卡笔记本可配合 `--device OPTIX --guard --host-check --mains-only` 检查接电状态、系统负荷和 NVIDIA 0 号卡温度。监测器使用 nvidia-smi 的物理编号 0，设备顺序被重映射时请勿使用此选项。
- 在输出目录放入名为 `PAUSE` 的文件可在帧间暂停。移走该文件并重复同一命令即可续算。已出帧按参数、场景、文件摘要和尺寸核验。遇到不完整帧会停下，换场景或参数请用新目录。

## 验帧与编码

以下示例假设第 17 镜全段已输出到 `out/film16_17/master17`。第 16 镜同理。按实际文件位置调整路径。第二行检查 `--linear` 生成的半精度 EXR，第三行从显示用 PNG 输出无声剪辑文件，也可用 `--width 3840 --crf 12` 导出原生高分版。

```sh
python tools/film16_17/deliver.py --source out/film16_17/master17 --check-only
blender -b --factory-startup --disable-autoexec -t 2 --python-exit-code 1 --python tools/film16_17/check_linear.py -- --root out/film16_17/master17
python tools/film16_17/deliver.py --source out/film16_17/master17 --width 1920 --dest out/film16_17/fanghu.mp4
```

复原依据、素材作者、摄影与建模取舍见 [SOURCES.md](SOURCES.md)。
