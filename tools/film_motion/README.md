# 行人与船夫 · 五镜动作候选

动作版可单独使用。另见[五镜材质与光影精修](detail/README.md)，可复用本页导出的动作，逐帧对照衣褶、接触影、船篷和灯光。

[看 27.5 秒同速对照](https://github.com/GMyhf/yuanmingyuan/releases/download/pr-19-previews/motion-compare.mp4) · [下载七组关节轨迹](preview/motion-curves.npz) · [仓库文件校验值](preview/SHA256SUMS.txt)

[![第 4 镜清晨离岸，左边为 V17.5，右边为动作候选](preview/cover.jpg)](https://github.com/GMyhf/yuanmingyuan/releases/download/pr-19-previews/motion-compare.mp4)

左边取自 [V17.5 发布片](https://github.com/GMyhf/yuanmingyuan/releases/tag/cycles-v175)，右边取自重新编码的候选分镜。两侧同帧、同倍率、同速，保留原来的镜头运动。先看两个人转头的时间差，再看船夫从膝盖到肩背的发力顺序。动作幅度刻意收小，建议先连看一遍。

| 对照起点 | 镜头 | 正片起始帧 | 完整帧数 | 建议留意 |
| --- | --- | ---: | ---: | --- |
| 0 秒 | 13 穿廊 | 1428 | 168 | 左侧先侧头，右侧稍后回应，肩与袖口跟随脚步 |
| 7 秒 | 21 长廊掌灯 | 2454 | 120 | 灯亮时先后抬头，帽沿经过灯笼时的轮廓 |
| 12 秒 | 04 清晨离岸 | 408 | 168 | 推桨前屈膝，回桨时肩背放松，手留在桨上 |
| 17 秒 | 19 湖上行船 | 2190 | 144 | 身体前送与回正的节奏，帽沿与船篷的距离 |
| 23 秒 | 22 夜渡 | 2574 | 108 | 逆光剪影与水中倒影是否同步，水纹是否连贯 |

帧号从 0 起算。五镜共 708 帧，29.5 秒。对照版略过第 4 镜开头 48 帧的叠化段，共 660 帧。导出的单镜仍从原切点开始，均为 1920 × 804、24 fps、BT.709、无声，无对照字幕。原片、声音、镜头表和渲染任务都不改动。

## 下载与校验

三段 MP4 存放在 [PR #19 审片附件](https://github.com/GMyhf/yuanmingyuan/releases/tag/pr-19-previews)，无需下载即可运行仓库文件检查或从片源重新生成。动作对照的附件名为 `motion-compare.mp4`，与精修对照 `compare.mp4` 区分。生成脚本的本地输出文件名保持不变。

如需核对[附件 SHA-256](VIDEO_SHA256SUMS.txt)，将三个 MP4 按附件原名放入同一个目录，在仓库根目录运行以下命令。加 `--decode` 可用 NumPy 和 FFprobe 进一步核对画幅、帧数和时长。

```sh
python tools/film_motion/verify_previews.py out/pr19
```

## 复现

在仓库根目录执行。只验随附文件用 Python 3.10 以上的标准库即可。

```sh
python tools/film_motion/verify.py
```

重算需要 NumPy、SciPy 和 Pillow。处理视频还需要带 libx264 的 FFmpeg 以及 FFprobe，在 PATH 中提供这两个命令，或使用 `FFMPEG_PATH`、`FFPROBE_PATH` 指向可执行文件。只跑关节检查不需要视频、FFmpeg、显卡或 Blender。

```sh
python -m pip install numpy scipy "Pillow>=10.1"
python tools/film_motion/run.py --rig-only --out out/motion-rig
python tools/film_motion/verify.py --result out/motion-rig
```

把发布页中的 [yuanmingyuan-v175-1080p.mp4](https://github.com/GMyhf/yuanmingyuan/releases/download/cycles-v175/yuanmingyuan-v175-1080p.mp4) 放在 `out/` 下，或将下面的输入路径换成实际位置。每次用一个新的输出目录。

```sh
# 单独试第 13 镜
python tools/film_motion/run.py --source out/yuanmingyuan-v175-1080p.mp4 --shots 13 --out out/motion-13

# 依次导出五镜和对照，再逐个解码复核
python tools/film_motion/run.py --source out/yuanmingyuan-v175-1080p.mp4 --out out/motion-v175 --compare
python tools/film_motion/verify.py --result out/motion-v175 --decode
```

- 输入按 SHA-256、画幅、时间基准和 3150 帧片长识别。也可用 [V17.4 发布片](https://github.com/GMyhf/yuanmingyuan/releases/tag/cycles-v174) 复核旧步态。其他剪辑或转码可能使轮廓和落脚点错位，程序会拒绝。V17.4 只在本次进程内启用原工程的 `V175_OFF=1`。
- `04.mp4`、`13.mp4`、`19.mp4`、`21.mp4`、`22.mp4` 可分开审片。`--compare` 另生成 `compare.mp4`。对照字幕优先使用系统中文字体，找不到时改用英文。字体和编码器版本会影响仓库文件校验值。
- `report.json` 记录片源、关节误差、接触采样数、局部变形和输出校验值。程序逐镜处理，只缓存当前镜头的人物窗口，视频编码用一个线程。已存在的输出目录不会被覆盖。

## 动作数据与制作边界

- **长廊**沿用 [v152_walk.py](../v152_walk.py) 的步幅、骨盆和落脚节奏。[hall_motion.py](hall_motion.py) 分别计算两人的重心、头颈和手臂。[walk_edges.py](walk_edges.py) 沿帽沿和衣袖追踪轮廓，日间横梁、夜间灯笼分别处理，保留 V17.5 的袍摆。
- **行船**沿用 [v152_rower.py](../v152_rower.py) 的桨周期。[boat_motion.py](boat_motion.py) 固定手腕、握桨点和脚的位置，反解膝肘。第 4 镜沿用新版宽裤，第 19、22 镜保留各自片源的衣着。第 22 镜的倒影按镜像机位计算，再沿用原水纹。
- **画面**由 [reproject.py](reproject.py) 把三维姿态的变化投回原片可见表面，遮挡边缘取同镜邻帧补足。镜头和衣物表面经过拟合。手指、脸部和被遮住的布料仍受原片分辨率限制。正式回到三维工程时，应按原绑定复核穿模、灯笼遮挡和船篷间距。

`motion-curves.npz` 的键为 `s镜号_人物序号`，例如 `s13_0`。每个数组的维度为 `[帧数, 2, 点数, 3]`。第二维依次是原动作和候选，最后一维是局部坐标 x、y、z，单位为米。每条轨迹从该镜第 0 帧开始。数据只含参考点与关节目标，未包含蒙皮、布料缓存或 Blender 绑定。

| 人物 | 点的顺序 |
| --- | --- |
| 侍从，0 在画面左侧，1 在右侧 | 骨盆、腰、胸、颈、头，接着每侧肩、肘、腕、拢手参考点，最后每侧髋、膝、足部锚点，共 19 点 |
| 船夫，序号 0 | 帽顶、帽沿中心、颈、骨盆、桨顶、桨架支点，接着每侧肩、肘、腕、握桨点、髋、膝、踝、脚尖，共 22 点 |

两侧均按模型的 −1、+1 排列。V17.5 全五镜在编码前逐帧核对 6,612 处接触窗口的亮度和色度。行人每处取 9 × 9 亮度像素，船夫每处取 5 × 5，色度按 4:2:0 取对应范围。该检查只覆盖投影位置附近的窗口，H.264 编码后仍有量化差异。
