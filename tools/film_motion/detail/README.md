# 五镜精修 · 材质与光影

[看同帧对照 · 27.5 秒](https://github.com/GMyhf/yuanmingyuan/releases/download/pr-19-previews/compare.mp4) · [看全画幅 · 29.5 秒](https://github.com/GMyhf/yuanmingyuan/releases/download/pr-19-previews/five-shots.mp4) · [动作版与轨迹说明](../README.md)

[![五镜局部对照，左为动作版，右为材质与光影精修](preview/details.jpg)](https://github.com/GMyhf/yuanmingyuan/releases/download/pr-19-previews/compare.mp4)

左侧是 [第一轮动作候选](../README.md)，右侧在同一动作上补了材质、接触影和局部照明。两侧取同一帧、同一窗口，原速播放。将上方的两个视频附件按原名 `compare.mp4`、`five-shots.mp4` 保存到 [preview/](preview/) 下，用浏览器打开 [index.html](preview/index.html) 可按镜头跳转、用左右方向键逐帧查看，也可以切回全画幅检查构图。

| 镜头 | 同帧对照起点 | 全画幅起点 | 完整帧数 | 建议留意 |
| --- | ---: | ---: | ---: | --- |
| 13 穿廊 | 0 秒 | 7 秒 | 168 | 腰带下方的衣褶和鞋跟离地时脚下的影子 |
| 21 长廊掌灯 | 7 秒 | 20 秒 | 120 | 灯罩从亮到暗的过渡、流苏和肩头的暖光 |
| 04 清晨离岸 | 12 秒 | 0 秒 | 168 | 帽檐下的耳廓、篷布下沿的包边和船身木纹 |
| 19 湖上行船 | 17 秒 | 14 秒 | 144 | 前倾时的侧脸、肘部衣褶和手握船桨的位置 |
| 22 夜渡 | 23 秒 | 25 秒 | 108 | 船灯的亮心和随水纹散开的倒影 |

全画幅按正片次序排列，共 708 帧，1920 × 804、24 fps、BT.709、无声。附件中的全画幅预览为减小体积多压缩了一次。下方脚本把五个高质量单镜直接拼接，不再编码。对照版为 1920 × 976，共 660 帧，略过第 4 镜开头 48 帧。全画幅保留这段叠化，在此段切回对照会定位到该镜首个可对照帧。

## 复现

在仓库根目录运行。使用 Python 3.10 及以上版本、NumPy、SciPy 和 Pillow。视频读写需要带 libx264 的 FFmpeg 与 FFprobe，可放在 PATH 中，也可设置 `FFMPEG_PATH` 和 `FFPROBE_PATH`。将 [V17.5 发布片的原始 MP4](https://github.com/GMyhf/yuanmingyuan/releases/download/cycles-v175/yuanmingyuan-v175-1080p.mp4) 放在 `out/` 下。程序校验片源 SHA-256 和时基，拒绝其他剪辑、转码及 V17.4。

```sh
python -m pip install numpy scipy "Pillow>=10.1"
python tools/film_motion/detail/run.py --source out/yuanmingyuan-v175-1080p.mp4 --out out/detail-v175 --compare
```

这条命令先运行上一级的动作脚本，再依次处理五镜。无需 Blender、GPU 或网络下载。每次指定新的输出目录。已有完整的动作输出时，可传入包含 `report.json`、轨迹和单镜的目录，直接复用它。

```sh
# 已按上一级说明生成 out/motion-v175 时，先各取一帧看细节
python tools/film_motion/detail/run.py --source out/yuanmingyuan-v175-1080p.mp4 --motion out/motion-v175 --stills --out out/detail-stills

# 单独处理第 21 镜
python tools/film_motion/detail/run.py --source out/yuanmingyuan-v175-1080p.mp4 --motion out/motion-v175 --shots 21 --out out/detail-21

# 复用同一批动作，导出五镜及两段审片视频
python tools/film_motion/detail/run.py --source out/yuanmingyuan-v175-1080p.mp4 --motion out/motion-v175 --compare --out out/detail-reuse
```

- `--stills` 需要 `--motion`，避免只想看静帧时重算动作。输出 `stills/NN.png`。第 04、13、19、21、22 镜分别取镜内第 80、52、58、99、51 帧，索引从 0 起算。
- 常规输出是 `shots/NN.mp4`。加 `--compare` 时必须包含五镜，另生成 `five-shots.mp4`、`compare.mp4` 和 `index.html`。编码、字体与数值库版本都可能影响文件校验值。缺少中文字体时，对照字幕切换为英文。
- 每个单镜写完并通过检查后单独保留。最后生成的 `report.json` 记录片源、输入动作、输出文件校验值和帧数。若后续拼接失败，已完成的单镜仍可查看。

## 复核

仓库的[校验清单](SHA256SUMS.txt)只包含头部网格、对照图与播放器。三段[视频附件的 SHA-256](../VIDEO_SHA256SUMS.txt) 单独列出，见[下载与校验](../README.md#下载与校验)。本地重新生成的文件由输出目录的 `report.json` 校验。

```sh
# 只用 Python 标准库检查随附资源
python tools/film_motion/detail/check.py

# 核对本次输出，逐帧比较本次合集和单镜的 Y、U、V 数据
python tools/film_motion/detail/check.py --decode --result out/detail-v175

# 无需片源的回归测试和播放器时间轴测试
python tools/film_motion/detail/test_detail.py
node tools/film_motion/detail/check-player.cjs
```

## 制作范围与素材

- [长廊](fabric.py)沿用动作版的轮廓、步态和相机关系，按可见区域叠加衣褶、脚下接触影与灯光。[船夫](headlight.py)使用随头部姿态投影的三角网格计算侧面明暗。篷布、木纹和灯影按各镜的运动单独对齐。[光学处理](optics.py)逐镜控制亮部过渡、散射与冷暖关系。
- 这是基于已编码画面的可选后期版本。未改动原片、音轨、关节轨迹、角色绑定或渲染队列。面部轮廓、被遮挡的衣料和水中倒影来自局部拟合。动作版的接触窗口像素检查适用于加光之前，精修后局部亮度会变化。
- [head.npz](head.npz) 仅含截取并调整过的头颈顶点和三角面。来源为 MakeHuman HM08 的 CC0 模型数据 [base.obj](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj)、[asian-male-young.target](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/targets/macrodetails/asian-male-young.target) 和 [asian-male-old.target](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/targets/macrodetails/asian-male-old.target)。如需重建，将这三个文件并排放在 `out/hm08/`，运行 `python tools/film_motion/detail/bake_head.py out/hm08 out/check-head.npz`。[重建脚本](bake_head.py) 会在读取前核对三个源文件的 SHA-256。
