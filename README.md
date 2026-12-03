# yuanmingyuan

The Old Summer Palace (Yuanmingyuan) rebuilt procedurally in code with three.js. Zero assets.

用 three.js 以纯代码程序化重建鼎盛时期（乾隆年间）的圆明园：没有任何外部模型、贴图或素材，
每一座殿宇、每一片琉璃瓦、每一棵柳树和每一道喷泉都由代码生成。

## 内容（建设中）

- 圆明园中轴：大宫门、正大光明殿、前湖、九州清晏，后湖九岛环列
- 福海：蓬岛瑶台、方壶胜境
- 西洋楼：谐奇趣、黄花阵（万花阵）、海晏堂与十二生肖兽首喷泉、远瀛观、大水法、观水法、线法山
- 全园鸟瞰：圆明、长春、绮春三园水系，远景西山、玉泉山、万寿山
- 离线渲染：抖动累积采样（抗锯齿、软阴影、运动模糊）、AgX 色调映射、泛光与调色

参考图为《圆明园四十景图》（1744）和西洋楼铜版画（1783–1786），见 [refs/SOURCES.md](refs/SOURCES.md)。
规划与规范见 [docs/](docs)：工程约定 `CONTRACT.md`、美术圣经 `ART_BIBLE.md`、构图规划 `COMPOSITION.md`；机器配置与 GPU 用时见 [docs/HARDWARE.md](docs/HARDWARE.md)。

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
```

在另一台有 GPU 的机器上渲染：`tools/remote.sh <命令>`（同步代码 → 远程执行 → 回传 JPEG 预览）。

## 致谢

渲染引擎与工具链移植自 [athenaion](https://github.com/Leonxlnx/athenaion)（Leon Lin，MIT），
详见 [NOTICE](NOTICE)。基于 [three.js](https://threejs.org)。
