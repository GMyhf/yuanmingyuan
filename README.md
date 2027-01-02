# 圆明园 · 二十景漫游

**[V18.2 短片 · 1080p](https://github.com/GMyhf/yuanmingyuan/releases/tag/cycles-v182)** · [下载1080p](https://github.com/GMyhf/yuanmingyuan/releases/download/cycles-v182/yuanmingyuan-v182-1080p.mp4) · [校验清单](https://github.com/GMyhf/yuanmingyuan/releases/download/cycles-v182/SHA256SUMS.txt) · [发布说明](docs/V182_RELEASE.md) · [分镜](docs/V140_STORYBOARD.md) · [上一版 V18.0](https://github.com/GMyhf/yuanmingyuan/releases/tag/cycles-v180) —— 24 镜、131.25 秒、2.39:1、24fps，实录环境声，无解说；改了九镜：海晏堂换石色和绿釉瓦，近景喷水、羊首石像、线装书、岸灯重做，廊下提亮，暂无 4K 版。

**[V13.62 正式成片 · 4K / 1080p](https://github.com/GMyhf/yuanmingyuan/releases/tag/cycles-v1362)** · [下载4K](https://github.com/GMyhf/yuanmingyuan/releases/download/cycles-v1362/yuanmingyuan-v1362-4k.mp4) · [下载1080p](https://github.com/GMyhf/yuanmingyuan/releases/download/cycles-v1362/yuanmingyuan-v1362-1080p.mp4) · [校验清单](https://github.com/GMyhf/yuanmingyuan/releases/download/cycles-v1362/SHA256SUMS.txt) · [制作记录](docs/V1362_RELEASE.md) —— 3840×2160、24fps、2220帧、92.5秒；双音轨与 V13.55 逐字节一致。发布标签 `cycles-v1362`，含10镜预览与技术校验摘要。

**[V13.62 制作与复审](docs/V1362_RC.md)** · [上一版 V13.51](https://github.com/GMyhf/yuanmingyuan/releases/tag/cycles-v1351) · [六项视觉修订](docs/FILM_VISUAL_ACCEPTANCE.md) —— 穿廊与舟行福海补渲 420 帧，更新树木、船夫服饰和握篙细节。

**[重建总计划](docs/PROJECT_PLAN.md) · [全园覆盖清单](docs/PROJECT_COVERAGE.md) · [历次版本与试样记录](docs/HISTORY.md)**。当前方案不等于原址实测复原。

**[《水法遗影》Cycles 版 · 4K / 1080p 下载与制作脚本](https://github.com/GMyhf/yuanmingyuan/releases/tag/cycles-v1)**。92.5 秒，24 fps，12 张 4K 关键画面合成推拉与叠化。残迹和长春书屋为艺术推演，详见[资料说明](refs/SOURCES.md)。

**[下载 1080p MP4](https://github.com/GMyhf/yuanmingyuan/releases/download/tour-v1/yuanmingyuan-tour-1080p.mp4) · [下载 4K MP4](https://github.com/GMyhf/yuanmingyuan/releases/download/tour-v1/yuanmingyuan-tour-4k.mp4) · [字幕与发布说明](https://github.com/GMyhf/yuanmingyuan/releases/tag/tour-v1)**

二十景导览版用 4K 静帧制作缓慢推拉，2 分钟、20 章，含器乐配乐及可切换的中英文字幕。逐帧三维运镜版另见 [成片 v4](https://github.com/GMyhf/yuanmingyuan/releases/tag/film-v4)（约 95 秒）。

![圆明园二十景，按机位编号从左到右、从上到下排列](views/overview.jpg)

运行 `npm ci` 和 `npm run serve`，打开 [二十景总览](http://localhost:8080/gallery.html) 或 [English](http://localhost:8080/gallery.html?lang=en)。总览只加载静态预览，选景后才构建 WebGL2 场景。

从 [正大光明](http://localhost:8080/?shot=1) 到 [海晏堂兽首](http://localhost:8080/?shot=17)，可用下拉菜单或左右按钮换景，地址栏会保留当前机位与语言。点击导览标题可收起面板。前十景可打开对应的四十景图或铜版画；朗读使用浏览器的语音合成功能，音色和可用语言取决于设备。`?guide=0` 恢复原调试界面，`?hud=1` 同时显示性能数据。

导览形式参考 [yuanyang749 的《圆明三园·画中行》](https://github.com/yuanyang749/yuanmingyuan)。这里的二十景来自本项目的实时三维机位，编号与参考影片的章节独立。

The Old Summer Palace (Yuanmingyuan) reconstructed with three.js and an offline Cycles pipeline.

实时 three.js 场景以程序化方式重建乾隆时期的圆明园，早期版本以代码生成建筑、植物和水效。后续离线 Cycles 制作已加入外部模型、贴图与局部流体缓存，取材与使用边界见 [V12 资料说明](refs/V12.md)。`views/` 是既有场景预览，不参与三维建模，也不代表最新离线样片。

## 内容（建设中）

- 圆明园中轴：大宫门、正大光明殿、前湖、九州清晏，后湖九岛环列
- 福海：蓬岛瑶台、方壶胜境
- 西洋楼：谐奇趣、黄花阵（万花阵）、海晏堂与十二生肖兽首喷泉、远瀛观、大水法、观水法、线法山
- 全园鸟瞰：圆明、长春、绮春三园水系，远景西山、玉泉山、万寿山
- 离线渲染：抖动累积采样（抗锯齿、软阴影、运动模糊）、AgX 色调映射、泛光与调色

参考图为《圆明园四十景图》（1744）和西洋楼铜版画（1783–1786），见 [refs/SOURCES.md](refs/SOURCES.md)。
规划与规范见 [docs/](docs)：工程约定 `CONTRACT.md`、美术圣经 `ART_BIBLE.md`、构图规划 `COMPOSITION.md`；机器配置与 GPU 用时见 [docs/HARDWARE.md](docs/HARDWARE.md)，历次发布见 [docs/HISTORY.md](docs/HISTORY.md)。

早期成片（58 秒，4K 30fps，带程序化配乐）：[film-v1](https://github.com/GMyhf/yuanmingyuan/releases/tag/film-v1)、[film-v2](https://github.com/GMyhf/yuanmingyuan/releases/tag/film-v2)、[film-v3](https://github.com/GMyhf/yuanmingyuan/releases/tag/film-v3)。

## 代码规模

截至 2026-12-28（V17.4），共约 **10.7 万行**代码（JS、MJS、Python、HTML、Shell），不计 `generated/`、`refs/`、`out/`、`course/`；另有约 1.4 万行 Markdown 文档。

| 目录 | 行数 | 内容 |
|---|---:|---|
| `tools` | 52,631 | 离线 Cycles 短片（V5–V17）的场景、动作、水、渲染调度、合成与混音脚本，以及 WebGL 渲染、烘焙、导览工具；各版脚本都保留，便于复现 |
| `src/sites` | 9,138 | 景区：九州清晏、正大光明、福海、长春园等 |
| `src/arch-cn` | 6,370 | 中式建筑构件库：斗拱、屋顶、游廊、桥等 |
| `src/vegetation` | 5,790 | 植被生成与散布、树木近景精模、林下地被 |
| `src/xiyang` | 5,785 | 西洋楼：谐奇趣、海晏堂、大水法、远瀛观等 |
| `src/materials` | 4,184 | 程序化材质 |
| `src/core` | 3,946 | 渲染引擎（主要移植自 athenaion） |
| `src/modules` | 3,007 | 各模块入口 |
| `src/props` | 2,767 | 道具：匾额、灯笼、石狮等 |
| `src/water` | 2,415 | 水面、反射、水雾 |
| `src/rockery` | 1,910 | 太湖石与叠石 |
| `src/sculpt` | 1,909 | SDF 雕塑（兽首等） |
| `src/flora` | 1,524 | 荷花、草丛、地被等花卉 |
| `src/world` | 1,499 | 布局、镜头、调色 |
| `src/terrain` | 1,482 | 地形与远山 |
| `src/fountain` | 1,316 | 喷泉水柱 |
| 其他 | 1,034 | `main.js`、测试、运镜序列、网页入口等 |
| **合计** | **106,707** | |

从 athenaion 移植的主要是 `src/core` 和 `tools` 中的 WebGL 渲染脚本，约 5 千行。`src/sculpt`、`src/vegetation`、`src/water` 移植后有改动，其余是新写的。

## 通识课材料

[course/](course) 是以本项目为配套的通识课《万园之园：圆明园的营造、毁灭与数字重生》，共 6 讲：讲义（Markdown）与课件（PowerPoint，`course/slides/build.js` 生成），重建画面与四十景图、西洋楼铜版画对照使用。另有教材[《把圆明园拍成电影》](course/textbook/README.md)，讲 V14–V17 短片的完整制作过程，附 PDF 和四个小实验。

## 运行

```bash
npm install
node tools/serve.mjs
```

打开 `http://localhost:8080/?shot=1&quality=preview`。数字键 1–9 切换镜头，鼠标拖动环绕，P 复制当前机位。

离线渲染需要 Chrome/Edge（自动按平台选择：macOS 用 ANGLE Metal，Linux 用 Vulkan，Windows 用 D3D11）：

```bash
node tools/gpucheck.mjs                                   # 确认 WebGL2 走硬件 GPU
node tools/render.mjs --shot 1 --quality preview          # → out/shot1.png 与 out/shot1_cmp.png（参考 | 渲染）
node tools/render.mjs --shot all --quality high --spp 16 --w 3840 --h 2160
node tools/render.mjs --shot every --quality high --spp 8 --w 1280 --h 720
bash tools/gallery.sh                                    # 用 FFmpeg 更新二十景缩略图和总览图
```

在另一台有 GPU 的机器上渲染：`tools/remote.sh <命令>`（同步代码 → 远程执行 → 回传 JPEG 预览）。

### Linux 多卡渲染

在 sulab 这类安装了 NVIDIA Vulkan 驱动和 Mesa 设备选择层的 Linux 主机上，进入项目目录，完成 `npm ci`，将 `CHROME` 指向本机的 Chrome 或 `chrome-headless-shell` 后运行：

```bash
node tools/gpucheck.mjs
node tools/bake.mjs all --jobs 6    # 首次渲染或几何生成代码改变后执行，各卡共用 generated/ 缓存
bash tools/render-idle.sh 1 8 12
```

脚本根据启动时的 `nvidia-smi` 快照选择利用率为 0%、已用显存不足 256 MiB 的卡，按 PCI 地址绑定浏览器，将机位轮流分配到各卡。每张卡独立建一次场景，依次绘制分到的机位，单张图不会拆到多卡上。共享机器的负载可能变化，启动后可用 `nvidia-smi` 确认各卡进程。输出为 `out/4k/shot编号.png`（3840×2160、16 次采样），同目录按 PCI 地址记录日志。没有空闲卡时脚本直接退出。

### 检查

```bash
npm run check     # JS / Python / Shell 语法、src 相对导入、Markdown 站内链接、本地服务器
```

## 致谢

渲染引擎与工具链移植自 [athenaion](https://github.com/Leonxlnx/athenaion)（Leon Lin，MIT），
详见 [NOTICE](NOTICE)。基于 [three.js](https://threejs.org)。
