# 第 9 镜 · 大水法晨光

这是一套独立的 Blender 候选镜头，保留正面原轨迹，另加石雕移焦和逆光铜鹿特写。三机位剪辑为 24 fps、228 帧、9.5 秒，无声。它不修改正片、Web 场景或渲染调度。

![正面轨迹第 167 帧](preview/After-0167.jpg)

| 石雕移焦 · 第 119 帧 | 逆光铜鹿 · 第 240 帧 |
| --- | --- |
| ![西侧卷叶](preview/Carving-0119.jpg) | ![逆光铜鹿](preview/Detail-0240.jpg) |

## 准备输入

从仓库根目录运行。使用 Node.js 24 和仓库锁定的依赖。已安装依赖时可跳过第一行。第二行会从 Poly Haven 下载约 123 MB 的 CC0 资产，依次生成所需鹿犬网格，再校验全部 57 项输入。不会启动 Blender。

```sh
npm ci --ignore-scripts
node tools/film9/prepare.mjs --download
```

已有同布局的素材目录时，第二行可改用 `node tools/film9/prepare.mjs --materials "/path/to/materials"` 离线运行。目录里的相对路径对应 [inputs.json](inputs.json) 中去掉 `materials/` 前缀的文件名。下载中断后可重跑，脚本会校验并复用 `out/film9/input.partial`。成功后目录变为 `out/film9/input`，若已存在则拒绝覆盖。

脚本复制仓库当前版本的 20 个建模模块，优先读取已有的 `generated/animal-*-v4.bin`，缺少时调用仓库原有的几何生成器，不写回共享缓存。[placement.json](placement.json) 记录第 9 镜相机、鹿和十犬的原始矩阵与实例颜色。生成结果须与样片输入的长度和 SHA-256 完全一致。若校验失败，请检查报错文件及仓库版本，勿跳过校验。测试基线见 [来源说明](SOURCES.md)。

## 试建与预览

使用标准 Blender 5.2.5 LTS 或 5.3.1。样片在 Windows ARM64 上用 5.2.5 建模，5.3.1 配合 Cycles 和 OptiX 出片。可以用 `BLENDER_EXE` 指定可执行文件。下列命令均在仓库根目录运行。macOS 和 Linux 将 `.\tools\film9\rebuild.cmd` 换为 `sh tools/film9/rebuild.sh`，三机位入口同理。

```powershell
.\tools\film9\rebuild.cmd --build-only
.\tools\film9\rebuild.cmd --device OPTIX --width 1280 --frames 167
.\tools\film9\rebuild.cmd --device OPTIX --view detail --width 1280 --frames 240
```

不带参数时会重建缺少的场景，检查工程，然后用 CPU 试渲一帧 960×540 的正面图。已存在的工程会复用。重建请使用干净工作区，不要混用其他版本的工程和帧。双机位工程保存在 `out/film9/Dashuifa-09.blend`，已打包贴图，可关闭脚本自动执行直接打开。正面为 108–335 帧，铜鹿特写为 192–287 帧。

## 整段渲染

先试小样，再决定是否做 4K。两种规格有独立目录，可以中断后运行同一条命令续算。使用 NVIDIA 可选 OPTIX 或 CUDA，Apple 设备可选 METAL，也可用 CPU。没有可用设备时脚本会报错，避免意外长时间占用 CPU。

```powershell
.\tools\film9\rebuild.cmd --view both --device OPTIX --width 1280 --samples 24 --movie
.\tools\film9\rebuild.cmd --view both --device OPTIX --width 3840 --samples 112 --linear --movie
.\tools\film9\rebuild.cmd --view both --device OPTIX --width 3840 --samples 112 --linear --frames all --check-only
```

- 只要序列帧时，把 `--movie` 换成 `--frames all`。只要一个机位时，用 `--view wide` 或 `--view detail`。
- `--linear` 在 RGB8 PNG 之外另存 RGB 半精度 PIZ OpenEXR。EXR 保留场景线性光，适合后续调色。PNG 已应用 AgX，直接查看即可。
- 本机两张 4K 试帧的耗时约 110 秒和 116 秒。包含两个机位和 EXR 的整段渲染建议留出 20 GB 空间。实际耗时取决于设备、画面与散热。
- 输出在 `out/film9/frames/<view>/s<samples>/<width>/`。子目录 `9` 是原编号 PNG，`linear/9` 是可选 EXR，`checks` 是逐帧摘要。MP4 输出在 `out/film9/`。生成器会核对帧数、工程、渲染器、版本、后端与摘要。遇到已存在的不同配置、无记录帧或已有 MP4 会停止，请保留原件并用新副本运行。
- 预览与交片可能使用不同编码器。相同输入、角度与时间可复现。不同版本、GPU 后端或视频编码器之间的文件哈希可能不同。

## 三机位短片

另有一版第 9 镜的独立剪辑。它从石雕和近水开始，在 3.5 秒切到逆光铜鹿，6.5 秒回到正面，9.5 秒结束。帧号沿用 108–335，没有重放、变速、题字或配音。石雕镜头沿轨道前进，138 毫米镜头的焦点从西侧卷叶移到喷泉。为近景细化了卷叶表面、花台小叶和喷流截面。这个版本放在单独的 `out/film9/Morning-Cut.blend`，时间线上的相机标记可直接回放切镜。原始双机位工程保持独立。

在仓库根目录运行，macOS、Linux 使用 `sh tools/film9/morning.sh`。第一次运行会调用上面的建模流程生成缺少的双机位工程，再生成三机位工程。重新渲染会复用同一份工程。

```powershell
.\tools\film9\morning.cmd --build-only
.\tools\film9\morning.cmd --device OPTIX --width 1280 --frames 119,179
```

若只想交付与本机同设置的三机位 4K 版，用同一个目录依次执行。前两条可在中断后继续。第三条使用已渲染的三组 PNG 和外部 FFmpeg，输出 `out/film9/delivery/Morning-Cut-4K.mp4`。用 `--ffmpeg` 指定带 libx264 的程序，或将其放入 PATH。若只需预览，可将三行的 3840 全部改为 1280，并去掉前两行中的 `--linear`。

```powershell
.\tools\film9\rebuild.cmd --device OPTIX --view both --width 3840 --linear --frames all
.\tools\film9\morning.cmd --device OPTIX --width 3840 --linear --frames all
.\tools\film9\morning.cmd --width 3840 --cut-only
```

第二条只计算新增机位的 108–191 帧。对应文件放在 `out/film9/frames/carving`。可在这一条末尾加 `--check-only` 校验。三机位合计 408 个渲染帧，做 4K 并保留 EXR 建议预留 25 GB 以上。使用另一目录重建时，不要混用两次生成的工程和校验记录。

## 可选的合成与交片

如需与本地交片相同的编解码设置，另准备含 libx264 的 FFmpeg，并提供安装了 NumPy 的 Python 3.11 或更高版本。FFmpeg 应在 PATH 中，或用 `--ffmpeg` 指定路径。以下命令在仓库根目录运行，读取已经渲染的序列帧，输出至 `out/film9/delivery/`。默认读取 3840×2160、112 采样，预览可追加 `--width 1280 --samples 24`。

```powershell
python tools/film9/delivery.py --mode wide
python tools/film9/delivery.py --mode detail
python tools/film9/delivery.py --mode film --winter "path/to/winter-frames"
python tools/film9/delivery.py --mode transition --winter "path/to/winter-frames"
```

后两条是可选的冬景接片。需另行提供第 90 镜未调色的 0000–0143 PNG，将 `--winter` 改为同规格冬景帧目录。仓库中的这套工具不包含冬景帧。接片只对冬景应用冷调并在第 108–143 帧做原有显影过渡。`film` 在第 192 帧切入同步特写，总长 12 秒。`transition` 保持正面摄影机至第 335 帧，总长 14 秒。

## 建模边界

正面镜头沿用原始相机运动。雕件参考实景遗存，缺失部分参考铜版画补建，犬像位置随喷口微调。流体由重力轨迹、碰撞点和程序化飞沫近似，未做完整的流固耦合求解。史料、材质来源与复原假设见 [SOURCES.md](SOURCES.md)。除显式下载素材外，建模与出片均在本地运行。
