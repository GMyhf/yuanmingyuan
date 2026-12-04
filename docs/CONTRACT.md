# 工程约定（写代码前必读）

项目：`/data/ubuntu/hongfei_1/yuanmingyuan`。零构建 ES 模块 + three.js r186（index.html 里用 import map）。
引擎与工具链移植自 athenaion（MIT，见 NOTICE）；其完整源码只读存放在
`/data/ubuntu/hongfei_1/athenaion-ref/`，可以参考、按需移植（移植时改写为圆明园语境，文件头注明来源）。

## 渲染：在远程 GPU 节点上跑
本机（Linux，AMD 核显）**不渲染**。所有渲染通过 `tools/remote.sh` 在 MacBook Pro（M4 Max，Chrome +
ANGLE Metal）上执行：它会先把代码 rsync 过去，跑完把结果的 **JPEG 预览**拉回 `out/jpg/`。
链路约 250–350 KB/s、往返约 320 ms、偶有丢包：一次只构建自己模块的渲染往返约 30 s，全世界约 40–60 s。想清楚再渲染，不要回传大文件。

- 整个世界：`tools/remote.sh node tools/render.mjs --shot 3 --quality preview --out out/<你>/shot3.png`
  → 本地看 `out/jpg/<你>/shot3.jpg` 和 `out/jpg/<你>/shot3_cmp.jpg`（左参考 | 右渲染）。
  多个镜头：`--shot 1,2,3 --out out/<你>`（--out 是目录 → out/<你>/shotN.png）；`--shot all` 含全部 11 个镜头。
  （perf r8）`--shot close` = 近景 12–19，`--shot every` = 1–19。`--profile light` 分开报主通道 / 阴影 / 反射 pass 与遮挡跳过（见 docs/rounds/perf-r8.md）。
  `--quality high --spp 8` 用于最终核对。
- 单个模块：`tools/remote.sh node tools/render.mjs --test <module> --view <n> --out out/<你>/test_v<n>.png`
  模块的 `test(engine)` 搭好内容并返回视角。
- 只构建部分模块：`--params "only=terrain,water,jiuzhou"` 或 `skip=...`（全量构建慢，迭代时尽量用 only）。
- 多个代理同时工作时，**务必**用各自的 `--out out/<你的名字>/...`，远端有 GPU 锁（4 槽）串行化渲染。
- 颜色统计：`tools/remote.sh node tools/colorstats.mjs <shot>`，取样 `node tools/sample.mjs img.png x,y,标签 ...`。
- 放大对比：`tools/remote.sh node tools/crop.mjs --cmp <shot> x y w h out/<你>/crop.png`（坐标基于 1672×941）。
- render.mjs 会打印页面日志（console.log / 报错 / GLSL 编译错误带行号）。**你引入的每个报错和警告都要修掉。**
- 需要 PNG 原图：`tools/remote.sh --get out/<你>/shot3.png`（尽量少用）。
- 持久会话（session.mjs/snap.mjs）在远程模式下暂不使用：直接用 render.mjs（构建很快，单帧 < 1 s）。
- 远端没有实现的模块（MODULE_ORDER 里还没人写的）会被静默跳过。
- 其他代理也在同时改代码：全世界渲染里看到别人的模块出错不用管，用 `only=` 隔离你自己的内容。

## 模块约定
每个世界模块在 `src/modules/<name>.js`，导出：
```js
export async function build(engine) { ... }   // 按 src/world/layout.js 填充完整世界
export async function test(engine) { ...; return { views: [{ pos, target, fov, sun? }] } } // 原点附近的独立场景
```
`src/world/index.js` 按 MODULE_ORDER 运行模块；抛错会被捕获并记录（其余照常构建）。
可复用生成器放在自己的目录：`src/arch-cn/`（中式木构）、`src/xiyang/`（西洋楼石作）、`src/rockery/`、
`src/vegetation/`、`src/water/`、`src/props/` 等。

引擎 API（src/core/engine.js）：`engine.scene`、`engine.camera`、`engine.renderer`、
`engine.quality`（preview/high/ultra：用 `.density`、`.detail`、`.terrainRes` 缩放工作量）、
`engine.add(obj, {castShadow, receiveShadow})`、`engine.onUpdate((t, dt) => …)` 做动画（时间是确定性的，
禁止 Date / Math.random）、`engine.rng(label)` 种子随机数、`engine.footprints`（占地：
addCircle/addRect/addPath/isFree）、`engine.slots`（挂点：lantern、lion、plaque、urn、planter…，
生产者 push `{pos:[x,y,z], facing:deg, size, tag}`，消费者读取）、`engine.registry`（自由共享数据）、
`engine.onShot(fn(shot))`。

地形：`import { heightAt, normalAt, slopeAt, waterSDF, isWater, sdPolygon, distPolyline } from '../world/heightfield.js'`。
布局：`import * as L from '../world/layout.js'`（所有锚点坐标、`dirFromAzEl`、`headingToRotY(罗盘角)`、`offset`）。
罗盘：-Z 为北，+X 为东；建筑 `heading` = 正立面朝向（中式建筑绝大多数坐北朝南，heading 180）。

## 材质与着色
- 用 `src/core/materials.js` 的 `proceduralMaterial()`（MeshStandard/Physical + 世界空间 GLSL 钩子：
  color / roughness / normal (cgBump) / emissive / ao；`NOISE_GLSL` 提供 cgSnoise、cgFbm3、cgVfbm2、
  cgVoronoi2/3、cgHash*、cgTriWeights…）。
- 所有受光材质由 `engine.prepareScene()` 自动注入大气与级联阴影——不要自己调用 CSM，不要设置 scene.fog。
- 自定义 ShaderMaterial 默认不受光；需要大气时引入 `ATMO_GLSL` 和 `...atmoUniforms()`（core/atmosphere.js），
  调用 `atmoApply(col, worldPos)`；完全自控的网格设 `mesh.userData.noPatch = true`。
- 共享材质族在 `src/materials/<family>.js`：stone、marble（汉白玉）、metal（铜/鎏金）、foliage、plaster
  已从 athenaion 移植。新材质族（琉璃瓦 `glazed.js`、彩画 `painted.js`、木作油饰 `lacquer.js`、
  青砖 `brick.js`）由 chinese-arch 代理拥有，其他人只引用不修改。
- 线性 HDR 光照；色调映射和调色在后处理（`src/core/pipeline.js`）。不要预先做色调映射。
  反照率要真实：汉白玉 ≈ 0.6–0.7，朱红漆 ≈ (0.35, 0.05, 0.03)，黄琉璃 ≈ (0.55, 0.38, 0.06)，
  植被 ≈ 0.04–0.15（线性）。
- Canvas 纹理（匾额文字、彩画纹样、叶片图集）可以，在代码里画，≤ 2048²。

## 性能预算
渲染节点是 M4 Max（性能远好于 athenaion 的 780M），但交互预览仍要流畅：
- 重复的东西一律实例化（InstancedMesh / BatchedMesh）或合并几何。全世界 draw call ≤ ~4000；
  `high` 下三角形 ≤ ~40 M。每个模块在 `high` 下构建 ≤ ~15 s（打印你的耗时）。
- 按 `engine.quality.density / detail` 缩放数量与分辨率。远处从简（镜头已知：src/world/shots.js，
  按到各镜头的距离做 LOD 即可）。
- 重型程序几何可以烘焙：`loadOrBuild(name, fn)`（src/core/cache.js）+ `src/bake/<name>.js` +
  `node tools/bake.mjs <name>` → generated/*.bin（在渲染节点上执行）。生成器变了就改名。

## 协作
- 只改你简报里列出归属于你的文件。共享文件（`layout.js`、`heightfield.js`、`engine.js`、`pipeline.js`、
  `shots.js`、`index.js`）只有其归属者可以改；你的简报允许时，才能做最小的追加式 Edit（修改前重新读文件，
  绝不整体重写）。
- 可复用 API 稳定后，放一个标记文件（如 `src/arch-cn/READY`），别人才开始依赖；之后保持导出签名向后兼容。
- 不要弄坏整个世界的构建：结束前跑一次全世界渲染（`--quality preview`，至少你相关的镜头）。
- 确定性：同样的代码 → 同样的图像。
- 代码注释用简体中文。
- 最后交一份简短报告：做了什么、文件、导出的 API、耗时（构建 ms、三角形数）、已知缺口、给其他模块的建议。
