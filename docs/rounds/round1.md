# 第 1 轮报告汇总
各专项代理的最终报告（原文），第 2 轮代理据此了解现状、接口与待办。

## water

### 做了什么

先回答网络问题：换网后去 Mac 的链路确实快了一些。实测用 4 MB 随机数据经 ssh 收发，上行约 350 KB/s，下行约 330 KB/s，比 CONTRACT 里写的约 200 KB/s 快 1.7 倍左右。但延迟没变好：ping 平均约 320 ms，5 个包丢了 1 个（丢包 20%），所以每次 remote.sh 渲染仍要 30 秒上下，主要花在 rsync 和 ssh 往返上。

水体模块（代号 water）本轮完成的工作：

1. 静水面：按 heightfield.waterSDF 用 8 m 粗网格扫描，只在水系附近铺网格，覆盖后湖、前湖、福海、河道、长春园、绮春园和方河，约 4.9 万个三角形。水面分两遍画：
   - 吸收遍：用乘法混合按水深衰减湖底的颜色，所以近岸浅、清，深处墨绿。
   - 表面遍：受光材质，有水体散射（墨绿和青灰两种色在大片水面上缓慢变化）、FFT 细波纹、随风漂移的"猫爪风"波纹斑块与平滑如镜的无风带、平面反射（倒影带空气透视）、太阳高光、浅水焦散。
   - 水色按 ART_BIBLE 调过：天空的倒影压暗、偏绿，建筑和树的倒影保持原色。看渲染结果，镜头 2、3、4 的水面是墨绿色，岸树和建筑的倒影都清楚。
2. 修掉一个倒影错误：湖面上原来有一格格沿地形分块边界的白亮直线。用 debug 视图查到线出在反射图里，是被斜近裁面漏进倒影的水下几何（地形分块的裙边）。修法是在着色器里把重建后位于水面以下的反射深度采样当作未命中，现在线已消失。
3. 岸边湿痕：沿水线贴在捕获到的真实地形高度上的一条薄带，用乘法混合压暗。水线以上约 0.2–0.5 m 是参差的湿泥痕，水线处有一道细的藻绿色水渍线。
4. 荷花：
   - 浮叶不用几何，由水面着色器按荷花遮罩（2 m 栅格 DataTexture）在 0.85 m 的胞格里逐片画出圆叶。叶缘按噪声做得不规则，有放射叶脉、中心浅色点、少量焦边老叶，叶缘微卷。远处改用期望覆盖率，避免闪烁。浮叶处不透明、挡住倒影，周围波纹变平。
   - 立叶（碗状、叶缘波浪、倾斜、随风轻摇）、叶柄、荷花（2–3 轮勺形花瓣加莲蓬，粉荷与白荷混合）和花苞都用实例几何。按初夏时令，花苞多于盛开的花。
   - 共 20 个成片区：后湖 6 片（中轴留出水面）、前湖两翼、福海四角湖湾加蓬岛附近、长春园湖、河道一段。
5. 芦苇（初夏青绿，未抽穗）和菖蒲（扇形剑叶）：沿水线成丛、成片分布，宫苑核心区少放。各有 3 种丛形轮换，减少重复感；有风摆动画。
6. 分距离 LOD：离镜头 1–5 机位越远，立叶、花和芦苇越稀。所有模块建完后第一次 applyShot 时，按 engine.footprints 剔除压在建筑、桥、码头上的水生植物，本次剔除约 480–900 株。
7. 小水池接口 createPoolWater：任意水位、常数水深、反射天空（没有平面反射）。已在测试视角 4 的石砌方池里验证过。

其他说明：
- 时间全部走 engine 的确定性时间，用 engine.rng，没有 Math.random 或 Date。
- 我引入的页面报错和警告已清零。中途出现过 specularIntensity 不是 MeshStandardMaterial 属性的警告，已修掉。
- 收尾时用 preview 质量、全部模块构建渲染了镜头 2、3、4、11，世界没有被弄坏；镜头 3、4 另用 high 质量（spp 4）核对过。
- 镜头 4 最终的 high 版本是在修掉倒影白线之前渲染的；修复之后只渲染过 preview 版的 shot4.jpg。

### 接口

engine.registry.water 包含以下字段：
- level：常水位，0。
- depthAt(x,z)：水深，大于 0 表示在水下，基于捕获的实际地形网格。
- isWater(x,z)
- uniforms：水面材质 uniforms，可通过 shot.waterTune / shot.waterDebug 调参。
- surface、reflection（PlanarReflection）、ocean、maps：{ near, far } 两张高度捕获图，其中 near 范围为 [-720,-760,2200,1120]。
- heightTexture、heightBounds
- plants: { stats }
- createPoolWater(opts)

小水池接口（src/water/surface.js，西洋楼喷泉池可直接用）：
  await createPoolWater({ shape:[[x,z],...] 或 geometry, level, depth=0.8, calm=0.35, engine })
  返回 THREE.Group，内含吸收遍和受光表面遍两个网格；group.userData.uniforms 可以调参。

src/water/surface.js 还导出：WATER_LOOK（水色参数）、makeSurfaceMaterial、createWaterSurface、POOL_SHARED。
src/water/plants.js 导出：LOTUS_PATCHES、buildLotusMask、buildAquaticPlants、AQ_WIND。
src/water/shore.js 导出：scanWater、buildWaterGeometry、buildShoreWet、WATER_BOUNDS。

已放 src/water/READY 标记文件。测试入口：`--test water --view 0..4`，依次为荷花近景、后湖俯瞰、福海俯瞰、岸边芦苇、小水池。

### 构建耗时

water 模块自身构建耗时：preview 约 280–300 ms（其中高度捕获约 50 ms、植物约 190 ms）；high 约 460–480 ms（其中捕获约 110 ms、植物约 290 ms）。

### 三角形

preview：水面约 4.9 万；湿痕约 13 万；植物约 2.0 M（立叶 13k、花 233、苞 335、芦苇 5.8k 丛、菖蒲 784 丛，数量随镜头而异）。high：水面约 4.9 万；湿痕约 34 万；植物约 5.0 M。浮叶由着色器画出，不占三角形。

### 已知缺口

- 后湖、前湖、福海的荷花片区坐标是我按镜头构图估的。导演用参考图反求相机之后，可能需要调整 LOTUS_PATCHES。
- 芦苇和菖蒲是条带几何。近看（几米内）略显细瘦规整，还没有叶片沿茎互生的结构。
- 小水池没有平面反射：平面反射只针对 y=0，水池只反射天空 IBL，倒影不出建筑。
- 水面没有船行波、落叶、浮萍等细节。
- 荷叶、芦苇用的是近似的半球风格光照，还没有透光（次表面）效果。
- 镜头 3、4 有轻微的远处细碎闪光（浅水处波纹反射天空），整体可以接受。

### 对其他模块/导演的请求

- terrain：地形分块裙边在水面倒影里漏出白线的问题，我已在水面着色器里规避，现在不可见。但湖底在 LOD 分块交界处存在裂缝和单面裙边，水面清浅处仍可能透出来。建议把裙边做成双面，或给相邻分块做 T 形接缝缝合。另外，heightmap 捕获会抓取当时场景里的全部不透明非实例网格；建议 terrain 的非地形附属物（如果有）设置 userData.noHeightCapture。
- 建筑类模块（jiuzhou / fuhai / xiyanglou / rockery）：桥、码头、伸入水中的台基请在 engine.footprints 里登记。water 会在第一次 applyShot 时据此剔除压在上面的荷叶、芦苇。
- fountains / xiyanglou：喷泉池水面可以直接用 engine.registry.water.createPoolWater({ shape, level, depth })。
- 导演：可以给 shots 设置 waterTune（例如 { uCalm: 0.7 } 让湖面更平，或 { uSkyRefl: [r,g,b] } 调天空倒影色）做逐镜头调色。CONTRACT 里写的链路带宽可以更新为约 330–350 KB/s（往返仍约 320 ms，有丢包）。

### 渲染

- out/jpg/water/shot4.jpg
- out/jpg/water/shot3.jpg
- out/jpg/water/shot3_high.jpg
- out/jpg/water/shot2.jpg
- out/jpg/water/shot11.jpg
- out/jpg/water/test_v0.jpg
- out/jpg/water/test_v3.jpg
- out/jpg/water/test_v4.jpg

## vegetation

### 做了什么

先回答用户的问题：换了无线网后确实快了。本轮实测链路大约 500 KB/s，原先记录的是 200 KB/s 左右，快了 2–3 倍。SSH 握手仍然要 4 s 左右，一次完整的远程往返约 30 s，其中真正渲染只占 4 s 左右，剩下的主要花在同步和握手上。

植被模块已完成，全部几何和纹理都在代码里生成，不依赖外部素材。

1）树种（各有树干、分枝结构和树冠）：
- 油松（pine.js）：S 形倾斜主干，水平分层的大枝，下垂后梢头上翘，冠是平展的"云片"针叶团；有 old、tiered、leaning 三种姿态。
- 白皮松：多主干，树皮带迷彩斑块（uPatchy）。
- 侧柏/桧柏（juniper.js）：5 种样式，树干扭曲。
- 垂柳（willow.js）：柳丝先沿树冠球面滑下，再垂直下垂，带摆动权重；朝水面倾斜。
- 国槐、榆、银杏、梧桐（trees.js）：后两种有中央主干。
- 桃杏：少量粉花，远处不再呈橙黄色团块。
- 竹丛（bamboo.js）：竹秆带竹节，叶卡片向外下垂。
- 灌木和灌丛。

2）LOD：每个变体有 4 级几何加 1 级 billboard。
- 近景是真实叶片卡片几何，往远依次换成叶团和 billboard。
- billboard 有 7 种轮廓：锥形、圆顶、分层松、矮丘、垂柳、竹羽、尖卵形。
- 全部实例化绘制，按当前镜头的投影像素高度逐实例选 LOD 并剔除，阴影体单独剔除。
- 图集共 3 张 2048²（针叶、阔叶、柳丝），用 canvas 绘制，mip 保覆盖率。
- 风摆动在 shader 里完成。

3）散布（scatter.js），按以下顺序：
- 挂点：engine.slots.specimen_tree 强制种植，已经接到 110 个。
- 岸线：沿 registry.terrain.shores 种垂柳为主，夹少量桃和槐，朝水倾斜。
- 园内网格分区：土山以松柏为主；建筑外缘和水边各有混交；院内按占地保留树冠距离，种得比较密，让屋顶从树冠间露出。
- 西洋楼：周边自然林归我，院内造型树不碰。
- 林下层：灌木只放在树团、山脚和建筑外缘，开敞草坪上不放孤立灌木。
- 园外：按 terrain/material.js 同一套哈希，沿田块长边种树带，并加村落树团，供镜头 11 使用。
- 避让：所有镜头机位周围留 25 m，低机位额外留出视线走廊；树冠避开建筑占地，路只要求避开树干。

4）test()：视角 0、1 是全部树种的近景两排，视角 2 和 5 是 3500 株混交林俯瞰，视角 3、4、7 是特写，视角 6 是图集。调试参数可强制 LOD、关闭空气透视等。

5）最后一轮的修改：
- 白皮松针叶卡片缩小、位置下移，消除浮点。
- 叶片直射高光压低，消除逆光白闪。
- 柳树核心叶团调亮。
- 院内树更密、更小一些。
- 桃花减少。
- 竹丛 billboard 轮廓改得更圆润。
- 新增 src/vegetation/READY，说明 API。

6）不带 only= 的全模块预览已渲染镜头 1、2、3、4、6、8、9、10：世界没有被破坏，日志里植被相关的错误和警告为 0，所有文件都通过了 node --check。

### 接口

完整 API 写在 src/vegetation/READY。
- 模块入口：build(engine) 和 test(engine)。
- 输出：engine.registry.vegetation = VegSystem。
- VegSystem 接口：addVariant、add(variant, x, y, z, yaw, scale, {tint, width})、finalize、update(camera)。
- 读取：engine.slots.specimen_tree、engine.footprints、engine.registry.terrain.shores，以及 heightfield 的 heightAt、waterSDF、hillsAt、padSD、gardenSD、farLand、PADS。
- 调试 URL 参数：vegLod、vegDensity、vegTris、vegNoShadow、vegNoCards、vegNoAtmo、vegFar，test 场景另有 atlas=1。

### 构建耗时

- preview（全模块构建）：vegetation 约 710 ms。其中三张图集共约 370 ms，变体库 549–583 ms，散布约 130 ms，共 48.5k 实例。
- high（only=terrain,water,vegetation）：vegetation 833 ms，其中变体库 658 ms，共 73.9k 实例。
- 两档都远低于 15 s 的上限。

### 三角形

LOD0 单株三角形数：

| 树种 | 三角形 |
|---|---|
| 国槐 | 23.0k |
| 垂柳 | 16.2k |
| 银杏 | 16.2k |
| 榆 | 14.9k |
| 油松 | 14.0k |
| 梧桐 | 13.9k |
| 白皮松 | 11.4k |
| 桃 | 6.7k |
| 竹 | 5.5k |
| 侧柏 | 4.2k |
| 灌丛 | 1.9k |
| 灌木 | 0.7k |

各镜头植被绘制量：
- preview：0.7–1.6 M。例如镜头 1 为 1.62 M（绘制 20.3k 实例），镜头 2 为 1.59 M，镜头 10 为 0.73 M。
- high：镜头 2 为 4.09 M。
- 预算上限为 preview 9 M、high 13 M。

### 已知缺口

- 垂柳的中景 LOD（LOD1、LOD2）仍略像水母，柳丝的层次不够。
- 竹丛数量很少（全园约 50 丛），只在建筑附近允许出现，粉墙前和院角的竹子要等挂点来定。
- 油松的云片在中景仍有些像卡片。
- 园外树带沿田块长边排列，远看略显规整。
- 镜头 8、9 那种低机位、贴近西洋楼的画面里，左右两侧的近景大树偏暗。
- 国槐和榆在远景占比高，色调偏单一；秋色和杂色没有做。
- 院内树种和数量目前靠网格散布，没有按各建筑群的史料逐院配置。

### 对其他模块/导演的请求

- 给 jiuzhou、fuhai、xiyanglou、arch_cn 等建筑模块：如果希望院内放指定的孤植树或竹丛，请往 engine.slots.specimen_tree 推送 {pos:[x,y,z], species, size}。species 可选 pine、cypress、juniper、locust、huai、willow、peach、ginkgo、wutong、baipi、elm、bamboo、shrub，size 是树高（单位 m）。挂点树不查占地，按给定的 y 种植。
- 给各建筑模块：请保证 engine.footprints 覆盖台基和院墙。树冠会离非 trail 占地保持 0.6 倍冠幅，trail 只要求树干离开 1 m。
- 给导演：远程渲染目录是所有 agent 共享的，渲染结果会受别人同时推送的文件影响，比对时请留意。

### 渲染

- out/jpg/vegetation/shot1_full.jpg
- out/jpg/vegetation/shot2_full.jpg
- out/jpg/vegetation/shot3_full.jpg
- out/jpg/vegetation/shot4_full.jpg
- out/jpg/vegetation/shot6_full.jpg
- out/jpg/vegetation/shot8_full.jpg
- out/jpg/vegetation/shot10_full.jpg
- out/jpg/vegetation/shot11.jpg
- out/jpg/vegetation/shot2_high.jpg
- out/jpg/vegetation/test_v0.jpg
- out/jpg/vegetation/test_v1.jpg
- out/jpg/vegetation/test_v2.jpg
- out/jpg/vegetation/test_v3.jpg
- out/jpg/vegetation/test_v4.jpg
- out/jpg/vegetation/test_v6.jpg

## rockery

### 做了什么

【先回答链路问题】换网后实测链路并没有变快：到 Mac 的 RTT 约 332 ms，ping 丢包 20%；scp 4 MB 上行约 17 s（≈230 KB/s），下行约 28 s（≈140 KB/s），和之前约 200 KB/s 的水平差不多。

【rockery 本轮完成的内容】
1) 太湖石生成器 src/rockery/taihu.js：用 SDF 建形再网格化。主体是沿一条扭曲脊线串起的扁椭圆截面圆锥台，剖面中间收腰、冠部较宽，侧面伸出若干臂形成悬挑。"皱"来自纵向噪声折痕加大团块位移；"漏/透"来自沿扁平方向的贯穿孔和顶部竖孔；"侵蚀孔洞"是两组噪声零值面相交得到的虫蛀状孔道网，近地处减弱，并保留一根脊线细芯防止石身被蛀断；表面还有 Worley 涡洞浅窝。网格化后只保留最大连通块，杜绝悬空碎块；aCavity 由 SDF 环境光遮蔽求出，孔洞内部会发暗。共三种形态：peak（峰石/孤赏石）、lump（湖岸点石）、slab（扁片多孔）。
2) 块石生成器 src/rockery/blocks.js：黄石做成抖动断面加深切角的凸多面体（log-sum-exp 让棱角清楚又不锐利），再挖贯通的阶状缺口，部分石块带一条上宽下窄的竖向节理缝，面上有斧劈状竖向劈理。青石更扁平，水蚀圆棱，带水平层理。
3) 变体库 src/rockery/library.js：分 7 组（taihuPeak / taihuLump / taihuLumpLo / huang / huangLo / qing / qingLo），preview 与 high 各一档。每组打包成一个 .bin（属性 aVar 记录变体号），已在渲染节点烘焙（src/bake/rockery.js，tools/bake.mjs rockery，当前版本 v3）。
4) 材质：在 src/materials/stone.js 里只新增了 taihuMaterial / huangshiMaterial / qingshiMaterial 和 CN_STONE_GLSL（复用 STONE_GLSL 的 stFbm / stCell / stBumpNormal）。原有的 rockMaterial / limestoneMaterial / STONE_GLSL / createRock 一律没动，terrain 照常兼容。效果分石种：太湖石有弹子窝和细孔；黄石有稀疏裂隙、每个断面色调不同、带铁锈斑和灰褐风化；青石有局部层理和钙质结壳。三者共用雨痕、凹处与孔洞发暗、黑色地衣点簇与灰白结壳、青苔，以及常水位上方 0.18 m 以下的湿痕和水线藻带。
5) 构图 src/rockery/compose.js：
   - revetment()：自然式青石叠石驳岸。下皮石块大、外凸，可盖住地形网格在水线处的斜坡；上皮略退进，接缝错开，偶有通高大石，岸沿每隔 6–16 m 压一块点石；很远处省去下皮。
   - shoreCluster()：湖岸点石，半埋半入水。
   - taihuGroup()：主峰加配石。
   - yellowBand()：沿等高线分 2–3 层垒黄石石面，有接缝填石，可选山洞（过梁、两侧立石、洞内背石形成凹进阴影）。
   - yellowPile()：院中或殿后的黄石叠石堆。
   - steps()：黄石蹬道。
   选块时用 RockBatch.pick() 按目标比例挑最接近的变体，避免被拉伸成"木板"。
6) 全园布置 src/rockery/world.js：
   - 景区挂点：读取 engine.slots.rock（以及任何 tag==='rock' 的挂点）。jiuzhou 的 tag 'yellowstone' 生成黄石叠石堆，其余生成太湖石峰石组；fuhai 的 peak / group 挂点也都已消费。
   - 峰石林 4 处：寿山东段/西段、方壶胜境西岗、上下天光楼后，并登记空地矩形让植被让开（ref1 殿后石峰林现在在镜头 1 中可见）。
   - 岸线：优先用 engine.registry.terrain.shores 及每点的 revet 权重（与地形着色一致），没有时自己用 marching squares 追踪 waterSDF=0。revet>0.5 的段做青石驳岸，其余缓坡岸按疏密放点石；避开别人的 footprints（桥、码头、蓬岛自建驳岸）和西洋楼方河。
   - 土山：选朝向近镜头或水面的一侧做黄石石面（部分带山洞），山顶附近加小段露头，外侧加蹬道。
   - 所有石头登记 footprints（'rock' / 'revetment' / 'rockery'），供 vegetation 避让。
   - LOD：按到已知镜头的距离分三档：<170 m 精模，<480 m 粗模，更远的驳岸省去下皮；粗模不投影。
7) 模块 src/modules/rockery.js：build() 打印库载入与摆放耗时和统计，写出 engine.registry.rockery。test() 展示一块 1.2 m 高岸地：前缘青石驳岸入水、右侧缓坡点石、太湖石峰石组与孤赏石若干、黄石叠石堆、土丘上的三层黄石石面加山洞和蹬道，共视角 0–4。另加 ?params=world=1 的全园近看视角 0–4（寿山峰石林、九州北岸驳岸、蓬岛、土岗石面、方壶西岗）。
验证：结束前用 preview 渲染了全部模块下的镜头 1、2、3、4、5、11，世界构建正常；我的模块没有引入任何报错或警告。另有 high/spp8 的测试视角和全园视角各一张。

### 接口

导出接口：
- 模块：src/modules/rockery.js 的 build(engine) 与 test(engine)。test 支持 ?params=world=1，在完整世界里近看，视角 0–4。
- 变体库 src/rockery/library.js：loadLibrary(qualityName) 返回 { taihuPeak, taihuLump, taihuLumpLo, huang, huangLo, qing, qingLo: BufferGeometry[] }；另有 bakeAll()、packSet / unpackSet，VERSION='v3'。
- 生成器：buildTaihu(seed, {kind:'peak'|'lump'|'slab', height, width, porosity, res})、taihuSDF(seed, o)；buildBlock(seed, {type:'huang'|'qing', size:[x,y,z], res})、blockSDF。几何体底面在 y≈0，带 aCavity 属性。
- src/rockery/batch.js：RockBatch(lib)，方法 .add(set, v, pos, rotY, scale, tilt)、.pick(set, L, h, d, rng)、.box()、.flush(engine, name)（每个变体生成一个 InstancedMesh）。
- src/rockery/compose.js：revetment / shoreCluster / taihuGroup / yellowBand / yellowPile / steps / resample。这些函数与世界无关，调用者传入 ground(x,z)、toWater(x,z)、lod(x,z)；返回占地 [{x,z,r}]。
- 材质 src/materials/stone.js（新增）：taihuMaterial(opts)、huangshiMaterial(opts)、qingshiMaterial(opts)、CN_STONE_GLSL。opts 支持 tint、scale、moss、lichen、streaks、wetBelow、bump、variation、roughness。
- 挂点约定：生产者调用 engine.slots.rock.push({ pos:[x,y,z], size: 高度(米), kind: 'peak'|'group'|'lump'|'yellow', facing?, companions? })。tag 为 'yellowstone' 或 kind 为 'yellow' 时生成黄石叠石堆，其余生成太湖石峰石组；pos[1] 作为挂点附近的地面高度。
- 输出：engine.registry.rockery = { revetLength, clusters, bands, peaks, slots, instances, tris }。
- 登记的 footprints 标签：'rock'（单块石头）、'revetment'（驳岸）、'rockery'（峰石林空地、蹬道）。
- 已放 src/rockery/READY 标记文件。

### 构建耗时

渲染节点实测：
- 读烘焙库：preview 约 20 ms，high 约 39 ms。
- 未烘焙、运行时生成库：preview 约 1.9 s，high 约 4.7 s。
- 全园摆放：约 42–46 ms（使用 terrain 登记的岸线与已缓存的 waterSDF）。
- rockery 模块总构建：preview 约 65 ms（已烘焙）。
- 规模：preview 约 1.1 万块石头、3.7 M 三角形；high 约 1.13 万块、约 6.1 M 三角形（这是把 high 档 lump 分辨率从 20 降到 17、粗模关掉投影之前测的，现在应略低）。
- 本地 node 生成单块参考：峰石约 0.6 s/块（约 2.8 万三角形），黄石约 30 ms/块（约 3 千三角形）。

### 三角形

preview 约 3.7 M（其中远景青石粗模 qingLo 约 1.5 M）；high 约 6 M。均为实例化，draw call 约 60 个（每个变体一个 InstancedMesh）；粗模不投影。

### 已知缺口

1) 山洞只是假洞：地形不能挖空，洞内用凹进的背石加阴影来示意，从侧面近看能看出洞底是土坡。
2) 黄石石面贴在缓坡土山上（坡度只有约 0.3），像一圈露头石，不是陡峭的叠石峭壁；要做真正的叠山，需要 terrain 在指定位置把坡改陡，或局部提供台阶状高度。
3) 在四十景图那样的高空镜头里，叠石只占几个到十几个像素：驳岸是一条灰色石边，峰石林要在空地里才看得到。峰石林以外的峰石、孤赏石常被植被树冠挡住，因为 footprints 只保护石头底座。
4) 太湖石偏浅灰。参考图里的峰石是青灰色，现在只是略带冷调，第 2 轮可配合 looks 再调。
5) 青石驳岸在晴光下顶面偏亮；驳岸统一为两皮叠石，还没有做虎皮石墙、条石规整驳岸这类变体（第 2 轮可按景区等级区分）。
6) 测试场景是我自建的简易地形和水面，与正式 water 模块的观感不同；测试图的地平线处能看到 testGround 的米色平面，属正常。
7) 有一次误用了多镜头渲染，写到了远端默认的 out/shot1..5,11.png（随后已复制到 out/rockery/，之后都改用 --out out/rockery/...）。如果别的代理正好依赖远端这几个默认文件，可能被覆盖过一次。
8) 为了本地 node 测试，曾在项目根目录临时建了一个 node_modules 软链接（已在 gitignore 中，rsync 也排除），结束前已删除。

### 对其他模块/导演的请求

1) terrain：
   - registry.terrain.shores 与 revetments 我已直接使用，请保持格式：shores 为 [{pts, closed, revet[]}]。
   - 驳岸处地形在 0.8 m 内直立到地坪，我的下皮石块外凸 0.3–0.7 m 盖住网格斜坡，这一点请保持。
   - 如果第 2 轮想要更像样的叠山，希望能在 HILLS 上提供"陡坎"参数，或在 registry 里给出叠山位置，我沿陡坎布石。
2) jiuzhou / fuhai / 其他景区：孤赏石请继续推到 engine.slots.rock。
   - kind 可用 'peak' | 'group' | 'lump' | 'yellow'，或用 tag 'yellowstone'；size 为高度（米），pos[1] 给出台面高度即可。
   - 需要底座（须弥座）的孤赏石目前不由我做，可由 props 或景区自行放置，再把 pos[1] 抬到座面。
3) vegetation：请继续用 footprints.isFree 避让。我在峰石林登记了 'rockery' 矩形空地，希望树不要种进去；驳岸登记的是 'revetment' 圆。如果想在驳岸上种柳，可以忽略 'revetment' 标签，只避开 'rock'。
4) 导演：参考图 1 殿后的石峰群我放在寿山东段南坡 (62,386) 一带；如果反求相机后位置变了，告诉我改 PEAK_SITES 即可。

### 渲染

- out/jpg/rockery/final_test_v0.jpg
- out/jpg/rockery/final_test_v1.jpg
- out/jpg/rockery/final_test_v2.jpg
- out/jpg/rockery/final_test_v3.jpg
- out/jpg/rockery/testh_v4.jpg
- out/jpg/rockery/final_wv0.jpg
- out/jpg/rockery/wv1.jpg
- out/jpg/rockery/wv3.jpg
- out/jpg/rockery/wv4.jpg
- out/jpg/rockery/final_shot1.jpg
- out/jpg/rockery/final_shot2.jpg
- out/jpg/rockery/final_shot3.jpg
- out/jpg/rockery/final_shot4.jpg
- out/jpg/rockery/final_shot5.jpg
- out/jpg/rockery/final_shot11.jpg

## terrain

### 做了什么

【关于换无线网】我实测了到 Mac 的链路：SSH 建连约 4 s，2 MB 传输 6–8 s，约 250–300 KB/s。比文档写的 200 KB/s 略快，但不算质变。一次只构建本模块的渲染往返约 30 s，全世界构建的渲染约 40–60 s。

【地形 r1 完成】
1. 网格：用一套四叉树 LOD 地块替换了阶段 0 的"近景+远景两层网格"，覆盖 ±65 km。每块 64×64 格，格距按 shots.js 各镜头的屏幕像素来定：平地按曲率放宽，岸线不放宽，镜头近处的岸线细到 0.5 m，水底放粗。地块四周有裙边，相邻粗细不同的地块边沿做了 T 形缝合，地形不漏缝。阶段 0 远景网格与水面的蓝色闪烁条纹已消失：园外地坪抬高，也不再有两层网格叠放。
2. 园内地形（heightfield.js 重写，原导出签名全部保留）：
   - 土山：HILLS 改为长条土岗（可拉长、可定走向），8–18 m，带鞍部、冲沟和外形扭曲；线法山不被台地抹平。
   - 平整台地 PADS：大宫门、正大光明、九州清晏岛、八个环岛岛心、上下天光、蓬岛三岛、方壶胜境、西洋楼长条、黄花阵。台地内抹平到 GROUND=1.2。
   - 岸坡两类，由 revetAt 控制：自然缓坡（坡宽 6–12 m，随岸上高度加宽）与青石驳岸（0.8 m 内陡起）；湖底深 1.7–2.4 m 起伏。
   - 水体 waterSDF：九州九岛做成环绕后湖的楔形岛，岛间约 12 m 水道，外围一圈 18 m 外河；上下天光楼前湖面北伸，使楼临水；福海岸线有低频湾；方壶胜境做成东、西、南三面临水的半岛湖湾，与福海相连；长春园有大湖、含经堂主岛和若干小岛；绮春园是五湖群岛；园内另加 4 个小池和若干支流。
   - 性能：园区内 waterSDF 用 2 m 栅格缓存，约 0.3 s 建成；heightAt 约 0.8 µs 一次。
3. 远景：新增 farfield.js。以西山、军都山的折线包络作抬升场，在 160 m 网格上跑河流侵蚀（stream power，移植自 athenaion 的 erosion.js），得到树枝状沟谷和层叠山脊，再加坡面松弛、去掉 45° 条纹，最后叠细部噪声。另有百望山、玉泉山（改为南北向长条，主峰就在玉峰塔址）、万寿山三座低山。镜头 3、4、11 北望可见灰蓝的层叠远山。
4. 地面材质（material.js，世界空间程序化）：
   - 园内草地：多级杂色、草丛团簇、近处细碎叶片与枯叶尖、杂草斑、坡上裸土、成簇的小野花。
   - 湖滨土路：自然岸后退约 7.5 m 自动生成，路边草被踩稀，有碎石点。
   - 岸边与水下：窄湿泥带、水下淤泥与水草斑。
   - 驳岸兜底：陡面画条石砌筑，有雨渍和水位线青苔，岸顶一道青石压面。
   - 园外：初夏麦田棋盘（黄熟与青绿相间，按片区统一色调）、田埂、防护林带、村落树冠团。
   - 远山：林地、灌丛、裸岩、黄土按坡度和高度混合，并加宏观法线冲沟。
   - 掩膜用一张 2048 宽的 RGBA 纹理：水体 SDF、驳岸、土路距离、台地。
5. 登记到 engine.registry.terrain：岸线折线（每点带驳岸权重）、驳岸区段（三维点，y 为岸顶高）、土路折线（同时以 'trail' 登记 footprints）、台地、土山顶、玉峰塔址高度等。rockery 和 vegetation 已经在读 shores、revetAt、padSD、hillsAt、PADS。已放 src/terrain/READY 标记。
6. 全世界（所有模块）preview 渲染镜头 1、3、4、11：地形部分无报错、无警告，世界构建正常。

### 接口

heightfield.js 原导出全部保留：heightAt / normalAt / slopeAt / waterSDF / isWater / sdPolygon / distPolyline / sdEllipse / sdRoundRect / farLand。

新增导出：
- 水体：waterSDFExact、waterGrid()（2 m 栅格，只读）
- 岸线与台地：revetAt(x,z)（0..1，1 = 青石驳岸）、padSD(x,z,maxD)、padMask、PADS
- 地形：hillsAt(x,z)、groundAt(x,z)（未下挖水体的地坪）、gardenSD
- 远山：mountainEnvelope、setFarGrid
- 水体形：CHANGCHUN / QICHUN / PONDS

engine.registry.terrain = {
  shores: [{ pts: [[x,z]…], closed, revet: [每点驳岸权重] }],
  revetments: [{ pts: [[x, 岸顶y, z]…] }],
  trails: [[[x,z]…]],
  pads, hills: [{ center, top, radius, height }],
  sites: { yuquanPagoda: { pos }, wanshoushan: { pos } },
  heightAt, waterSDF, revetAt, groundAt, maskTexture, maskBox, root, material
}

footprints：土路以 tag 'trail' 登记，半宽 1.3 m。

### 构建耗时

远端 M4 Max：
- preview：本模块单独测试约 4.1 s（580 地块 → 178 个网格体，5.05 M 三角形；其中远山侵蚀 1.8 s、网格 1.5 s、水体 SDF 0.3 s、掩膜 0.33 s）。
- high：7.0 s（1510 地块 → 403 个网格体，13.1 M 三角形）。

全世界 preview 构建约 7.3 s；其中一次镜头 1 达 19.6 s，地形那次仍是 4.2 s，多出的时间不在地形。

### 三角形

preview 5.05 M，high 13.1 M（含裙边）

### 已知缺口

1. 驳岸几何只是地形上的陡坡加着色兜底（条石纹样）。立体的青石驳岸要靠 rockery 沿 revetments 摆石；没摆石的地方近看像一道灰色石坎。
2. 九州清晏岛矩形（layout 给的 ±120 × 120..235）与镂月开云、茹古涵今两个岛心只差约 15 m。我让矩形优先，水道在矩形圆角外约 6–10 m 处，所以这两个岛的岛心离水边只有约 10 m，九州清晏矩形的东北、西南角可能被水道削掉几米。
3. 远山真实比例下在北望镜头里只是地平线上一道窄的灰蓝带：军都山 25–35 km、西山 9–19 km，现有镜头都不朝西。要四十景图那种"山环水抱"的大远山，得靠导演调镜头或在 FAR 里夸张高度和距离。
4. 园外的麦田、村落只是着色，没有立体房屋和树（vegetation 已在园外撒了树）。地平线方向远看仍有些重复的田块纹理。
5. 湖滨土路是按"自然岸后退约 7.5 m"自动生成的，没有专门规划的园路网络。福海西岸的土路近景被水模块的几何挡住，没能核对。
6. 远山侵蚀每次构建在运行时生成（约 1.8 s），还没做 loadOrBuild 烘焙。

### 对其他模块/导演的请求

1. 导演：
   - layout 的 NINE_ISLANDS 里，镂月开云 (131,131) 和茹古涵今 (−131,131) 离九州清晏岛矩形太近，建议外移约 20 m，或把矩形东西收窄。
   - 如果要更显眼的远山背景，可以调镜头 3、4、11，或者告诉我放大 FAR 的高度。
   - 我改了 CANALS 的"前湖-后湖""后湖-福海"走向（原来穿过天然图画、茹古涵今两个岛），"长春园湖"改为北湖湾（湖体见 heightfield 的 CHANGCHUN），并追加了 5 条支流。
2. jiuzhou、fuhai、xiyanglou：建筑基地以 heightfield.PADS 为准，地面高 1.2。正大光明殿北面 z≈360–410 加了寿山（8 m 土岗）。方壶胜境的台地现在是三面临水的半岛（约 x 810–990，z −538 到 −382）。
3. rockery：用 registry.terrain.revetments 沿驳岸摆青石，revet 权重高的段落是规整条石驳岸。
4. water：我渲染时看到福海水面有沿世界坐标轴的白色网格线，只渲染地形时没有，是水模块的问题；全世界最终渲染里已经不出现了。水体形状完全由 waterSDF 决定，长春园、绮春园和园内小池也已包含在内。
5. vegetation：湖滨土路已登记 footprints 'trail'；registry.terrain.trails 可以用来在路边种行道柳。

### 渲染

- out/jpg/terrain/w11.jpg
- out/jpg/terrain/w1.jpg
- out/jpg/terrain/w3.jpg
- out/jpg/terrain/w4.jpg
- out/jpg/terrain/s11h.jpg
- out/jpg/terrain/t_v7.jpg
- out/jpg/terrain/t_v8.jpg

## xiyanglou

### 做了什么

【先答用户的问题：Mac 换了无线网之后快了吗？】只快了一点，延迟和丢包仍然是瓶颈。实测结果：ssh 建连约 3.7 s；上传 4 MB 用时约 16 s（约 250 KB/s）；下载约 360 KB/s；ping 平均约 323 ms，5 个包丢了 1 个（丢包 20%）。原来文档里记的是约 200 KB/s，现在大约快了 25%–80%。单张远程渲染来回仍要约 30 s，整机全模块渲染约 33 s/张。

【西洋楼模块 r1 的工作】
1）材质：marble.js 新增 hanbaiyu（汉白玉）、hanbaiyuCarved（雕刻用汉白玉）、qingbaishi（青白石）三个预设，以及 tint 参数；原有预设没动，arch 模块照常可用。

2）构件库 src/xiyang/*：
- 移植了 geom、ao、orders（柱式）、acanthus（茛苕叶）。
- 新写了巴洛克石作：涡卷、贝壳、团花、花环、匾牌、瓶饰、栏杆瓶、壁柱、窗套、镶板、檐部线脚、栏杆（可沿坡度走）、台阶、带拱洞/壁龛的墙、多层立面生成器（可嵌五彩琉璃）。
- 中西合璧屋顶：庑殿顶（翘角、黄色剪边、鱼鳞瓦）、攒尖顶、盔顶；多边形亭子生成器。
- 几何造型树：圆锥、球、塔层、伞形、柱形、双球。
- 场地工具：铺装、水池池身、海棠形与菊花形池岸、按地形取场地标高。

3）已建成的建筑：
- 谐奇趣：主楼三层、鱼鳞瓦顶、前部平台和双向台阶、海棠池、两道弧形游廊、两座八角楼。
- 黄花阵：59×89 m，七圈迷宫墙，墙顶造型树，中央圆台上有八柱蓝穹顶亭，北厅、门楼和四座藤架。
- 海晏堂：西立面 11 开间宽 50.6 m，两层（托斯卡纳 + 科林斯），嵌五彩琉璃；巴洛克山花阁楼；左右对称的双跑弧形台阶；贝壳喷泉、叠石；十二生肖须弥座；瓶形喷泉和角上纪念碑。
- 大水法：石龛拱门内有七级跌水，顶上是巨大的 S 形涡卷和贝壳冠；方尖瓶墩；扇形（孔雀开屏）翼墙；菊花式椭圆池，中央叠石立鹿、十只猎犬环逐；两座十三层方塔喷泉，各带 32 根铜管；绣花花坛、伞形高造型树、背景绿篱墙。
- 观水法：三层宝座台，五扇石屏风浮雕甲胄、刀剑、圆盾，两侧石塔。
- 远瀛观：高台和栏杆；中央重檐顶，正面山花开大圆窗；葡萄藤缠绕的柱子；两侧方楼（攒尖顶、圆窗）；成行的圆锥造型树。
- 养雀笼：门楼和两翼。
- 方外观：两层小楼，楼前 Ω 形双弧台阶和圆池。
- 线法山：3.2 圈盘山道贴着地形走，山顶八角亭，东西两座三券门。
- 线法画：七对舞台侧幕式画墙。

4）layout.js 只改了 XIYANGLOU 条目里的三行，都是最小改动：
- huanghuazhen 的 size 改为 [59, 89]；
- haiyantang 的 fountain 改为池心实际位置 [1641, -540]；
- fangwaiguan 北移到 [1560, -600]，原位置正好挡在镜头 8 的视线上，移开后镜头 8 能完整拍到海晏堂西立面。

5）全模块预览渲染了镜头 6–10，没有页面错误或警告。
- 镜头 6（谐奇趣）、7（万花阵）、8（海晏堂）的构图与参考图大体相符。
- 镜头 9、10 的相机落在观水法石屏风背后，画面被屏风挡住，需要导演调相机，见 requests。

### 接口

engine.registry.xiyanglou[名称] = { bbox: {min, max}（世界坐标）, center, heading, triangles }。

各建筑都写入 engine.footprints.addRect(tag 'xiyanglou')；线法山例外，只写 addCircle 山顶 r=5。

插槽写入 engine.slots.jet / pool / zodiac / deer / hound（数组），格式：
- jet {pos, dir, height, kind: vertical|arc|spray|tier, pool}
- pool {name, outline: [[x, z]…], level}
- zodiac {pos, facing(度，0=北，顺时针), size, index 0..11}，南侧放偶数号、北侧放奇数号，都从池前（西）排向楼。
- deer / hound {pos, facing, size}

测试入口：?test=xiyanglou&params=part=xieqiqu|maze|haiyantang|dashuifa|guanshuifa|yuanyingguan|yangquelong|fangwaiguan|xianfahua

marble.js 新增预设：hanbaiyu、hanbaiyuCarved、qingbaishi（都带 tint）。

### 构建耗时

全世界构建中 xiyanglou 用时：preview 350 ms，high 547 ms（远程实测）。各建筑本地单独构建（detail=1）：谐奇趣、海晏堂约 0.3 s 以内，大水法 138 ms，远瀛观 194 ms，线法山 720 ms（采样地形）。

### 三角形

preview 3.37 M，high 6.51 M。其中 jet 257 个、pool 9 个、zodiac 12 个。

### 已知缺口

1）海晏堂只精做了西立面，另外三面是简化体块。十二生肖铜像、鹿和猎犬本模块只放了须弥座和叠石，像本身由雕塑或喷泉模块根据插槽放置。
2）线法画墙目前是素粉墙，没有透视画面纹理。方河只有 terrain 已挖出的水面，本模块还没做石砌驳岸。线法山门洞后面没有做穿堂的深色。
3）layout 的锚点间距与平面图有出入：黄花阵以东的建筑整体偏东约 115 m。我保留了 layout 原值，没有改动。
4）镜头 9、10：观水法（heading 0，屏风在 z≈-479）正好在相机与大水法之间，画面被石屏风挡住。
5）预览质量全模块共 3.37 M 三角形，high 质量 6.51 M。生肖池、菊花池、方塔池的水面和水柱由 fountains 模块负责，镜头 8 里已能看到喷泉。
6）arch-cn 的中式屋顶构件还没复用，西洋楼的琉璃瓦顶是自己写的 roof.js。

### 对其他模块/导演的请求

【导演】
1）镜头 9（大水法正面）请把相机移到观水法屏风北侧、宝座台前，例如 pos [1820, 6, -497]，target [1820, 9, -548]。原铜版画正是从观水法看大水法的视角。
2）镜头 10（远瀛观）的相机也被观水法屏风和大水法挡住了。建议放到大水法石龛与远瀛观高台之间的高处俯看，例如 pos [1820, 14, -556]，target [1820, 9, -590]；或者直接让 xiyanglou 暂时隐藏遮挡物。
3）镜头 6、8 的相机离建筑偏远，主体在画面里太小，建议拉近 20–30 m。
4）锚点间距与平面图的偏差（约 115 m），需要导演决定是否统一校正。

【fountains】
请从 engine.slots 读取以下插槽，每个插槽都是数组，每项带 tag='xiyanglou'，坐标已转换为世界坐标：
- jet：{pos, dir, height, kind, pool}
- pool：{name, outline, level}
- zodiac：{pos, facing, size, index}
- deer、hound：{pos, facing, size}
池子的水面网格由你方生成，按 pool.level 和 outline 铺即可，池底标高为 level - 0.13 左右。

【terrain】
heightfield 里黄花阵的平台尺寸还是 58×42，请改为 59×89（东西 × 南北）。另外请为方外观新位置 [1560, -600] 加一块平台。

### 渲染

- out/jpg/xiyanglou/shot6_cmp.jpg
- out/jpg/xiyanglou/shot7_cmp.jpg
- out/jpg/xiyanglou/shot8_cmp.jpg
- out/jpg/xiyanglou/shot9_cmp.jpg
- out/jpg/xiyanglou/shot10_cmp.jpg
- out/jpg/xiyanglou/shot6_high_cmp.jpg
- out/jpg/xiyanglou/dashuifa_v0.jpg
- out/jpg/xiyanglou/dashuifa_v1.jpg
- out/jpg/xiyanglou/yuanyingguan_v0.jpg
- out/jpg/xiyanglou/yuanyingguan_v1.jpg
- out/jpg/xiyanglou/guanshuifa_v0.jpg
- out/jpg/xiyanglou/yangquelong_v0.jpg
- out/jpg/xiyanglou/fangwaiguan_v0.jpg

## fuhai

### 做了什么

【先回答你的问题：Mac 换无线网后没有明显变快】实测上传 4 MB 用时 18.4 s，约 220 KB/s；下载 4 MB 用时 30.6 s，约 135 KB/s；往返延迟约 333–356 ms。和之前记录的约 200 KB/s 差不多，下载反而更慢。瓶颈多半在跨境链路或 SSH 隧道，跟本地无线网关系不大。

【福海模块本轮完成的工作】
1. 接入 arch-cn（它已标 READY）。
   - 新增适配层 src/sites/fuhai/arch.js：把福海原来的建筑参数对应到 arch-cn 的接口。
     - 普通殿堂用 ARCH.buildHall，对应开间、进深、柱高、屋顶类型（歇山、卷棚歇山、庑殿、盝顶等）、琉璃色（黄、绿、蓝、灰、紫、剪边）、斗栱、彩画、门窗、汉白玉或青石台基。
     - 攒尖亭（四角、六角、八角，单檐或重檐）用 ARCH.buildPavilion。
     - 平地游廊用 ARCH.buildCorridor。
   - arch-cn 还不支持两层楼阁，所以我把"下层盝顶（腰檐加平座）"和"上层整座殿堂"叠在一起，再加一圈红木平座栏杆，拼成楼。畅襟楼、琼华楼、方壶前台两侧的楼和两层楼廊都用这个办法。
   - 建造入口统一在 ctx.js 的 Site.hall 和 Site.gallery。它们调用 placeOnSite 登记占地和挂点，最后在 site.js 里按蓬岛、方壶、沿岸三个分区各做一次 mergeByMaterial。
   - 坡地上的建筑仍由我自己的虎皮石基座垫高（加了 onlyFoundation 模式）。
   - 沿岸景点和夹镜鸣琴用 lod 'far'、青石台基。
   - URL 带 fhTemp=1 可以退回到原来的临时建筑生成器；arch-cn 加载失败时也会自动退回。
2. 蓬岛瑶台
   - 大岛是圆角矩形，四周砌条石驳岸，外加一圈环形石带，岛内铺草地。
   - 院落为三进：宫门殿、正殿（7 间）、后殿；两侧厢房和抄手游廊；东侧是两层的畅襟楼；西侧是高台小院和亭子；南面有临水踏跺。
   - 西北的北岛玉宇：灰瓦殿堂、白粉墙、月洞门，靠曲桥与大岛相连。
   - 东边的瀛海仙山：六角重檐亭，靠平桥与大岛相连。
   - 修掉了驳岸压面石和环带之间的重叠闪烁。
3. 方壶胜境（对应 ref5）
   - 三级汉白玉台：前台在水中，中台和后台依次升高。
   - 前台向水中伸出三座亭台：中间是黄琉璃重檐方亭，带十字形平台；两侧是蓝琉璃重檐亭。三座都有桥和踏跺。
   - 主要建筑：前殿哕鸾殿（黄瓦绿剪边，带斗栱）；两层的琼华楼和东西配楼；后部蕊珠宫（庑殿顶）及其东西殿。
   - 西侧有单孔拱桥、爬山廊和亭子；东侧是红墙院落。
   - 中轴两侧依次布置汉白玉栏杆、水踏跺、甬路铺装。
4. 福海沿岸 7 处景点：平湖秋月、接秀山房、涵虚朗鉴、湖山在望、雷峰夕照、望瀛洲、澡身浴德，另有南出口的夹镜鸣琴（桥上建亭）。做法是沿岸边石台、殿、廊、墙、码头。
5. 挂点（engine.slots）
   - specimen_tree：植被模块已经读取，种出了院中的柳、松、柏、槐、桃。
   - lantern：kind 为 'stone'；殿前两侧由 lanterns 选项生成。
   - plaque：由 arch-cn 生成。
   - 另有 rock（peak / group / lump）、urn（ding / incense）、statue（crane / deer）、boat（pleasure / skiff / dragon）。
   - 驳岸都登记了 footprint，tag 为 'fuhai-revet'。
6. 新增测试视角 11（方壶西侧拱桥和爬山廊）、12（方壶前台近景）。已全世界构建并渲染镜头 4、5、11 的预览，以及镜头 5 的高质量版。页面日志里本模块没有 error 或 warning。

### 接口

engine.registry.fuhai = { islands, surfaceAt(x,z) → 台面高度或 null, sites:[{name, origin}], timing }
engine.registry.fuhaiArch：arch-cn 适配模块；为 null 表示正在用临时生成器。
engine.slots 中由本模块发布的挂点：
- specimen_tree：{pos(含 y), size = 树高, species 为 willow|pine|cypress|locust|peach}
- lantern：{kind 'stone'}
- plaque：由 arch-cn 生成
- rock：{kind 为 peak|group|lump}
- urn、statue、boat：见 requests 第 4 条
footprints：建筑由 placeOnSite 登记；驳岸为路径，tag 为 'fuhai-revet'。
测试命令：--test fuhai --params fh=world --view 0..12（fh=kit 是部件样例）。URL 参数 fhTemp=1 可强制使用临时建筑。

### 构建耗时

预览约 733 ms（蓬岛 111、方壶 438、沿岸 47）；高质量约 1264 ms（蓬岛 203、方壶 783、沿岸 95）。整个世界预览构建约 7.1 s。

### 三角形

预览约 229 万，高质量约 412 万，共 50 个网格（draw call）。

### 已知缺口

1. 镜头 4 现在的机位 [830,70,300] 离得太远，三岛在画面里很小，和 ref4 的构图差得多。改成视角 9 才能对上，需要导演定。
2. 方壶背后的土山还是太矮太平，ref5 里"背山面水"的感觉出不来。
3. 两层楼阁是用两座 arch-cn 殿堂叠出来的。平座栏杆是我自己做的，下层盝顶与上层柱脚的衔接比较粗糙，近看有些机械。
4. 西侧爬山廊直接用我的临时生成器，没有换成 arch-cn 的阶梯廊。拱桥两端与地形的衔接也偏生硬（见 b_v11）。
5. 沿岸景点用的是远景细节，近看较简单。
6. 构建耗时和三角形数明显上升：预览约 0.73 s、229 万三角形；高质量约 1.26 s、412 万三角形。其中大头是 arch-cn 的斗栱和瓦件。
7. 水面上能看到网格接缝，不是本模块的问题，见 requests 第 3 条。
8. 灯笼、匾额、鼎炉、仙鹤和鹿、船这些挂点都已发布，但目前还没有模块消费，画面里看不到。

### 对其他模块/导演的请求

1. 导演
   - 镜头 4 建议改为 pos [792,72,92]、target [826,2,-64]、fov 34，即测试视角 9。
   - 镜头 5 建议改为 pos [848,88,-222]、target [906,6,-446]、fov 42，即测试视角 10，构图接近 ref5。
2. 地形
   - 把方壶背后 (900,-548) 一带的土山加高到 18–22 m，再向两侧延展，好形成背山面水的格局。
   - 蓬岛各岛内部请一直压平到我的驳岸内侧，目前不同高度的地块会穿出草地。
   - 方壶的湾形现在就合适，不用改。
3. 水体
   - 请修水面的网格接缝。
   - 水生植物（荷叶、芦苇）请避开 footprints 里 tag 为 'fuhai-revet' 的驳岸和岛内区域；镜头 5 前景的芦苇也稍微稀一点。
4. 道具（如果有道具模块）
   - 请消费这些挂点：lantern（kind 为 'stone'）、plaque、urn（kind 为 ding 或 incense）、statue（kind 为 crane 或 deer）、boat（kind 为 pleasure、skiff 或 dragon）。
   - 每个挂点都带 pos、facing、size、tag、site 字段。
5. 叠石：请消费 rock 挂点，格式是 {pos, size, kind 为 peak|group|lump, facing}。
6. arch-cn
   - 希望增加楼阁（多层）参数，比如 stories:2，自带平座、腰檐和栏杆。有了它，我就能换掉现在的叠放拼法。
   - 希望 buildCorridor 的阶梯廊能直接接受分段高程。
7. 植被：specimen_tree 挂点已经能正常种树，不需要改动。

### 渲染

- out/jpg/fuhai/shot4.jpg
- out/jpg/fuhai/shot4_cmp.jpg
- out/jpg/fuhai/shot5.jpg
- out/jpg/fuhai/shot5_high.jpg
- out/jpg/fuhai/shot11.jpg
- out/jpg/fuhai/a_v9.jpg
- out/jpg/fuhai/a_v10.jpg
- out/jpg/fuhai/a_v4.jpg
- out/jpg/fuhai/a_v3.jpg
- out/jpg/fuhai/b_v2.jpg
- out/jpg/fuhai/b_v12.jpg
- out/jpg/fuhai/b_v11.jpg

## jiuzhou

### 做了什么

【先回答用户的问题：Mac 换了无线网之后并没有变快】开工前我实测了到渲染节点 hfyan@100.75.220.69 的链路。用 scp 传 4 MB：上传 23.8 s，约 170 KB/s；下载 17 s，约 235 KB/s。ping 往返平均约 326 ms，5 个包丢了 1 个（丢包 20%）。和 CONTRACT 写的原值（约 200 KB/s、往返 330 ms）基本一样，丢包反而偏高。地址是 Tailscale 网段，瓶颈可能在中继或这一端，不一定在 Mac 的 Wi-Fi，可以查一下 Tailscale 是否走了 DERP 中继。

【jiuzhou 第 1 轮结果】中轴与后湖九岛已全部建成：10 处景区、81 座建筑，全世界 preview 渲染下镜头 1、2、3 都正常，页面日志里没有本模块的报错或警告。

1) 构建方式
- src/arch-cn 的 READY 出现前，我先写了一套临时构件：几何累加器、程序材质、屋顶生成器（庑殿、歇山、硬山、悬山、攒尖、卷棚，带举架和翼角起翘）、殿堂、亭、楼阁、游廊、院墙、门、栏杆、台基踏跺、铺装、石拱桥和平桥。
- READY 出现后，殿堂、亭、游廊、院墙、垂花门和单孔石拱桥已改用 arch-cn（buildHall 等），每个景区按材质合并，共 66 个网格。
- 离镜头 1–3 机位都超过 420 m 的建筑自动改用 arch-cn 的远景 LOD（lod 'far'）。
- 两层楼阁的下层（敞廊、平座、白栏杆）、上下天光曲桥（木柱桥墩、朱红栏杆、桥亭石台）、坦坦荡荡金鱼池、牡丹台、铺装和码头仍用自己的临时构件，因为 arch-cn 没有这几类。

2) 各景区内容
- 正大光明（锚点 0,470）：七开间歇山、五踩斗拱，三出陛、汉白玉栏杆。殿前月台有香炉、铜鹤挂点，院中古松挂点 4 个，中轴有条石甬路。两山接游廊。出入贤良门为五开间门殿，两侧朝房，四周虎皮石墙。门前院有东西配房。大宫门为五开间、斗拱、红墙黄瓦，门外有东西朝房。西侧有值房小院，东侧有勤政亲贤院落（勤政殿、芳碧丛、保合太和、富春楼，游廊相连）。金水河：地形挖了水道才会自动架桥。
- 九州清晏（0,177.5）：中轴三进（圆明园殿、奉三无私殿、九州清晏殿）配抄手游廊。南临前湖有码头月台，北临后湖有平台、栏杆和下水踏跺。东路是 2×3 个四合院（天地一家春），西路有乐安和、清晖阁（楼）、怡情悦性和临水亭。
- 上下天光：自动找岸线定位。两层临水楼阁（绿柱、白色平座栏杆、歇山顶），前出石砌水上月台和下水踏跺。左右两条曲桥沿凸岸折行，左端方亭、右端六角亭，两端回岸。右岸有小轩（只在干地上建），后面山坡上有一座小院落。
- 八岛各有特色：
  - 镂月开云：纪恩堂用黄琉璃绿剪边，带斗拱；殿前三层牡丹台。
  - 天然图画：朗吟阁、竹薖楼两座楼面朝西临湖，另有五福堂和竹丛挂点。
  - 碧桐书院：三进围合，带梧桐挂点。
  - 慈云普护：前殿、欢喜佛场、龙王殿，加一座三层六角自鸣钟楼。
  - 杏花春馆：村舍、井亭、菜畦、矮石墙、杏林挂点。
  - 坦坦荡荡：石砌金鱼池、池中知鱼亭、素心堂、光风霁月和两侧游廊。
  - 茹古涵今：方院，韶景轩、茂育斋（楼）和回廊。
  - 各岛院落中心是自适应定位的：用 2 m 栅格求真实的离水距离，选离水最远的点，地形改岸线后也能落在岛上。
- 岛间桥：在相邻岛之间自动找水道。宽度 24 m 以下架 arch-cn 单孔石拱桥，更宽的架平桥，最多跨 32 m。目前共 9 座。上下天光两侧的连通由曲桥承担。

3) 占地与挂点
- engine.footprints 已登记建筑、院落铺装、甬路、墙、廊、桥、码头和水池。
- engine.slots 已推送：plaque 约 41 个；specimen_tree 43 个（带 species：pine/wutong/bamboo/apricot/willow/crabapple/magnolia）；lantern、lion、urn（tag 分别为 tripod/crane/censer）、rock（taihu/yellowstone）、planter（peony/vegetable_bed）。
- 只有主殿和宫门发布了石狮、香炉位，避免每座房子都要求石狮。

4) 改动的共享文件 layout.js
只改了 NINE_ISLANDS 的方位角：慈云普护 20→29、碧桐书院 55→58、杏花春馆 320→329。原来上下天光岛被挤得只剩约 55 m 宽，后院跨到水道里；改后各岛间距更均匀。

5) 验证
- 本地用 node 跑过全部景区构建，检查过无 NaN，并画了占地与水面的叠加图，确认建筑不落水。
- 远程渲染过模块测试场景、6 个近景机位（--test jiuzhou --params world=1 --view 0..5）和全世界镜头 1–3。

### 接口

- 模块：export build(engine) / test(engine)。test 带 ?world=1 时会构建真实地形、水面和本模块，返回 6 个近景机位（--test jiuzhou --params world=1 --view 0..5），可选 extra= 追加其他模块。
- engine.registry.jiuzhou = { sites: { 景区名: { origin, heading, level } }, bridges: 桥数 }
- engine.registry.jiuzhouPonds = [{ center, half, rotY, y, site }]（坦坦荡荡金鱼池）
- engine.slots 推送的键：plaque {text, building}、specimen_tree {species}、lantern、lion、urn {tag}、rock {tag}、planter {tag, species}，都带 site 字段，pos 为世界坐标，facing 为罗盘角。
- engine.footprints 的 tag 取值：arch-cn 建筑名、building、paving、path、corridor、wall、gate、bridge、pier、pond。
- 可复用的临时构件 src/sites/jiuzhou/arch.js（hall/pavilion/tower/corridor/wall/gate/railing/pave/archBridge/flatBridge）和 roof.js（roof）只供本模块使用；建议其他模块用 arch-cn。

### 构建耗时

preview：本模块 ~790–840 ms（2.26 M 三角形）；high：~1280 ms（4.44 M 三角形）。全世界 preview 总构建 ~7.1 s（地形 4 s）。

### 三角形

preview 2.26 M / high 4.44 M（本模块），66 个网格（按景区×材质合并）。

### 已知缺口

1) 镜头 1–3 的机位离主体太远，主殿和楼阁在画面里偏小，和 ref1/2/3 的构图差距明显。这需要导演按参考图反求相机，本模块按 layout 锚点摆放。
2) 金水河（出入贤良门前，局部 z≈+90，世界约 (0,560)）目前没有水道，所以 ref1 下方的弯曲河道、红栏杆和石桥暂时没有出现。代码在有水时会自动架桥，河道两岸的栏杆还没做。
3) 两层楼阁（上下天光、清晖阁、朗吟阁、竹薖楼、茂育斋）的下层仍用临时构件，材质与 arch-cn 的上层略有差异；自鸣钟楼整体是临时构件。
4) 曲桥栏杆是贴图面板，远看偏粉红、实感不足，ref3 是镂空的彩色花栏。
5) 坦坦荡荡金鱼池因为地形不能下挖，水面只略高于地坪（像满池），池壁内深度看不到。
6) 大院落地面（正大光明殿前院、宫门前院）是三合土色块，仍显得空，要靠 flora/props（灯、狮、鹤、树）来补。
7) 上下天光岛是两条水道之间的窄岛，后院只能做成约 40 m 宽的小院。
8) 我在 jiuzhou.js 里加了 world=1 的测试入口（只构建地形、水面和本模块，再用 6 个近景机位检查），其他模块不受影响。
9) 耗时（远程 M4 Max，构建计时含 arch-cn 生成与合并）：preview 构建约 800 ms，本模块 2.26 M 三角形、66 个网格；high 构建约 1.3 s，4.44 M 三角形。全世界 preview 镜头 1 共 2226 个 draw call。

### 对其他模块/导演的请求

- 给 terrain：①在出入贤良门前开挖一条东西向的金水河：世界约 x −60…60、z≈556–562，宽 6–8 m，可略带弯，两端接入园内水系。②上下天光岛（6 号）在湖岸处只有约 55 m 宽，希望把岛向湖心方向加宽，或把 5、7 号岛向两侧让一些（我已把 layout 中 5、7、4 号岛的方位角改为 29/329/58）。③坦坦荡荡岛（6.0, -0.0 附近的 8 号岛，院落中心约 (-184,-11)）如能在院内挖一个约 26×18 m、深 1 m 的方池，我可以把池水降到池壁以下，做出真实的池子；位置可读 engine.registry.jiuzhouPonds。
- 给 vegetation：engine.slots.specimen_tree 有 43 个点位，species 字段为 pine / wutong / bamboo / apricot / willow / crabapple / magnolia，请按种类种树。院落、铺装、墙、廊、桥都已登记占地，空地上可以正常散布树木。上下天光后山和正大光明殿后的寿山需要较密的油松林。
- 给 props：engine.slots 里有 plaque（含 text 与 building 字段）、lion、urn（tag 为 tripod / crane / censer）、lantern（stone_lantern）、rock（taihu / yellowstone，rockery 也可以用）、planter（peony / vegetable_bed，flora 也可以用）。
- 给 arch-cn：希望增加两层楼阁 buildTower（下层敞廊 + 平座栏杆 + 上层殿堂），以及可单独用的镂空彩色木栏杆（曲桥用），之后我把临时构件全部替换。buildCorridor 希望支持单侧实墙（廊的一侧靠院墙）。
- 给导演：镜头 1–3 可以拉近。主殿世界坐标：正大光明 (0,470)，九州清晏殿约 (0,146)，上下天光楼阁约 (0,−118)，曲桥大致横跨 x −70…70、z −110…−90。另外 layout.js 我只改了 NINE_ISLANDS 的三个方位角，请知悉。

### 渲染

- out/jpg/jiuzhou/full1.jpg
- out/jpg/jiuzhou/full2.jpg
- out/jpg/jiuzhou/full3.jpg
- out/jpg/jiuzhou/high2.jpg
- out/jpg/jiuzhou/w0.jpg
- out/jpg/jiuzhou/w1.jpg
- out/jpg/jiuzhou/w2.jpg
- out/jpg/jiuzhou/w3.jpg
- out/jpg/jiuzhou/w4.jpg
- out/jpg/jiuzhou/w5.jpg
- out/jpg/jiuzhou/test_v0.jpg

## arch (chinese-arch)

### 做了什么

【先回答用户的网络问题】换了无线网之后，Mac 渲染链路没有明显变快。实测结果：上行约 230 KB/s（2 MB 用 9 s），下行约 160 KB/s（2 MB 用 13 s），ping 往返时延约 310 ms（246–340 ms）。这和之前记录的约 200 KB/s、330 ms 基本一样，瓶颈应该不在 Mac 这边的 wifi，而在公网或隧道这一段。

【arch 模块】src/arch-cn/ 已做成一个可复用的中式木构库，API.md 和 READY 早已发布，福海（sites/fuhai/arch.js）已经接入使用。

- **屋顶 roof.js**
  - 支持的形制：歇山、庑殿、卷棚歇山、硬山、悬山（含卷棚变体）、盝顶、攒尖（方/六角/八角/圆）、重檐 skirt。
  - 举架用参数化曲线；翼角起翘、冲出平滑过渡。
  - 瓦作：筒瓦和板瓦有实体，勾头、滴水、剪边、望板、飞椽和檐椽（含角部扇形椽）齐全。
  - 脊饰：正脊配吻兽，垂脊配垂兽，戗脊做了尖收，仙人走兽本轮改成圆雕小兽。另有角梁、套兽、博脊、围脊、宝顶、山花和博缝板。
- **殿堂 buildHall**
  - 柱网可配开间半列表；可加前后廊；重檐用外圈回廊加内圈金柱。
  - 斗拱分三踩、五踩、七踩，按攒距排列，含角科。
  - 梁枋彩画有和玺、旋子、苏式三种；另有雀替、槛框、槅扇（8 种棂心）、槛墙，门扇随机半开，还有门簪、匾额，台基带汉白玉栏板望柱和踏跺。
  - 本轮新增 `storeys: 2` 两层楼阁：下层、腰檐、平坐栏杆、上层。
- **其他构件**
  - 亭：本轮修正圆亭为 16 面屋顶、8 根柱。
  - 游廊、墙（月洞门、漏窗）、垂花门、宫门（门钉、铺首）、牌楼。
  - 桥：单孔/三孔石拱桥、平桥、曲桥。
  - 甬路。
- **材质**：glazed、painted、lacquer、brick 四个材质族，都用世界空间程序纹理。
- **本轮改进**
  - 苏式包袱的位置和尺寸。
  - 和玺金龙加了龙鳞、背鳍、爪、龙头、火焰珠和金云。
  - 匾额字改为程序笔画伪书法。
  - 冰裂纹加密。
  - 卷棚垂脊的朝向修正。
  - 走兽改为圆雕。
- **性能**：rng 让每座建筑有差异；`lod: 'far'` 约降到 1/4 三角形；`mergeByMaterial` 能把整个院落合成十来个 draw call。
- **测试**
  - 第一组（view 0–6）：七开间歇山殿、卷棚歇山殿、游廊、垂花门、重檐八角亭、方亭、三孔拱桥、曲桥、牌楼、宫墙、月洞门，包含近景和远景。
  - 第二组（`--params set=2`，view 0–4）：重檐庑殿、硬山、卷棚硬山、悬山、盝顶、宫门、六角亭、圆亭、两层楼阁、远景 LOD。
  - 两组都没有页面报错或警告。
- **全模块检查**：preview 质量下渲染了世界镜头 1、2、5，无报错。fuhai 通过本库构建耗时约 750 ms，共 2.29 M 三角形、50 个网格。

### 接口

- **引入方式**：`import * as ARCH from '../arch-cn/index.js'`。
- **建筑生成函数**
  - `buildHall(o)`：bays、depth、columnHeight、porch、roof、tiers、storeys(新增)、tiles、dougong、painting、platform、doors、doors2、lattice、beasts、rng、detail、lod。
  - `buildPavilion(o)`、`buildCorridor(points, o)`、`buildWall(points, o)`。
  - `buildGate({type: chuihua|gongmen|yuedong})`、`buildPaifang(o)`（`braces` 可选）。
  - `buildBridge({type: arch1|arch3|flat|zigzag})`：通过 `userData.deckY(x)` 取桥面高度。
  - `buildPavingPath(points, o)`。
- **放置与合并**
  - `placeOnSite(engine, group, [x,y,z], heading=180)`：登记 footprints（addRect/addCircle/addPath），并把 slots 发布到 engine.slots。
  - `mergeByMaterial(groups, {name})`：按材质合并。
- **底层工具**：buildRoof、Kit、materialFor、MeshBuilder、platform、balustrade、column、paintedBeam、dougongGeometry。
- **userData 字段**：footprint、height、eaveY、ridgeY、triangles、kind、slots（plaque/lion/urn/lantern）。
- **坐标约定**：局部坐标中正面朝 +Z；heading 180 表示朝南。
- **材质族**：tileMaterial/tileSpec、paintedMaterial/atlasRect、lacquerMaterial、brickMaterial。
- 完整说明见 src/arch-cn/API.md。

### 构建耗时

都是 preview 质量下的数字：
- 测试第一组约 130 ms（0.25 M 三角形，合并后 16 个 mesh）。
- 测试第二组约 160–180 ms（0.45 M 三角形，14 个 mesh）。
- 单座七开间斗拱殿约 100–160 ms。

全世界 preview 渲染中，fuhai 通过本库构建约 750 ms。high 质量没有单独计时，按 detail 缩放估计约为 1.5–2 倍。

### 三角形

以下为 preview 质量：
- 七开间重檐或斗拱殿约 15.6 万三角形，重檐庑殿七踩约 16.6 万。
- 重檐八角亭约 7.1 万，方亭约 2.4 万，卷棚小殿约 4 万。
- 游廊每 10 m 约 1 万。
- `lod: 'far'` 时约降到 1/4。

### 已知缺口

- **游廊转角**：两段屋面搭接处仍较粗糙，缺转角攒尖或正式搭交。
- **曲桥**：石栏杆偏粗笨。
- **斗拱尺度**：大殿上的斗拱读起来偏小（dk 被限制在 0.11）。
- **卷棚歇山小殿（v6）**：山面角部的角梁和博缝仍略有外露。
- **山花图案**：金色绶带图案较简单。
- **彩画细节**：苏式包袱内的山水和旋子花心，近看仍是简化画法。
- **两层楼阁（新功能）**：平坐栏板是贴图板，上层没有室内。
- **走兽**：只是旋转体组合的抽象圆雕，不是具体动物造型。
- **high 质量**：没有单独做 high 质量的计时和渲染验证。
- **本地 node_modules 消失**：本地 node_modules 不见了（不是我删的），导致本地 Node 冒烟测试无法运行，本轮全部改在远端渲染验证。

### 对其他模块/导演的请求

- **jiuzhou**：目前仍用临时的 src/sites/jiuzhou/arch.js 和 materials.js。建议改用 arch-cn，流程为 `placeOnSite` → `mergeByMaterial`，远处建筑用 `lod: 'far'`、`detail: 0.4`。
- **fuhai**：sites/fuhai/arch.js 里两层楼阁现在是用"下层盝顶 + 上层殿"拼出来的。现在可以直接用 `buildHall({storeys: 2, ...})`，可选参数 upperHeight、doors2。
- **导演 / 环境**：yb 本地的 node_modules 不见了，请确认是否有人清理过；如需要，请恢复（npm install）。我没有动它。
- **用户提醒**：换 wifi 后 Mac 链路没有变快，上行约 230 KB/s、下行约 160 KB/s、往返时延约 310 ms。如需提速，应排查公网或隧道链路（例如改用 Tailscale 直连），而不是 Mac 这边的 wifi。

### 渲染

- out/jpg/arch/t_v0.jpg
- out/jpg/arch/t_v1.jpg
- out/jpg/arch/t_v2.jpg
- out/jpg/arch/t_v3.jpg
- out/jpg/arch/t_v4.jpg
- out/jpg/arch/t_v5.jpg
- out/jpg/arch/t_v6.jpg
- out/jpg/arch/s2_v0.jpg
- out/jpg/arch/s2_v1.jpg
- out/jpg/arch/s2_v2.jpg
- out/jpg/arch/s2_v3.jpg
- out/jpg/arch/s2_v4.jpg
- out/jpg/arch/atlas.jpg
- out/jpg/arch/shot1.jpg
- out/jpg/arch/shot2.jpg
- out/jpg/arch/shot5.jpg

## fountains

### 做了什么

【关于换 wifi 后 Mac 是否变快】实测：Tailscale 已直连（不走 DERP 中继），RTT 约 326 ms；上行约 290 KB/s（4 MB 用时 14.2 s），下行约 250 KB/s（4 MB 用时 16.7 s）；每次 SSH 往返 4–9 s。只比原先的约 200 KB/s、330 ms 略快一点，延迟基本没变。

【模块工作】
1. 十二生肖兽首铜像（src/sculpt/zodiac.js，v4）：用 SDF 雕刻 + 网格化，每尊是写实兽首（各有耳、角、鬃毛、鳞、羽、毛发纹理和喷水口）配袖手坐姿长袍人身（交领、腰带、结、袖口、云头鞋）。
   - 每个顶点烘焙 aux（凹处遮蔽 + 棱边），由 metal.js 的青铜材质读取：兽首色亮，袍身色暗。
   - 已在 Mac 上烘焙 LOD1 和 LOD0（generated/zodiac-*-l{0,1}-v4-head/-body），12 尊 LOD0 合计约 26 s。
2. 大水法“猎犬逐鹿”铜像（src/sculpt/animals.js）：警觉回首的鹿（三叉角、斑点、抬起右前腿），以及 3 种姿态的张嘴猎犬（带项圈，悬空的姿态加底座）。犬口的水柱瞄准鹿胸，撞到鹿身即截断并溅起水花。铜色带铜绿。LOD0/LOD1 均已烘焙。
3. 水柱（src/fountain/jets.js）：按弹道求解，落点取池面高度；水柱是透明管，越往上越破碎、有条纹和空洞，细于 1 像素时自动加宽并降低不透明度。每种 jet.kind 形态不同：
   - vertical：直柱 + 毛糙外鞘，顶端散开成冠
   - tier：碗中涌水，并沿碗沿垂下钟形水帘
   - spray：9 股子水柱
   - arc：单股抛物线
4. 水花粒子（src/fountain/spray.js，参照 athenaion mist.js 移植）：5 种粒子，即水滴拖影、溅起的水花团、薄雾、溅落水滴、池面白沫环，带 Henyey-Greenstein 前向散射和大气效果。
   - 本轮修复了“拖影、溅落水滴、白沫三种粒子完全不显示”：原因是面片绕序是反的，被背面剔除掉了。顶点着色器改为无分支写法，材质改为双面。
   - 另加了 ?sprayDebug=1，可按粒子种类着纯色排查。
5. 池面（src/fountain/pool.js）：按 outline 三角化，微风细纹叠加最多 48 个落水点的同心涟漪，噪声用局部坐标（避免世界坐标下精度不足）；天空反射按 1/skyEnvScale 补偿。
6. src/modules/fountains.js：读取 engine.slots 中的 zodiac/jet/deer/hound/pool，槽位缺失时静默跳过。
   - 生肖附近的 jet 自动对准真实兽口；没有 jet 的生肖、鹿、犬自动补水柱。
   - LOD 按镜头距离选择。
   - test() 共 7 个视角：0 十二尊一排、1/4 兽首近景、2 喷泉组、3 鹿犬组、5 竖直水柱近景、6 tier 近景。
   - 构建时间打印在 [fountains] 日志里。
   - 全世界构建结果：12 生肖、11 鹿犬、258 股水、约 8.2 万粒子、1624k 三角形、约 105 ms（已烘焙，preview 质量）。所有渲染均无 error/warn。

### 接口

import { buildFountains, slotsByTag, exampleSlots } from 'src/modules/fountains.js'
- 槽位：engine.slots 中的 zodiac{pos,facing,size,index} / jet{pos,dir,h,kind:'vertical'|'tier'|'spray'|'arc',pool,speed?,radius?,rim?,hit?} / deer / hound{pose} / pool{name,outline,level}
- 写入 registry.fountains
- URL 参数：lod=0|1 强制指定 LOD；sprayDebug=1 按粒子种类着纯色

### 构建耗时

preview 全世界构建约 103–105 ms（已烘焙）；test 视角 LOD0 约 200 ms。Mac 烘焙：LOD1 全部 15 s，LOD0 分两批并行，共 35 s。

### 三角形

全世界 preview 约 1624k（LOD1 为主）；近景 LOD0 test 约 5558k

### 已知缺口

1. 十二尊共用同一个袍身，未按序号区分；腰带结处有小孔洞；袖口和袍褶在近景下偏圆钝。
2. 兽首仍偏卡通：兔眼过大、虎颊偏鼓、马口鼻和猪/狗耳偏扁；毛发纹理在近景下有些碎。
3. 水花团（puff）近看仍像圆团，竖直水柱顶冠的散开不够自然。
4. shot 8 远景里海晏堂前的生肖池几乎看不到（太远、太小）；shot 9 的镜头被墙面挡住，看不到喷泉。shot 6 和 shot 10 本轮没有专门渲染。
5. 高质量（high）下的构建耗时和三角形数没有单独测：LOD0 近景测试时约 5.5M 三角形、约 200 ms。
6. 本轮没在 Mac 上重跑 LOD0 的 test 视角 0、4。

### 对其他模块/导演的请求

给 xiyanglou：
1. tier 类型的 jet 请提供碗沿半径字段（rim 或 lip）。目前用 slot.radius 兜底，容易和喷嘴半径混用。
2. 生肖口部的 jet 不必精确：1 m 以内会自动对准真实兽口；不提供 jet 时也会自动补出射向池心的水柱。
3. 大水法的鹿、犬、池槽位现已能读到（11 只鹿犬），请确认 pool.level 与池壁顶的高度一致。

给导演：
- 镜头 9 的机位被墙挡住，需要调整，否则看不到喷泉。
- generated/ 下的 zodiac v4 和 animal v2 的 LOD0/LOD1 都已在 Mac 上烘焙。换机器需要重新跑：node tools/bake.mjs fountains（FOUNTAINS_LOD=0|1）。

### 渲染

- out/jpg/fountains/t_v1.jpg
- out/jpg/fountains/t_v3.jpg
- out/jpg/fountains/t_v5.jpg
- out/jpg/fountains/t_v6.jpg
- out/jpg/fountains/shot8.jpg
- out/jpg/fountains/shot9.jpg
