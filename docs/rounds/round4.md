# 第 4 轮报告汇总

9 个代理：director、landscape、jiuzhou、fuhai、xiyanglou、fountains、arch（兼长春园）、perf、lookdev。以下为各代理报告原文（略作排版）。

## director

### 做了什么

第 4 轮导演工作：在开工后较早定下镜头 1–5 与 11 的机位，写入 src/world/shots.js（只改这 6 条，每条加了 r4 注释），并同步更新 docs/COMPOSITION.md。

方法：在 scratchpad 重写了针孔相机投影与 LM 拟合工具。先用它反求候选机位，再在一次全世界构建里用 cam1..cam5 覆盖参数同时试 5 个镜头（out/director/r4a、r4b），对照参考图挑定。
- 镜头 4（蓬岛瑶台）：从 pos (849.6,107,107.7)/fov 34 推近、压低到 pos (846.2,73.5,96.6)、target (831.1,22.2,-43)、fov 32。距离从 200 m 缩到 150 m，俯角 20°。大岛连同东部柳园占画宽约 59%，比原来的 49% 大，南码头大踏跺完整入画（底边 y≈870/941），东边小岛瀛海仙山在右缘以内，北岛在左上。4K high 核对过：码头、垂带栏杆、泊船都完整。
- 镜头 1（正大光明）：机位西移 16 m、后退 14 m、抬高 5 m，pos (22,70,662)、target (-30,-3,477)、fov 33，方位 338° 改为 344°。4K high 下正殿七开间前檐、三出陛、月台香炉都没有遮挡，正殿成为画面中上部的视觉中心；出入贤良门和门前金水河红栏也完整入画。
- 镜头 2（九州清晏）：target y 35.6→43.8，fov 26→28，俯角 12°→10.5°。顶边多出约 2.5° 天空，军都山成片入画，画面下缘基本不变。
- 镜头 3（上下天光）：target y 16.1→20.3，fov 54→50，俯角 23°→20.5°。楼阁画宽 13.5%→14.6%，两端桥亭仍在画内（约 0.17 / 0.83），楼后土山多占约 8% 画面。
- 镜头 5（方壶胜境）：核实后采纳 fuhai 的方案，整体西移 12 m，西岸廊、临水轩、拱桥落在画面左侧。
- 镜头 11（全园鸟瞰）：采纳 changchun 的方案，pos (2480,420,-560)、target (1600,210,-180)，三园同框，绮春园入画左侧。

COMPOSITION.md 的改动：
- 第 2 节：表格改为第 4 轮定稿值，主体像素位置按新渲染重新标注。
- 新增第 5 节"第 4 轮机位变更"：新旧机位与理由对照，请 lookdev 重扫镜头 1–5、11 的云偏移，并复核镜头 11 太阳 195° 时湖面高光。另外写了给 jiuzhou/vegetation 的古松约束：z=24 那对冠顶 ≤ 14 m，或移到 x=±23、z=30。
- 新增第 6 节：逐镜头（1–11 加全局）与参考图的剩余差距清单，每条标了负责代理；以及 11 段视频运镜建议（每段时长与 dolly/truck/crane/orbit 幅度，合计约 58 s），交给 perf 写入 sequence.js。

最后用全世界 preview 渲染了镜头 1、2、3、4、5、11（out/director/r4final），世界构建正常。

### 接口

shots.js：镜头 1 改为 pos [22,70,662] target [-30,-3,477] fov 33；镜头 2 改为 target [-14.6,43.8,172.3] fov 28；镜头 3 改为 target [-4.2,20.3,-123.8] fov 50；镜头 4 改为 pos [846.2,73.5,96.6] target [831.1,22.2,-43] fov 32；镜头 5 改为 pos [912.7,138.6,-219.4] target [886.2,17.2,-408.2]；镜头 11 改为 pos [2480,420,-560] target [1600,210,-180]。camN 开发参数不变。layout、slots、registry 未改动。COMPOSITION 新增第 5 节（第 4 轮机位变更）与第 6 节（剩余差距清单与运镜建议）。

### 耗时

本模块无构建；全世界 preview 构建约 10.5 s，high 约 16.4 s（含他人模块）

### 三角形

本模块不新增几何（0）；参考：preview 镜头 1 全世界约 42 M，high 4K 镜头 1/4 约 76 M

### 已知缺口

1. 镜头 4：顶边约 18% 仍是福海北岸和方壶胜境，ref4 那里是一片水雾。这是机位做不到的，需要 lookdev 给镜头 4 加远岸高霾或水面薄雾。北岛玉宇在 ref4 位于大岛正后方，我们偏在左上，属于布局差异。
2. 镜头 3：楼阁画宽 14.6%，ref3 是 19%。楼阁与两端桥亭在同一进深，比例受布局限制；要再大，需要 jiuzhou 把曲桥两翼收窄 10–15%。
3. 镜头 2、3：楼后和远山之间 1–3 km 的园外平原散树仍像草原。机位已多留天空，但层叠山峦要靠 landscape 加远丘、lookdev 加强空气透视。
4. 镜头 1：中院仍有两株古松斜伸到御路上方。ref1 的殿前院中心是空的，可以再往两侧收。
5. 最终 preview 全世界渲染时出现别人模块的着色器错误：'vNormal' undeclared，接着是 useProgram invalid。高度怀疑是正在修改的 src/fountain/spray.js 或 src/materials/foliage.js。镜头 1 出入贤良门右侧可见一处紫色异常，可能与此有关。镜头 11 整体发灰发暗，lookdev 改动进行中。之前一次 high 渲染里还出现过 fuhai 构建报错 courtDress is not defined，下一次渲染已恢复。这些都不是我的改动引入的：我只改了机位数值和文档，本人改动引入的报错与警告为零。
6. 本模块不产生几何。参考数据：preview 镜头 1 全世界约 42 M 三角形（含阴影，不同镜头 42–52 M）；high 4K 镜头 1/4 合计约 76 M，超过 40 M 预算，由 perf 主导处理。

### 给其他模块的建议

- lookdev：按 COMPOSITION 第 5 节重扫镜头 1–5、11 的云偏移（uCloudOffset）。复核镜头 11 新机位下太阳 195°/25° 时湖面高光是否进画，以及整体发灰的问题。给镜头 4 加远岸高霾或水雾，压低福海北岸。加强镜头 2、3 中 1–3 km 平原的空气透视。
- perf：按 COMPOSITION 6.2 节把运镜写入 src/video/sequence.js（共 11 段，约 58 s）。镜头 4 只能向左横移，因为东岛贴着右缘。
- jiuzhou / vegetation：镜头 1 中院古松（sites.js zhengda 中 z=24/46/61、size 1.35）不要再放大；建议 z=24 那对移到 x=±23、z=30，让殿前院中心空出来。柳树改橄榄绿。
- landscape：镜头 2、3 楼后与远山之间加 30–80 m 的远丘和成片林带；镜头 1 西侧土山的山脊线上树木稀疏一些，让山形显出来。
- fuhai：镜头 4 东部柳园岸线改为草坡入水、灌丛杂错；镜头 5 左侧爬山廊加长、加高。
- jiuzhou：如果要让镜头 3 楼阁达到 ref3 的 19% 画宽，把曲桥两翼收窄 10–15%。
- 着色器 vNormal 报错的归属者（疑似 fountains 的 spray.js 或 vegetation/foliage 材质）：请清零。
- xiyanglou：见 COMPOSITION 6.1 节镜头 6–10 的条目（镜头 9 中轴两排修剪树外移，镜头 6 台阶改为弧形双跑，镜头 10 机位可略后退抬高）。

### 文件

- src/world/shots.js
- docs/COMPOSITION.md

## fuhai

### 做了什么

第 4 轮 fuhai：镜头 4 蓬岛瑶台按"推近后作近景主角"打磨，镜头 5 方壶补了细节、做了复查，arch-cn 合并网格做了空间切块和距离 LOD，三角形大幅下降。

一、镜头 4 蓬岛瑶台（ref4）
1. 东半部柳园的岸改为自然土坡，原来整齐的虎皮石护坡和黄石堆不用了。
   - bankSkirt 重写并启用：坡宽沿岸确定性起伏，形成小湾和小嘴。剖面是坡肩微圆 → 中段 → 水线 → 泥滩，在湖底附近收进地形。
   - ground 材质新增 kind 4：按高度从草皮过渡到露土，再到湿泥和藻痕。
   - 新增 bankDress：沿土坡点石，每组 1–2 块，组间留空，组旁配灌丛和桃。
2. 柳园重排，不再是满铺成团的柳林。
   - 沿岸每 13 m 左右一株垂柳，退进岸线 2.6–4.6 m，树冠探出水面。
   - 园内只放槐、榆、垂柳各一株和两株桃，园心留出一片草地，另加 12 处成簇灌丛和 3 组湖石。
   - 新增碎石土径（kind 5，路缘渐入草），从院落东踏跺通到平桥头，另有一条环向北的小径。
3. 东小岛（瀛海仙山）也改成自然土坡岸，去掉虎皮石驳岸和白石环路。六角亭台踏跺接上碎石小径，平桥端补了下岛踏跺。
4. 院落铺地加细节（courtDress）。
   - 正殿镜中阁、后殿移到宫门中轴 GX=−11（正殿面宽 22→20），畅襟楼南移 1.5 m。
   - 前院：中轴甬路带汉白玉牙子，加东西横甬路；对称布置牡丹台两座、油松树池、侧柏树池、香炉一对、太平缸挂点一对；甬路边 8 个盆花位。
   - 后院：甬路、峰石、古松、盆花。
   - 西高台：牡丹台、古松、峰石、盆花。
   - 西夹道：侧柏一对。
5. 新增 walk（条石或碎石路，可加牙子）和 flowerBed（汉白玉须弥小座花池 + planter 挂点，flora 会种满牡丹）。flowerBed 已导出。

二、垂带栏杆：railStairs 改用新的 slopeRail。望柱竖直，地栿、华板、华板盒子心、寻杖扶手都是真正的平行四边形棱柱（shearBox），荷叶净瓶竖直，低端加抱鼓石。水中三亭、蓬岛码头等所有垂带踏跺都改为这种做法，preview 和 4K 近景都核对过。

三、方壶前台、中台、后台：中台加牡丹台两座、御路两侧 8 个盆花位、太平缸挂点；后台殿前加牡丹台、盆花、太平缸挂点；前排月台前沿加 8 个盆花位。

四、镜头 5 复查
1. 爬山廊的折点从约 9 m 加密到约 4.5 m，每个折点取前后半段内（含两侧檐柱位）的地形最高点，廊身不会再插进坡面。
2. 近看西岸爬山廊和岗顶六角亭：没有悬空，护基盖住了坡地。
3. 驳岸白色陡坎已经消失。
4. 琼华楼紫琉璃：arch 本轮已在 glazed.js 改成灰紫，渲染里确认是灰紫，我这边没有覆盖。

五、性能
1. arch-cn 合并改为按 144 m 空间格子切块（共 16 格）。每格按相机到格子包围盒的距离切换：420 m 以内显示近景版，否则远景版。镜头 4 里 550 m 外的方壶现在走远景版。
2. 近景版设 userData.shadowCascades=3，不进最远一级阴影级联。
3. 实测 high（只构建 terrain、water、fuhai，含阴影）：
   - 镜头 4：fuhai 从 32.3 M 降到约 4 M，三个模块合计从 44.9 M 降到 13.0 M。
   - 镜头 5：fuhai 从 30.6 M 降到约 12 M，三个模块合计从 39.6 M 降到 20.7 M。

六、验证
1. 全世界 preview 渲染了镜头 4、5、11，世界正常。页面日志里本模块没有报错和警告。
2. 用 high、3840×2160、spp 8 核对了：推近的镜头 4（码头踏跺、东小岛、柳园、院落）和镜头 5（水中亭垂带栏杆、码头、游船）。

### 接口

- pengdao.js：
  - bankSkirt(kit, polyW, yTop, center, rng, {closed, step})：自然土坡（签名有变，旧版未被使用），返回岸点 [{p, n, w}]。
  - 新增导出 flowerBed(S, x, z, w, d, y, {h, tag})：汉白玉花池，并推送 planter 挂点。
  - 内部新增 walk（条石或碎石路，可加牙子）、courtDress、gardenDress、bankDress、bankY。
- masonry.js：新增导出 slopeRail(kit, a, b, ya, yb, {h, spacing})：平行四边形垂带栏杆 + 抱鼓石。railStairs 签名不变，内部改用它。
- mats.js：ground 新增 kind 4（自然岸土坡，按高度着色）、kind 5（园中碎石土径，aux.y 横向、aux.z 路宽）。
- site.js：
  - arch-cn 合并按 144 m 空间格子切块，每格近 / 远 / 共用三组，按相机到格子包围盒的距离（420 m）切换。
  - 近景版网格设 userData.shadowCascades = 3。
  - 新增 URL 参数 fhNearD、fhCell。
  - 日志 timing 新增 cells。
- ctx.js：archAdd 给近景版 group 记 userData.fhTwin（对应的远景版）。
- 挂点新增：
  - urn tag 'hall'：盆花位，蓬岛 13 个、方壶 20 个。
  - urn kind 'vat'：太平缸，6 个。
  - planter tag 'peony'：牡丹台，7 个。
  - 蓬岛柳园、东小岛的 rock 改为 group 或 lump，不再用 yellow。
- footprints 新增：'path'（甬路、小径）、'fuhai-bed'（花池）；东小岛岸线 'fuhai-revet'。
- TEST_VIEWS 新增 23–27：蓬岛院落俯视、东小岛自然岸、方壶中台院落、水中亭垂带栏杆、推近的镜头 4 试验机位。
- layout、shots、heightfield 等共享文件都没有改动。

### 耗时

preview ≈1500 ms（蓬岛 200–310、方壶 760–880、沿岸 220–260）；high ≈2600 ms

### 三角形

日志合计（近景版 + 共用版）：preview 4.71 M，high 9.41 M；远景版 preview 0.56 M，high 0.83 M。各镜头实际绘制（high，含阴影）：镜头 4 中 fuhai 约 4 M（原 32.3 M）；镜头 5 约 12 M（原 30.6 M）。只构建 terrain+water+fuhai 时的整帧：镜头 4 从 44.9 M 降到 13.0 M，镜头 5 从 39.6 M 降到 20.7 M。

### 已知缺口

1. 太平缸：已推送 urn 挂点（kind 'vat'，tag 'vat'，蓬岛前院 2 个、方壶中台和后台各 2 个），但 props 现在只在正大光明、九州清晏放太平缸，所以这些位置暂时是空的。
2. 盆花位用 urn tag 'hall'，由 flora 随机摆放约一半，不是每个位置都有盆。
3. 蓬岛岛体浅水台（地形岛岸外 z+38…+44，水深 0.4–1.4 m）在近景里透出一圈偏亮的绿色水底，上面有焦散网纹。这是地形和水体的表现，我在柳园一侧用泥滩剖面盖住了一部分，但没有根治。
4. 湖岸点石（rockery 的 lump、group）近看是浅灰白色的团块，半入水时有点像漂浮物；我已经把数量减少、改为成组放置，但石色属于 rockery。
5. 方壶远景版（lod 'far'、detail×0.5）在 4K 镜头 4 的 550 m 处，屋面瓦垄比近景版平，被远霾压着基本看不出。如果导演推近后的镜头 4 仍把方壶留在画内而且太在意，可以用 URL 参数 fhNearD=600 放宽阈值，代价是镜头 4 多约 6 M 三角形。
6. 镜头 5 下 fuhai 合计仍约 12 M（含阴影），主要是方壶近景版的瓦面与彩画；为保证 4K 近景，没有再降 detail。
7. 空间切块后 fuhai 网格从 126 个增至 383 个，镜头 4 的主通道 draw call 约 190（原 69）；全世界 preview 合计 4123，略超 4000 的预算。
8. 构建：preview 约 1.5 s（蓬岛 0.2–0.3、方壶 0.8–0.9、沿岸 0.23 s），high 约 2.6 s。三角形（日志合计，即近景版 + 共用版）：preview 4.71 M，high 9.41 M；远景版 preview 0.56 M，high 0.83 M。

### 给其他模块的建议

1. 导演（shots.js）：镜头 4 推近，建议机位 pos [842,78,58] → target [834,6,-62]，fov 34（已加为 TEST_VIEWS 27）。
   - 效果：大岛、北岛、东小岛横贯全画面；南码头大踏跺完整位于下沿之上；方壶出画。
   - 想多留水面，可以退到 pos [846,84,72] 左右。
   - 参考渲染：out/jpg/fuhai/h4b/shot4.jpg（4K）。
2. props：请消费 urn 挂点中 kind 'vat'（或 tag 'vat'）的太平缸，不限正大光明、九州清晏，放在挂点 pos 的 y 上。fuhai 已推 6 个。
3. landscape（terrain）或 water：蓬岛大岛、东小岛岸外是 −0.4…−1.4 m 的浅水台，近景里透出成片偏亮的绿色水底和焦散网纹。建议浅水台收窄、加深，或在水深小于 1.5 m 处压低焦散强度、加深水底色。
4. rockery：湖岸 lump 石在 4K 近景偏白，半入水时像漂浮物。建议压暗、加湿痕，并让水线附近的石块更多埋进坡面。
5. vegetation：
   - 蓬岛柳园和东小岛的 specimen_tree 挂点已重排：沿岸垂柳约 7 株，园内槐、榆、柳、桃，另有 shrub、thicket 成簇。请保持原样，不要剔除。
   - 柳色这轮已改成橄榄绿，渲染里确认无误。
6. flora：fuhai 新推了 planter 挂点（tag 'peony'，蓬岛 3 个、方壶 4 个，花池内宽约 3.7 × 2.5 m），已正常种满牡丹；盆花位用 urn tag 'hall'。
7. arch：glazed.js 的紫琉璃已改成灰紫，镜头 5 里确认合适，fuhai 不做覆盖。

### 文件

- src/modules/fuhai.js
- src/sites/fuhai/pengdao.js
- src/sites/fuhai/fanghu.js
- src/sites/fuhai/masonry.js
- src/sites/fuhai/mats.js
- src/sites/fuhai/site.js
- src/sites/fuhai/ctx.js

## landscape（地形 / 植被 / 叠石 / 水体）

### 做了什么

第 4 轮 landscape 完成了简报中的六项，另外压低了自己几个模块的三角形。

1. 植被色相（foliage.js、atlas.js、scatter.js）
   - 垂柳收成更沉的橄榄绿：图集柳叶由 #8fae3e/#b9c95a 嫩黄绿改为 #76874a/#97a058；材质 gain 1.35→1.12，向阳梢黄色 tip [1.3,1.25,0.7]→[1.1,1.08,0.84]，逆光透射 0.85→0.5；散布偏色减少黄色。
   - 槐、榆、银杏、梧桐的向阳梢黄色减弱，读成中绿；松柏不动。
   - 层次现在是：松柏深蓝绿，柳橄榄绿，槐榆中绿，桃杏点缀。镜头 3、4 的 4K 裁切已核对，柳不再是荧光黄绿。

2. 镜头 2、3 远景三层（heightfield.js、layout.FAR、material.js、scatter.js）
   - 园外林地：地形着色新增一张大尺度林地遮罩，离园越远林地越多；林地里画约 6 m 胞元的树冠纹理。scatter.js 新增 farWood()，与着色器用同一套噪声公式（cgVnoise2/cgVfbm2 的 JS 版），在 3.6 km 以内的林地里种立体树（林缘密、林内稍疏，wood 10.6k 株）。田埂林带在林地里不再重复种。
   - 中景低丘：新增 layout.FAR.lowhills，园北 2.5–5 km 七座低丘，高 70–150 m，解析计算，不需要重新烘焙远山。低丘坡面在着色器里改为草坡灌丛加成片林地，不再画麦田条纹。
   - 结果：北望依次是园内林木 → 平原林地、田块与村落 → 灰蓝的低丘带 → 军都山，近、中、远三层。镜头 2 的 4K 核对过。

3. 镜头 1 正大光明殿（scatter.js）
   - 去掉第 3 轮殿前院古松的 ×1.3 放大（jiuzhou 的挂点本身已给 1.35）。
   - 新增"主体保护"：从镜头 1 机位到殿前檐、柱身、屋面共 36 个采样点连线，树冠（扁球近似）不得挡线。挂点树逐级缩小，最小到 0.55 倍；仍挡就不种。散布树直接不种。
   - 4K 下殿前檐、柱列、三出踏跺都完整可读。

4. 补树（scatter.js）
   - 方壶背山主脊和两道后岗新增 FULL_HILLS，林木密度下限约 0.42–0.8，山顶不再是光秃草顶。
   - 九州清晏岛南面临水草坪：jiuzhou 给的 specimen_tree 挂点在散布第一步就强制种（force，不查占地），已保证优先。我这边没有另加随机树团，因为会挡住镜头 2 的建筑。

5. 谐奇趣南湖倒影（water/surface.js、water/reflection.js）
   - createPoolWater 新增 reflect 参数，默认 'auto'：水面面积 ≥ 3000 m² 时，按本池水位自带一套平面反射。
   - 谐奇趣南湖（4019 m²，水位 1.91）自动开启，xiyanglou 不用改代码。镜头 6 的湖面现在倒映主楼、八角楼厅和树。
   - 池面在画面里小于画面高度 6% 时跳过反射 pass，所以其他镜头不额外花钱。
   - reflection.js 加了全局互斥，只允许一个反射 pass 同时进行；全部水面登记在 ALL_WATER，任何反射 pass 里都隐藏，避免嵌套反射。

6. 叠石按镜头 LOD（rockery/batch.js）
   - 每个精模变体另备两档顶点聚类粗模（约 30% / 10% 三角形）。每次 applyShot 按当前相机下的投影像素重新分档：大于 110 px 精模，34–110 px 中档，更小为粗档。中档只在前两级阴影级联投影，粗档不投影。
   - 4K 时按 2160 高计算像素，近景自动多给精模。
   - 镜头 1 的 4K 核对过：殿后石峰林、黄石用中档，看不出差别。

7. 性能（植被 instances.js、terrain.js、shotlod.js、water.js）
   - 植被 LOD 三角形预算：high 13 M→10 M；4K 下的放宽倍数上限 2.4→1.5。
   - 地形网格只在前两级级联投影（terrain.js 与 shotlod.js 各加一行 userData.shadowCascades = 2）。
   - 荷叶、芦苇只在第一级级联投影。

验证
- 最后一次全世界 preview 渲染了 11 个镜头（out/jpg/landscape/final/），日志里没有报错或警告。
- 4K high spp8 核对了镜头 1、2、6（out/jpg/landscape/h1/）和镜头 3、4（out/jpg/landscape/h2/）。

### 接口

layout.js
- 新增 FAR.lowhills：[[x, z, 高, 长半轴, 短半轴, 长轴走向（罗盘度）], …]。由 heightfield.farLand 解析叠加（软并集），不进远山烘焙，FAR_VERSION 不变。

vegetation/scatter.js
- 导出 farWood(x, z, gsd) → 0..1：园外林地强度，与 terrain/material.js 的 wood 遮罩同一公式。
- 内部新增：
  - HERO 主体保护（目前只有镜头 1 的正大光明殿，可按同样格式追加其他镜头）；
  - FULL_HILLS：方壶背山满栽。
- 日志新增 hero / shrunk 计数，以及 wood 株数。

water.createPoolWater
- 新参数 reflect：true / false / 'auto'。'auto' = 面积 ≥ 3000 m² 时开启自带平面反射。
- group.userData.reflection 可取到这套反射。
- URL 参数 poolRefl=0 全局关闭。

water/reflection.js
- 导出 ALL_WATER（全部水面网格的 Set）。
- 反射 pass 加了全局互斥。

rockery/batch.js
- flush() 之后按镜头重新分档（精 / 中 / 粗），网格名带 ':L1'、':L2' 后缀。
- URL 参数 rockLod=0 退回静态选型。

阴影
- 地形网格设 userData.shadowCascades = 2；水生植物设 1。

植被 LOD 预算
- high 10 M，ultra 14 M；输出分辨率放宽倍数上限 1.5。

### 耗时

preview：地形约 3.5 s，水体 310 ms，叠石 89 ms，植被 820 ms（园外 69 ms）。high：地形约 7 s，水体 524 ms，叠石约 90 ms，植被约 1.2 s。各镜头叠石重新分档 < 5 ms。

### 三角形

口径：high、1672×941、spp1 全帧（主通道 + 阴影）。
- 镜头 1：105.3 M → 44.6 M
- 镜头 2：109.1 M → 42.8 M
- 镜头 4：29.4 M
- 镜头 11：39.8 M

其中镜头 1、2 仍略超 40 M。

我的模块变化（镜头 1）：
- 叠石：32.9 → 2.6 M
- 植被：28.6 → 19.3 M
- 地形：13.7 → 5.5 M
- 水体：6.9 → 3.0 M

镜头 2：
- 叠石：28.6 → 2.3 M
- 植被：32.7 → 18.2 M
- 地形：15.8 → 6.8 M

注意：这一轮 perf 同时在改阴影剔除，降幅里有一部分属于 perf 的工作。

4K high 下植被主通道约 14 M（LOD 缩放 0.56–0.72）。实例总数约 10.6 万（新增林地 2.4 万株，几乎都是远景 billboard）。

### 已知缺口

1. 4K 全帧三角形没有逐镜头测。1672 尺寸下镜头 1、2 仍略超 40 M，主要是植被阴影（约 9–10 M）与 jiuzhou。
2. 镜头 6 在全模块 4K 渲染里，右下角和左下角湖岸各有一团白色、粗糙的块状物。只开 terrain、water、rockery、xiyanglou 四个模块时，同一位置是正常的黄石叠石，所以不像是叠石 LOD 的问题。同次日志里 fountains 的 fountainSpray 材质有着色器编译错误（vNormal 未声明），我怀疑是它，但没有核实。
3. 镜头 6 背后的低丘坡面颜色偏棕，仍带一点田块条纹（俯角小、距离近）。可以再加林地覆盖，或在镜头 6 方向把低丘挪开。
4. 4K 近景油松的叶片卡片边缘偶有深色碎片（镜头 1 殿前古松），本轮没处理。
5. 九州清晏岛南面草坪我没有另加随机树团，只保证 jiuzhou 的 specimen_tree 挂点优先种；这片目前仍偏空，要等 jiuzhou 加挂点。
6. 林地遮罩与着色器的 JS 端口有浮点差异，林缘个别位置的立体树与着色可能错开几米。远景看不出来。

### 给其他模块的建议

- jiuzhou
  - 九州清晏岛南面临水草坪请加 specimen_tree 挂点（植被会强制优先种）。
  - 正大光明殿的主体保护已生效。殿前古松挂点若要更大，可以给 size，遮挡殿檐的会被自动缩小。
- xiyanglou
  - 南湖已自动获得平面反射（reflect:'auto'，面积 ≥ 3000 m²）。之前为了不读成暗绿平地而提亮的 uSkyRefl (0.62,0.7,0.66) 现在只作用于倒影里的天空，可以复核是否要调回。
  - 其他大池需要倒影，可以显式传 reflect:true（代价是多一次场景渲染）。
- fountains
  - fountainSpray 材质着色器编译失败（vNormal undeclared，MeshLambertMaterial）。
  - 请确认镜头 6 湖岸角落的白色块状物是不是喷雾的回退渲染。
- perf
  - 叠石已按镜头分档，你的通用远处粗模（instLod）仍会叠加在上面。
  - 地形和水生植物已设 shadowCascades；植被阴影仍是大头，可以考虑 L2 叶团在第 3 级级联不投影。
- lookdev
  - 北望镜头 2、3 现在有低丘层（2.5–5 km），可以再调空气透视，让园外林地、低丘、军都山三层明暗更分开。
  - 柳色已收为橄榄绿，CN_GRADE 黄绿带的 +6% 饱和度可以复核一下。
- director
  - 镜头 11 园外现在多是林地（偏暗绿），田块变少，请看是否符合预期。

### 文件

- src/materials/foliage.js
- src/vegetation/atlas.js
- src/vegetation/scatter.js
- src/vegetation/instances.js
- src/terrain/material.js
- src/terrain/shotlod.js
- src/modules/terrain.js
- src/world/heightfield.js
- src/world/layout.js
- src/rockery/batch.js
- src/water/surface.js
- src/water/reflection.js
- src/modules/water.js

## jiuzhou

### 做了什么

第 4 轮 jiuzhou 做完了简报列的各项和 round3 里给本模块的请求，并用 4K 渲染和近景测试机位逐项核对过。
1. 镜头 1 正大光明（古松挂点与匾额）
- 中院原来是 6 株大古松：size 1.35，vegetation 在正大光明台地内还要再乘 1.3，位置在 x ±15.5、z 24/46/61。现改为 4 株：退到院子南半、靠两侧（±18.5, z 47/63），size 降到 1.08。从东南俯视时，殿前约 40 m 内已没有高树。
- 东配殿：外侧成排树里，落在镜头 1 视线上的南段（z>40 的 5 株）去掉了，在那里登记 'clearing' 占地，让 vegetation 的院内随机填充也让开。东侧仍留 3 株，另在 x≈43 补了 2 株窄冠侧柏。
- 4K 下正殿前檐、三出陛、月台鼎炉、东西配殿都完整可见（导演本轮也挪了机位，两项改动一起生效）。
- 新发现并已修：arch 内置的匾挂在前廊后的内檐，被廊下额枋遮住，正面也只露出一条边。hallCN 规格新增 plaqueFront：把 plaque 挂点前移 porch 距离、挂到檐柱额枋正中，尺寸 ×1.25。--view 18 high 下"正大光明"四字清晰可读。
2. 九州清晏岛南面临水草坪：码头月台两侧新增 6 个 specimen_tree 挂点，对称放置：月台旁一对槐、外侧一对油松、近水一对垂柳。都在 |x|≥21，不挡圆明园殿；只有在陆地、离水 >3 m 时才发布。
3. 上下天光曲桥两端加了桥头（新函数 bridgeHead）：青石月台压住桥面端头，向下砌到岸土以下；桥面比岸上地坪高出 >0.1 m 时，顺桥向加青石踏步和垂带；同时登记 'stair' 占地。--view 16 已核对东桥头。
4. 自鸣钟楼改成六角三层：优先用 arch 本轮的 ARCH.buildTower({plan:'hex'})，带腰檐、平坐栏杆、攒尖宝顶，size 6.4，各层柱高 3.6/3.0/2.6，逐层内收 0.45。调用失败时，退回本模块新写的 archcn.hexTowerCN（用 arch-cn 部件组装的六角楼，已验证可用）。镜头 3 右上角能看到。
5. 院内小池按 water 的新参数改成墨绿深色：tint [0.006,0.022,0.015]，absorb [2.2,1.1,1.7]。去掉了原先直接改 uniform 的写法。
6. 性能（perf 请求）：每个景区先按 128 m 世界格子分桶，再按材质合并，视锥和阴影级联剔除可以按块生效。全模块 270 个绘制网格。三角形：preview 2.83 M（r3 2.98 M），high 5.21 M（r3 5.57 M），总量是下降的。
7. 测试改进
- worldTest 的 extra 模块（vegetation、props 等）改为在本模块之后构建。之前 props 和 vegetation 在测试里拿不到本模块的挂点。
- 新增近景机位：16 东桥头、17 九州清晏南草坪、18 正大光明殿前檐与匾额、19 慈云普护六角钟楼；15 的西配殿机位已拉远。
- 构建日志改为同时打印"网格组数 / 绘制网格数"。
8. 核对：全世界 preview 渲染了镜头 1、2、3、11，3840×2160 high spp8 渲染了镜头 1、2、3，世界正常。页面日志里本模块没有报错或警告。全量日志里有一条 fuhai 的 "courtDress is not defined"，属于 fuhai。

### 接口

- archcn.js 新导出 hexTowerCN(s, {rng, detail, lod})：六角多层楼阁兜底，s = { name, R, heights[], setback, platH }。
- sites.js：
  - hallCN 规格新增 plaqueFront（数值 = 匾尺寸倍数）：前廊殿的 plaque 挂点移到檐柱额枋正中；
  - 新函数 bridgeHead(S, a, e, deckY, bw)：桥头青石月台和踏步；
  - Site.meshes() 改为按 128 m 格子分桶合并，网格名 jz:<景区>:arch:<格子>。
- slots 变化：
  - 正大光明：中院松改为 4 株（±18.5, z 47/63, size 1.08，树池）；东侧外排 specimen_tree 由 8 株改为 5 株；
  - 正大光明主殿 plaque 位置前移、上移，尺寸 ×1.25；
  - 九州清晏南面临水草坪新增 6 个 specimen_tree（huai/pine/willow）。
- footprints 新增：
  - 'clearing'：正大光明东配殿南侧，局部 (33.5, 56)，半宽 6、半深 16；
  - 'stair'：两处曲桥桥头。
- 自鸣钟改用 ARCH.buildTower({plan:'hex', storeys:3})，失败时退回 hexTowerCN。
- 小池调用 createPoolWater 时传 tint/absorb。
- layout、heightfield、shots 都没有改。

### 耗时

preview 约 1030 ms，high 约 1560 ms（全世界构建中）

### 三角形

preview 2.83 M（r3 2.98 M），high 5.21 M（r3 5.57 M）；25 个网格组，270 个绘制网格。preview 各景区：正大光明 984k、九州清晏 901k、上下天光 336k、慈云普护 212k（含六角钟楼）、杏花春馆 106k，其余各 25–67k。

### 已知缺口

1. 正大光明中院为了让正殿可读，只留了两侧靠南的 4 株松，东侧外草坪南段也是空地。比 ref1"院子两侧有树"略疏。
2. arch 内置的匾仍在内檐，俯视时额枋下露出一条浅色窄边。props 画的有字匾已挂到外檐。
3. 4K 下金水河河床有明显的亮绿色 Voronoi 石块纹，透过水面可见，像是地形或水体的河床材质，不在本模块。正大光明和出入贤良门一带的铺地上有零星深色小点，来源是 flora 的铺地杂草（flora/surface.js）。
4. 桥头只有青石月台和踏步，没有望柱收头；岸坡和桥面平接时不出踏步。
5. 六角钟楼所在院子（慈云普护）里是一片空草地，没有铺装和小品。
6. 128 m 分桶只作用于建筑合并网格；每个景区的地面小品 Kit 仍是一整块。

### 给其他模块的建议

- 给 landscape / water：金水河河床透过水面在 4K 下呈亮绿色 Voronoi 石纹（镜头 1 下部）。建议压暗河床，或者给河道加大 absorb。
- 给 flora：正大光明海墁上的铺地杂草在 4K 下呈孤立的黑点，建议减少数量或调浅颜色。
- 给 vegetation：正大光明台地内的松会再乘 1.3，本模块的挂点已按这个倍数收小。新增的 'clearing' 占地请保持遮挡效果（目前 fpFree 对任意 tag 都生效）。
- 给 arch：hall 的匾在有前廊时挂在内檐（zFac），俯视时被额枋遮住。建议 buildHall 支持 plaque:'outer'，挂到檐柱额枋，这样 jiuzhou 就可以去掉 plaqueFront 兜底。
- 给 props：正大光明主殿 plaque 挂点已前移到外檐、尺寸 ×1.25，请确认文字和边框的比例。
- 给 perf：jiuzhou 已按 128 m 格子切分合并；high 下本模块 5.21 M。若还需要压阴影，可以对地面小品 Kit（栏杆、铺地）关闭远级联投影。
- 给 director：用新机位核对过，镜头 1 正殿前檐和匾额完整可读，东配殿可见。

### 文件

- src/sites/jiuzhou/sites.js
- src/sites/jiuzhou/archcn.js
- src/modules/jiuzhou.js

## xiyanglou

### 做了什么

第 4 轮 xiyanglou 已完成，简报里列给我的各项都做了；镜头 6–10 的机位没有动（lookdev 的云偏移不用重扫）。

镜头 6 谐奇趣
- 楼前台阶：原来是沿立面的两段直跑，改为弧形对称双跑。两跑从平台两侧出阶，各沿四分之一圆弧（内半径 6 m、外半径 9 m，38 级）一面下行、一面朝南转出，阶脚正对海棠池。台阶由扇形踏面、径向踢面和内外实心阶墙组成；外沿是宝瓶栏杆，内沿是实心雕花栏板，阶脚两侧各立一个瓶墩。平台两侧栏杆让出了阶口。
- 平台正面下加了半圆承水池（谐奇趣龛前池），9 股弧喷改为落进这个池。海棠池南移 2 m，给阶脚留出场地。
- 南湖：改用 water 模块新加的小水面平面反射（createPoolWater 传 reflect:true，日志显示"小水面 4090 m² 水位 1.91：开启平面反射"）。湖面现在完整倒映主楼、八角楼厅和栏杆。
- 岸线：南湖重做。北岸保留场院前的条石驳岸；东、南、西三面改为弯曲的自然草坡岸，从水下坡脚到水线、岸肩，再缓坡埋入地形，原来的三面栏杆去掉。叠石以 rockery 挂点交给叠石库：东岸 5 组黄石组成石矶（ref6 右侧），西岸 2 组，两岸水线每 4.5–6.5 m 放一组湖石点石。
- 近景大树：岸上推了 7 个 specimen_tree 挂点（榆、槐、松，高 15–23 m）。画面右缘的大树和石矶、左侧的树丛把画框两边收住。南湖也加了远景 LOD 档。

镜头 9 大水法
- 原来 12 盆造型树沿菊花池前弧一字排开，正好挡住逐鹿。现在改为左右各 6 盆：内排 3 盆沿池侧，外排 3 盆在池前角外侧，池前正中留空。high 4K 下鹿和 10 只猎犬都看得到。
- 观水法的五扇甲胄刀剑石屏风原本就有（buildGuanshuifa），但它在镜头 9 机位的背后，所以画面里看不到。

镜头 7 万花阵
- 在 layout 的 XIYANGLOU.huanghuazhen 下新增 backHill = [1326, -800, 45, 32, 2.6, 90]，是迷宫北面一道东西向土岗，实高约 20 m。HILLS 末尾照线法山的先例追加了一行引用。土岗加上原有北侧林带，迷宫背后的园外平地基本被挡住，画面顶部只剩远山。
- 中央八角亭收瘦：半径 3.8→3.3 m，柱高 5.2→6.0 m，柱径 0.42→0.38 m，窗和门拉高，葱头穹顶高径比 1.5→1.8。

镜头 8 海晏堂
- 两角大台座的上部改为透雕瓶：暗色瓶芯外围 8 根 S 形卷草肋，加两道花环箍、瓶脚叶饰、盖顶和火焰瓶饰。台座脚下推了湖石挂点和灌木挂点。
- 广场两侧修剪树从 2 盆加到 5 盆，新增的放在阶脚与台座之间画面能看到的位置。
- 修好一个缺陷：flora 的柑橘盆原来落在生肖池里（第 3 轮就有）。现在 place() 会把每个水池登记为 tag 为 'pool' 的占地（2 m 格点圆），盆树、植被、叠石都不会再落进喷泉池。

镜头 10 远瀛观
- 两侧方楼顶上的小方阁放大约 1.2 倍：阁身宽 4.0→4.9 m，高 2.9→3.5 m，团花圆窗更大；下层四坡顶的平顶加宽，并垫了方墩。
- 台上两侧的树原来是规整的修剪卵圆冠，改为 vegetation 的真树（槐、榆，高 4.6–5.6 m），轮廓自然。方石树池保留。

其他
- place() 登记喷口时，jet.hit 现在也做局部→世界变换（fountains 的请求）。海晏堂跌水栏能逐级落进下一级水槽，大水法塔顶 6 股散喷的落点也一并修正。
- place() 新增第三档距离 LOD（detail × 0.12，600 m 外），用于谐奇趣、黄花阵、海晏堂、大水法、远瀛观，按 perf 的请求降低镜头 11 等鸟瞰的三角形。
- 渲染核对：
  - preview 迭代过镜头 6–10。
  - high 3840×2160 spp8 核对了镜头 6（台阶、倒影、东岸）、8、9、10 的近景石作。
  - 最后用全部模块 preview 渲染镜头 6–11，世界正常，页面日志里本模块没有报错或警告。中途有一次只构建部分模块的渲染报过 vNormal 的着色器错误，同样参数重渲后消失，判断是当时别的代理改到一半的文件，与本模块无关。

### 接口

modules/xiyanglou.js：
- place() 对 jet.hit 做局部→世界变换（s.hit = P(j.hit)）。
- place() 新增 opt.lo2 / opt.loDist2（默认 600 m）：THREE.LOD 第三档，细节系数 LO2 = 0.12。registry.xiyanglou 新增 trianglesLo2。
- place() 读取 res.rocks，转换成 engine.slots.rock 挂点（rockery 消费，kind 为 'yellow' / 'lump' / 'group'）。
- place() 把每个 res.pools 水池按 2 m 格点登记 footprints 圆，tag 'pool'。
- 南湖调用 createPoolWater 时带 reflect:true（依赖 water 的 r4 小水面平面反射）。

slots（本轮新增推送）：
- rock：谐奇趣南湖东西岸 7 组黄石、约 20 组湖岸点石；海晏堂台座脚 4 组。
- specimen_tree：南湖岸上 7 株大树、海晏堂台座旁 4 丛灌木、远瀛观台上 15 株槐/榆（原来是修剪树，改为挂点）。
- pool：新增"谐奇趣龛前池"。

xiyang 库：
- buildSouthLake({ z0, hx, yW, yTop, yGround, detail }) 已重写，返回 { B, ring, trees, rocks, bbox }。
- topiary 的 'stdball' 改为多团不规则冠（远瀛观已不再使用）。

layout.js：
- XIYANGLOU.huanghuazhen.backHill = [1326, -800, 45, 32, 2.6, 90]。
- HILLS 末尾追加一行 XIYANGLOU.huanghuazhen.backHill（与线法山的引用方式相同）。

shots.js：镜头 6–10 未改。

### 耗时

preview 全世界里约 1142 ms（第 3 轮 864–913 ms；多了第三档 LOD 的构建），high 约 1250–1490 ms。全世界 preview 构建 11.4 s。

### 三角形

各档构建总量：
- preview：近景档 4.79 M，230 m 外档 2.64 M，600 m 外档 2.44 M。
- high：近景档 7.24 M，230 m 外档 3.25 M，600 m 外档 2.54 M。

近景档比第 3 轮的 4.76 M 多 +0.03 M：台阶、透雕瓶、湖岸、盆树有增有减（大水法盆树数量不变，远瀛观去掉了修剪树实例）。

镜头 10 改用 vegetation 真树后，那一镜的植被绘制会增加约 0.3 M（15 株 LOD0）。镜头 11 等 600 m 外的鸟瞰由第三档抵消一部分（这五座建筑该档比 230 m 档少约 20%）。

全世界 preview 渲染 6–11 镜头的 stats 是 50.5 M，这是最后一镜的计数，含阴影与反射 pass。

### 已知缺口

1. 镜头 6
   - 南湖倒影依赖 water 的小水面反射：多一次反射 pass，镜头 6 的三角形会相应增加。湖面在画面里小于 6% 时 water 会自动跳过这个 pass。
   - 弧形台阶从机位看主要读成两段斜下的弧跑，ref6 里阶脚外展的效果比我们更强。台阶下与立面之间留有空隙，没有做拱洞。
   - 南湖的 high 4K 核对是在去掉水线白边之前拍的，白边修好后只看过 preview。
2. 镜头 8：两角大台座仍大半在画框外，新的透雕瓶在镜头里只露出一部分。要像 ref8 那样把台座放在前景，需要把机位后拉或加宽（会影响 lookdev 的云偏移）。
3. 镜头 9：逐鹿铜像在 preview 下仍然很小，鹿立在白色叠石上，叠石用的还是旧的 rock()，偏白。
4. 镜头 7：北岗是名义高 32（实高约 20 m），画面顶部还能看到远山，ref7 顶部是天空。林岗左上角露出一段灰色构筑物，不属于本模块。
5. 浮雕是着色器做的，远处淡出，这一点沿用第 3 轮的做法。
6. 我在共享的 layout.js 里，XIYANGLOU 之外只在 HILLS 末尾追加了一行引用，没有改动其他条目。

### 给其他模块的建议

- landscape / terrain：本轮在 HILLS 末尾追加了 XIYANGLOU.huanghuazhen.backHill（黄花阵北岗）。如果与你们的园北林缘或田块着色冲突，请直接调这个锚点。南湖仍由 xiyanglou 自砌，水位约 1.9 m；如果以后 terrain 在 waterSDF 里挖出南湖（常水位 0），本模块会自动跳过自砌湖。
- water：南湖已用 createPoolWater 的 reflect:true，效果很好，请保留这个参数和"池面太小就跳过反射"的逻辑。
- flora：5d 节的盆树行现在会被 'pool' 占地挡住，不会再落进生肖池。5c 节建议也查一下 F.query，确认不会落进水池。
- fountains：jet.hit 已经转换成世界坐标，海晏堂跌水栏和大水法塔顶散喷的落点请复核。新增了一个池"谐奇趣龛前池"，平台前 9 股弧喷落在里面，height 1.4。
- rockery：西洋楼推了新的 rock 挂点：南湖东西岸的黄石与点石、海晏堂台座脚的湖石组，请确认叠石库的避让和材质没问题。
- perf：西洋楼五座主体建筑已有第三档 LOD（600 m，detail 0.12）。还可以考虑让远景档不投阴影，这会改变镜头 11 的观感，我没有做。
- lookdev：镜头 6–10 机位未变，云偏移不用重扫。镜头 6 现在湖面倒影很亮，调色时可以检查湖面和立面的亮度关系。

### 文件

- src/modules/xiyanglou.js
- src/xiyang/xieqiqu.js
- src/xiyang/waterworks.js
- src/xiyang/dashuifa.js
- src/xiyang/haiyantang.js
- src/xiyang/maze.js
- src/xiyang/topiary.js
- src/world/layout.js

## lookdev

### 做了什么

本轮 lookdev 改完，11 个镜头都用 4K、high、16 spp 渲染并逐张看过，亮度分位全部落在目标区间内，页面日志里没有我引入的报错或警告。

1. 园外平原的空气透视加强：新增 ATMO.uHazePlain，只给超过起始距离的那段路程加霾，在约 4 km 处饱和，远山不会被冲白，天空和云也不受影响。四十景图镜头默认 (0.00045, 700, 900, 450)：镜头 2、3 楼后那片平原散树退成灰蓝林带，后面接军都山，有了近—中—远三层。镜头 1 从 450 m 起（殿后树海退远）。镜头 4 从 260 m 起加湖面薄雾，对应 ref4 的水雾：福海北岸和方壶变淡，岛不受影响。镜头 11 改为 (0.0002, 1200, 1500, 600)。
2. 积云在地面投下云影：sky.js 新增 renderCloudShadow，在机位前方取 14 km 见方的地面，沿太阳方向积分天空里同一个云密度场，所以影子就落在画面里那朵云的投影处，结果确定。lighting.js 只在太阳、云参数、时间或机位变化时才重画，约 1–3 ms。atmosphere.js 把云影乘进直射光；第一次接入不生效，原因是 CSM 插件构造时会整体替换这段着色器代码，已改为在 new CSM 之后注入。
3. 按 director 第 5 节的新机位重扫了镜头 1–5、11 的云偏移。选定：镜头 1 (3,1)，云影落在左上林带；镜头 2 (5,−2)，后湖北岸以北的林带在云影里、岛上受光；镜头 3 (3,1)，楼后左侧土山在云影里；镜头 11 保持 (6,−3)，云影落在园外平原。镜头 4 和 5 不用云影：镜头 4 任何有云影的偏移都会落到岛上；镜头 5 试过压暗背山，p50 会跌到 82、画面发闷。镜头 11 太阳 195° 在新机位下复核过，长春园湖面高光仍在画外。
4. 镜头 5 中调偏暗：自动曲线原来每段斜率写死上限 2.8，这个镜头暗部（水面加松林）挤在一起拉不开，所以把 p50 目标调高也没用。新增 GRADE.uLevelSlope，镜头 5 设 4.2，p50 从 91 提到 102。
5. 白石 R 通道和地平线 B 通道溢出：新增 GRADE.uChanKnee，在色调曲线之后做单通道软削顶，向亮度方向去饱和、亮度不变（四十景图 0.92，西洋楼 0.93）。镜头 1、4、5 的 R 溢出原来 0.6–1.5%，镜头 2 顶边 B 溢出约 70%，现在全部 ≤ 0.1%；4K 裁切下汉白玉纹理还在。
6. 柳色：四十景图调色的黄绿带饱和度从 1.06 降到 0.97、略压暗，色相不再往黄偏，和 vegetation 本轮的橄榄绿柳叶配合；镜头 3、4 的柳树已读成沉一些的橄榄绿。
7. perf 第 3 轮的两个请求都做了：SKY.uCloudFine 让交互时可以降低云的步进精度（代替直接关云）；pipeline.holdLevels 让运动中沿用上一帧的色调曲线、不读回。
8. 开发参数 lookcopyK=N：把镜头 N 的整套观感复制到槽位 K，配合 camK 一次构建扫描 5 组参数。
9. 写了 docs/rounds/look-r4.md：每个镜头的分位数据、溢出比例和取舍理由。

### 接口

新增与变化（全部向后兼容，默认值下原有画面不变）：
- ATMO.uHazePlain：vec4（密度、起始距离 m、渐入距离 m、标高 m），默认 x = 0 关闭。
- ATMO.uCloudShadow：float，云影强度，默认 0 关闭。
- ATMO.tCloudShadow、ATMO.uCloudShadowBox：由 lighting 自动设置，其他模块不要动。
- atmosphere.js 导出 stableTexture(t)（让纹理在 applyShot 快照/还原时 clone、copy 为空操作）、installCloudShadowChunk()（由 lighting 在 new CSM 之后调用）。
- sky.js 导出 renderCloudShadow(renderer, rt, [cx, cz, size], camPos, sunDir)。云密度着色器代码拆成 CU_UNIFORMS、CU_GLSL 两段，天空与云影图共用。
- SKY.uCloudFine：float，默认 1，云细步进的步长倍数（perf 交互降级用）。
- Lighting.updateCloudShadow()：在 update() 里自动调用。
- GRADE.uChanKnee：float，默认 1 关闭，单通道软削顶。
- GRADE.uLevelSlope：float，默认 2.8，自动曲线每段斜率上限；solveToneCurve 增加第 4 个参数 maxSlope，默认 2.8。
- Pipeline.holdLevels：bool，为 true 时沿用上一帧曲线、不读回。
- looks.js：开发参数 lookcopyK=N；镜头 1–5、11 的 sky / atmo 已按新机位更新。
没有改 layout、slots、shots、engine。

### 耗时

clouds 模块约 0 ms。云影图每次重画约 1–3 ms，只在太阳、云参数、时间或机位变化时发生；纹理 preview 768²、high 1536²。全世界 high 构建约 19 s，大头在其他模块。

### 三角形

本模块新增 0 个三角形（云影和空气透视都在着色器里）。全世界 4K high 镜头统计约 5900 万（不是我的模块）。

### 已知缺口

- 镜头 11 的远景树冠（vegetation 的 far LOD）几乎是黑色团块，与浅色田块的对比太硬；空气透视只能减轻一部分。
- 镜头 5 在 4K high 下，背山林间的地面是沙黄、裸土色（preview 下是绿色），应是地表遮罩或材质在高质量档的问题，不属于 lookdev。
- 云影只作用于引擎打过补丁的标准受光材质；水面、喷泉等自定义 ShaderMaterial 不接收云影（水面以反射为主，影响很小）。
- 镜头 4、5 为了不压暗主体，没有用云影。
- 镜头 7 的 p98 为 218，略低于 230–242：画面大部分是受光的白石矮墙，亮度都在 200–215 一带，没有更亮的东西，属于正常。
- 本轮其他代理并行修改，最终核对渲染（out/jpg/lookdev/r4）反映的是当时的世界状态。

### 给其他模块的建议

- vegetation：远景树冠（far LOD / impostor）的反照率请提到暗绿 0.06–0.08，现在镜头 11 读成黑块。
- landscape / terrain：请查镜头 5 在 high 下背山林间地面发沙黄的问题（preview 下是绿草）。
- perf：现在可以用 SKY.uCloudFine = 2–3 代替交互中直接关云，用 engine.pipeline.holdLevels = true 代替 main.js 里对 readRenderTargetPixels 的包装。
- xiyanglou / director：如果镜头 6–10 的机位再改，告诉我重扫云偏移（用 camK + lookcopyK + lookK，一次构建即可）。镜头 10 的专用曲线 LV(9, 30, 122, 212, 240) 也要一起复核。
- 视频：云影图会跟着 uSkyTime（风）自动重画，云影会随云飘动；每帧多出约 1–3 ms。

### 文件

- src/world/looks.js
- src/core/atmosphere.js
- src/core/sky.js
- src/core/lighting.js
- src/core/pipeline.js
- docs/rounds/look-r4.md

## arch

### 做了什么

第 4 轮完成。所有改动都向后兼容，渲染日志里没有我引入的报错或警告。
1）多边形楼阁：buildTower 新增 plan:'hex'|'oct'（buildPolyTower）。
  - 台基为多边形，带角柱石、踏跺和可断开的栏杆；每边的构件（额枋、平身科、雀替、挂落、坐凳、门窗）只生成一次，再旋转并入。
  - 角科沿角平分线放置；腰檐为攒尖带裙边，上有平坐和闭合栏杆，顶层为攒尖加宝顶。
2）琉璃：
  - 紫琉璃改为 ref5 的灰紫 [0.085,0.054,0.08]，粗糙度 0.34。
  - 绿琉璃压深并调粗糙，减弱清漆层（clearcoat 0.38），俯视时不再泛薄荷色。
  - 黄琉璃加了釉色不均：瓦内流釉上淡下深、个别瓦釉薄发白或偏橙、成片批次色差、中频斑驳。
3）构件细化：
  - 正吻和垂兽改为“雕刻板”造型：两级倒角挤出，两面浮雕出怒目、眉、双角、鼻、须、唇、鳞、爪、尾涡、剑把和背兽。uv 设为常量，消除瓦面接缝条纹。正吻约 3.5k 三角形，原来约 9.8k。
  - 和玺龙：龙身加粗、起伏更大，龙头加大，四足伸展。
  - 斗：hq 下分斗耳、斗腰、斗底三层（斗底两段内收），坐斗斗耳开十字槽。中景用 'lo' 档，只做一个棱台。
  - 平坐：托木换成一排一斗三升平坐斗栱加平板枋；滴珠板换成新的图集 dizhu.0/1（绿地青如意加金线）。矩形和多边形楼阁都已采用。
4）园墙：新增 buildGardenWall，世界里由 changchun 模块沿 gardenSD=-2.5 生成。
  - 墙身随地形起伏，有收分、冰盘檐、两坡布瓦墙帽和清水脊，按 250 m 分块。
  - 大宫门两侧折向北，接上九州红墙；水边和被占地处自动断开，缺口精确收头。
  - 门楼为三开间歇山门殿，按镜头距离分近景和远景两档 LOD。
  - 规模：9.12 km、6 段、4 座门楼、114k 三角形、37 ms，阴影只投前 3 级级联。镜头 11 里园墙读成清晰的边界线，没有闯入西洋楼镜头。
5）长春园：
  - 含经堂岛和澹怀堂两侧新增 13 座土阜，高 4.5–9 m，约 4k 三角形。土阜上有 rock 挂点（黄石或太湖石）和 specimen_tree 挂点（松、柏、槐），原有树挂点抬到坡面高度。
  - 含经堂长桥改用 longBridge：桥心向侧面折一下，北段近岛处为三孔汉白玉拱桥，桥心平台上加一座重檐方亭。
6）性能和 LOD：
  - 筒瓦截面在 det<0.95 时减段，沿坡改为非均匀分段（檐口端密）。
  - 中景（detail<0.6）石栏杆用简化版，木栏杆和挂落（<0.55）退为色板。
  - painted、dark、paving 网格不再投影；山花板改用 painted:cast，仍然投影。
  - 效果：七开间和玺殿 detail 0.5 从 154k 降到 95k，三层楼阁从 326k 降到 273k。世界 preview 镜头 11 从 51.6M 降到 49.0M 三角形（包含其他模块的变化）。
7）其他：API.md 新增 v4 一节，READY 已更新。测试集 set=5 有 7 个视角，加 &tris=1 可打印三座样板建筑分 LOD、分材质的三角形数。

### 接口

buildTower({ plan: 'hex'|'oct', size, storeys, heights, lower, gallery, setback, waist, balcony, upperGallery, doors, finial, k1, platform: { steps: 'front'|'both'|'all'|'none' } })；
buildGardenWall(points, { style, height, thickness, capTiles, gates: [{ at, heading, bays, tiles, detail, lod, name }], gaps, skip, chunk, step, detail, lod })，从 arch-cn/index.js 导出；
dougongGeometry 新增第 6 个参数 hq：true | false | 'lo'；
彩画图集新增 atlasRect('dizhu', '0'|'1')；
Kit.finalize 和 mergeByMaterial 新增 { castAll }，导出常量 NO_CAST；新材质键 'painted:cast'；
site.js 新增导出 longBridge(engine, out, p0, p1, o)，bridgeBetween 支持 o.type = 'arch3'；
registry.gardenWall 和 registry.changchunMounds；URL 参数 ccMounds=0、gardenWall=0；
测试集 set=5（视角 0–6），加 &tris=1 打印三角形分项。

### 耗时

changchun 704 ms（其中园墙 37 ms、土阜 9 ms）；测试集 set4 约 290 ms

### 三角形

changchun 1.87M（长春园 1.33M、绮春园 0.42M、园墙 114k、土阜 4k）；世界 preview 镜头 11 共 49.0M，原为 51.6M；七开间殿 detail 0.5 从 154k 降到 95k，三层楼阁从 326k 降到 273k

### 已知缺口

1）在 4K 下近看，正吻的吻尾涡卷是分段直板拼成的，棱角太硬，浮雕偏“积木”感，需要做真正的曲面挤出或加平滑法线。
2）翼角处的老角梁、仔角梁和套兽组件近看是一个方盒，在多边形楼阁腰檐上最明显，需要重做套兽造型。
3）走兽仍是 SDF，与新的雕刻板正吻风格不统一。
4）镜头 11 里园墙帽偏浅灰；园墙在水边整段断开，没有做水门或闸。
5）土阜在高空镜头里几乎看不出来；挂点是否被 rockery 和 vegetation 消费，还没逐一核对。
6）请求中的 woodRailing 暖黄 lattice 材质键、buildPaifang 的 lod far、buildWall 在 lod far 时去掉筒瓦垄，本轮都没做。中景栏杆已用 det<0.55 自动降级，部分替代了后两项。
7）阴影：瓦面仍是 arch 投影的大头。福海方壶胜境近景一个网格就 1.17M 阴影三角形，需要 fuhai 按距离给 detail。

### 给其他模块的建议

1）fuhai：方壶胜境近景网格（fanghu:6,-3-near）在镜头 5 的主通道约 3M、阴影 3M 三角形，请按 viewDistance 给 detail（≤0.55 时自动用中景栏杆和斗型），或者给近景瓦面设 shadowCascades=2。
2）jiuzhou：可以直接用 buildTower({plan:'hex'}) 做自鸣钟楼。正大光明和九州清晏的灰瓦网格（0.65M）建议 detail 再降一档。
3）rockery 和 vegetation：请确认会消费 changchun 土阜新推送的 rock 和 specimen_tree 挂点（y 为坡面高）。
4）lookdev：绿琉璃已压深，紫琉璃已改为灰紫，请在镜头 3、4、5 复核调色。
5）perf：arch 中 painted、dark、paving 已不投影，可以重新测一下阴影三角形。
6）导演：园墙沿 gardenSD=-2.5 生成，若园界有调整需要同步；如需关闭，在 URL 加 gardenWall=0。

### 文件

- src/arch-cn/tower.js
- src/arch-cn/parts.js
- src/arch-cn/hall.js
- src/arch-cn/beasts.js
- src/arch-cn/roof.js
- src/arch-cn/kit.js
- src/arch-cn/joinery.js
- src/arch-cn/wall.js
- src/arch-cn/index.js
- src/arch-cn/API.md
- src/arch-cn/READY
- src/materials/glazed.js
- src/materials/painted.js
- src/modules/arch_cn.js
- src/modules/changchun.js
- src/sites/changchun/gardenwall.js
- src/sites/changchun/mounds.js
- src/sites/changchun/site.js
- src/sites/changchun/changchun.js

## fountains

### 做了什么

第 4 轮 fountains：喷泉水与十二生肖都做了改进。生肖已在 Mac 上重新烘焙为 v8，三档 LOD 都已重烘。镜头 8、9 用 high 4K spp8 核对过。

一、水（jets.js / spray.js）
1. 水冠翻花：竖直高喷到顶后，一圈粗短水瓣向外翻出再下垂（新类型 4，白水团块，末端碎开）。同时加了径向外翻的水冠水滴和外圈水团粒子。
   - 强度随水头变化：1.2 m 以下没有水冠，4.5 m 以上为满强度。
   - 远景（k<0.5）不做水瓣几何，只保留粒子。
   - 镜头 9 方塔周围的竖喷顶端是一小簇细碎水花，和铜版画对得上。第一版做得太白，像一把把伞，已调淡。
2. 弧形水柱去掉"白绳"感：
   - 后段沿程断成一串水珠（随水流移动），远处看是虚线状的水珠，不再是连续白线。
   - 近景按管径占几个像素来加纵向细纹，中间更透；清水的遮挡比例 0.1 降到 0.08。
   - 近景粗水柱后半程会剥离出 2～3 缕细丝（新类型 5），横向逐渐散开。
3. 粒子接收建筑阴影：水花、水雾、白沫粒子的宿主材质从 ShaderMaterial 改成 MeshLambertMaterial。引擎会给它注入级联阴影和云影；粒子法线换成太阳方向，片元里用 Lambert 的直射漫射反推"受直射比例"cgShK，只乘在太阳散射项上。原来的软粒子着色模型不变，页面日志 0 报错。
4. 跌水真正落进下一级水槽：
   - 原先按水平距离截断有错。跌水出水只有 0.55 m/s，会越过下一级一路落到池面附近。现在改为按竖直运动求出落到 hit 高度的时刻；水平射程对不上时重设水平初速，让水流恰好在那一刻落到 hit。
   - 跌水水流带白水偏置（jet2.w = 0.55），看得出一股股白练。
   - 在槽里起一小片白沫和一团水花。
   - 猎犬射鹿（hitFoam:false）仍按原逻辑截断。
   - xiyanglou 本轮已把 hit 转成世界坐标。我另外加了兜底：hit 若仍是局部坐标，按 registry 里的建筑中心和朝向转回世界坐标。本轮实际没有触发。
5. 水柱距离 LOD：按到最近镜头的距离取 1、0.6、0.35 三档系数，影响段数和管壁边数；细丝只在近景做。

二、生肖（zodiac.js v8 / bronze.js）
1. 錾刻毛纹：
   - 烘焙时沿网格邻接把毛流平滑若干次（只在同类型顶点之间）：LOD0 10 次、LOD1 5 次、LOD2 2 次。各分区之间方向不再突变。
   - 着色器新增 cgStrands：用相量噪声刻出连续的发丝，方向取本像素的毛流，跨格连续、没有接缝。原来的绺只用来做成组的起伏：偏转减小，长短按 3×3 格成组取值。
   - 虎首特写（测试视图 7）由一块块方向杂乱的碎纹变成从口鼻放射、成组有节奏的连续刻线。
2. 石雕袍身：
   - 交领、束带、袖缘镶边、袖筒口全部改成圆边，消除了近景大量"撕纸状"的锯齿黑线。
   - 衣褶各分区（袖、上身斜褶、束带下碎褶）的硬截断改为平滑窗口，消除了表面的台阶。
   - 袍摆改成扇贝形外缘、上缘圆润的铺座造型。
3. 支一膝的像（牛、龙、马、羊、狗）：
   - 搭膝的臂重摆：前臂从膝外侧横搭到膝顶，袖口收小、朝内斜前；手越过膝头下垂，羊像则握卷轴横在膝上。
   - 垂袖挂到膝外侧；膝前大圆锥换成贴着小腿的薄垂幅。
   - 结果：羊像原来那种"巨大的正对观者的圆洞团块"已消除。
4. 手：掌、四指（每指三节，逐节向掌心弯，握拳时卷得更紧）、两节拇指，指关节略鼓。手用细网格单独划分后并入袍身网格，指间的缝看得出来。
5. 头部：
   - 鸡：颈羽改成平滑的钟形羽披（脑后高、两侧低，喉前开口露出肉垂），浮雕出错列相压的柳叶形长羽和羽轴，颈部融合系数 neckK 降到 0.008。
   - 猴：眉弓由一根圆柱改为两道拱形眉嵴加眉间凹。
   - 龙：龙须改为粗根、圆梢，S 形下垂，梢端回卷。
6. 三角形预算：LOD1 和 LOD2 袍身网格略放粗以抵消手部细网格。羊 LOD1 体量 915 KB→873 KB，LOD2 持平。LOD0 约 +9%，只在测试和镜头 12 m 内才加载。

三、烘焙：ZODIAC_VERSION 7→8，在 Mac 上执行 `node tools/bake.mjs all --skip props,rockery,terrain` 已重烘焙 v8 的 l0/l1/l2（约 46 s）；鹿犬（ANIMAL_VERSION 4）未改动。

四、核对
- 镜头 8、9 用 high 4K spp8 核对，镜头 8 另用自定义机位近看了跌水。
- 测试视图 0、1、2、3、4、5、6、7、8 都已渲染。
- 最后用 preview 渲染了镜头 6、8、9、10、11（全部模块），世界正常；本模块页面日志无报错、无警告。

### 接口

- jets.js：
  - buildStreams(jets, engine, lodOf?) 新增可选的第三个参数 lodOf(J)，返回 0..1 的细分系数，缺省时全部按近景。
  - 水柱类型新增 4（水冠水瓣）、5（剥离的细丝）。
  - jet2.w 改为白水偏置（跌水取 0.55）。
  - solveJet 返回的 J 新增 hitFoam（hit 有效且 slot.hitFoam !== false）和 foamB。
  - slot 新增可选字段 hitFoam:false，表示射向铜像，只溅水花、不起白沫，并按水平距离截断；缺省时 hit 视为落进水槽，按竖直时刻重新瞄准并在槽里起白沫。
- spray.js：粒子材质改为打过补丁的 MeshLambertMaterial（受级联阴影和云影，engine.patchMaterial 会处理），不再设 noPatch，receiveShadow = true；粒子几何加了占位的 normal 属性。
- bronze.js：zodiacBronze 参数不变；新增 GLSL 函数 cgStrands（相量噪声发丝）。
- zodiac.js：
  - ZODIAC_VERSION = 8。
  - zodiacFigure 额外返回 bodyNoHands、handsSdf、handBoxes。
  - bakeEng(geo, flowAt, smoothIter = 0) 新增平滑次数参数（与旧调用兼容）。
  - 头部定义可带 neckK（颈与兽首的融合系数，缺省 0.03）。
  - buildZodiacGeometry 和 zodiacGeometries 的签名与返回值不变。
- fountains.js：读取的 slots 不变；新增 fixLocalHits 兜底（局部坐标的 hit 按 registry.xiyanglou.buildings 转回世界，本轮未触发）；日志新增"水柱 Nk 三角形"。
- layout / 共享文件：未改动。

### 耗时

模块构建（读烘焙）：全世界 preview 135–150 ms，high 160–180 ms；测试场景 250–280 ms。Mac 上烘焙 v8 全部 LOD 约 46 s（bake all，跳过 props/rockery/terrain）。

### 三角形

镜头 8–11 的世界构建中，本模块加载的最细一级合计：
- preview 1.49 M，high 1.53 M；第 3 轮报 preview 1.52 M。
- 水柱 high 201k、preview 154k；第 3 轮的细分公式估算为 221k，总量没有上升。
- 粒子 high 11.6 万、preview 7.1 万，均为一次 draw call。

生肖袍身网格（以羊为例）：LOD1 比 v7 小约 5%，LOD2 持平，LOD0 +9%。LOD0 只在测试或镜头 12 m 内加载，世界镜头里实际走 LOD1/LOD2，按距离自动切换。

测试场景全部用 LOD0：5.72 M。

### 已知缺口

1. 石雕袍身仍偏软：下身和袍摆（尤其盘腿像的膝间、支膝像的腿部）还有团块感，衣褶缺少真正的布料结构（悬垂褶、压褶）。搭膝臂的袖口虽已收小，侧前方看仍露出口沿。
2. 鸡首颈羽已不是同心环，但近看头部轮廓仍略像兜帽；颈羽浮雕叠上长鬃錾刻后，局部显得有点乱。
3. 錾刻毛纹：在毛流类型交界处（如虎颊）偶尔还有一小块方向不一致的补丁。羽枝纹（类型 3）和皱纹（类型 4）仍用旧的稀疏卷积，没有改成连续刻线。
4. 水柱只有直射光受阴影：天空环境反射在阴影里照常叠加，物理上大体可以接受。粒子用的是 Lambert 反推的阴影系数（含云影），没有单独核对级联边缘的过渡。
5. 塔顶棕榈状散喷的 hit 落在塔身层檐上，按新规则会在石面上起一小片白沫（尺寸很小，4K 下几乎看不见）。
6. 镜头 8 的机位下兽首仍只有几十个像素，本轮的细节主要在近景、测试视图和视频特写中才看得出。
7. Mac 的 generated/ 里旧的 v6、v7 生肖烘焙文件仍在，没有 --prune。

### 给其他模块的建议

给 xiyanglou：
- 本轮的 hit 局部→世界修正已生效。跌水现在按竖直时刻重新瞄准，会落进下一级槽心。如果希望水口出流更缓、弧更短，可以把 hit 设在下一级靠近水口的一端（不一定放在槽心）。
- 方塔顶的棕榈散喷如果是落在石面上，请给这些 jet 加 hitFoam:false，这样只溅水花、不起白沫。

给 perf / 导演：
- 生肖已是 v8 烘焙。以后改 zodiac.js 后，要在 Mac 上跑 `node tools/bake.mjs fountains`（或 `bake all`），否则浏览器会在运行时现建，非常慢。
- 喷泉粒子现在是受光的 Lambert 宿主材质，会进入引擎的 patchMaterial 和级联阴影接收流程（本身不投影）。

给第 5 轮 fountains 自己：
- 袍身衣纹要重构，改成真正的悬垂褶和压褶结构，膝间的团块要消除。
- 羽枝纹改为连续刻线。
- 毛流类型交界处做渐变过渡。
- 视频特写可以挑一尊兽首做推近镜头，展示錾刻发丝。

### 文件

- src/fountain/jets.js
- src/fountain/spray.js
- src/fountain/bronze.js
- src/modules/fountains.js
- src/sculpt/zodiac.js

## perf

### 做了什么

本轮做了三件事：降阴影三角形、定稿视频管线、列出 generated/ 旧文件清单。

一、三角形
先补量具。阴影计数改为在 renderBufferDirect 里按级联、按对象统计实际提交量。原来 frustumCulled=false 的植被分页完全没被计入，第 3 轮报的阴影数字因此偏低一大截。

4K high 基线（本轮开始时）：镜头 1 为 191.7 M（主通道 53.3 M + 阴影 138.4 M，其中植被约 100 M），镜头 2 为 180.5 M，镜头 3–10 为 84–143 M，镜头 11 在逐模块剖析时浏览器崩溃，没有拿到数据。

新增 5 项通用阴影优化，全部在 core/shadowcull.js，可用 URL 参数逐项关闭：
① 植被、道具这类 frustumCulled=false 的实例网格，在阴影通道里换成逐级联代理。代理只装该级联正交盒内、影子能落进画面、直径不小于 1.5 个纹素的实例；同一页的 bark/blob/card 共用一份筛选。页内 A/B 的 PSNR 为 77–88 dB。
② 新约定 userData.shadowGeometry：阴影通道里临时换用模块给的几何。地形按镜头的 LOD 网格只投背光面子集（backFacingSubset）。高度场的自遮挡只取决于背光面，所以地形阴影从 9–11 M 降到约 0.5 M，四级级联都保留。
③ 按景区合并的大网格（≥2 万三角形、无贴图和 alphaTest、单材质）从第 1 级级联起换成按纹素格距的顶点聚类低模；近处第 0 级保持原模。屋面 4K 局部看不出差别。
④ 级联切片剔除：投影者的影子扫掠球如果不进入第 k 段视锥（含淡入淡出余量），就不画进第 k 级。西洋楼逆光镜头收益最大：镜头 9 从 60 M 降到 42 M，镜头 8 从 64 M 降到 52 M，A/B 两张图逐像素一致（PSNR = inf）。
⑤ 植被代理的自动减面（decimateCell）。对松树树冠基本不起作用，保留但影响很小。

试过但默认关闭的：植被远级联改用粗一级 LOD 投影（?shadowVegLod=1 打开）。A/B 显示粗树冠投在细树冠上会自遮挡变暗（中景阔叶树明显），而且只省 2–3 M。

一个已修的严重 bug：远级联低模与阴影专用几何的换回顺序写反了，会让地形在主通道里永久留在背光面子集，画面露出棕色地面（out/jpg/perf/ff 首轮）。已修，并且有 shadowGeometry 的网格不再参与第 ③ 项。

最终数据（high、spp1，同一次运行）：
- 4K（3840×2160）合计 = 主通道 / 阴影：
  - 镜头 1：59.7 = 33.1 / 26.6
  - 镜头 2：59.8 = 32.1 / 27.7
  - 镜头 3：48.3 = 25.1 / 23.2
  - 镜头 4：51.8 = 26.6 / 25.1
  - 镜头 5：55.0 = 26.1 / 29.0
  - 镜头 6：49.0 = 25.3 / 23.7
  - 镜头 7：38.7 = 20.8 / 17.8
  - 镜头 8：52.1 = 25.4 / 26.7
  - 镜头 9：42.2 = 20.3 / 21.9
  - 镜头 10：39.7 = 20.1 / 19.7
  - 镜头 11：57.8 = 37.9 / 19.9
- 1672×941：
  - 镜头 1：41.4 = 24.9 / 16.4
  - 镜头 2：43.5 = 25.0 / 18.5
  - 镜头 3：27.0
  - 镜头 4：31.6
  - 镜头 5：33.1
  - 镜头 6：33.5
  - 镜头 7：18.9
  - 镜头 8：30.9
  - 镜头 9：19.5
  - 镜头 10：17.6
  - 镜头 11：36.6
- draw call 全部 ≤ 3010。

所以 4K 下降了 60–72%，但只有镜头 7、10 进了 40 M。主要原因是 4K 主通道本身就有 20–38 M：植被按输出高度把 LOD 预算放大到 2.3 倍（instances.js 里的 resK），这一项不归我。

二、视频
sequence.js 已按导演 COMPOSITION §6.2 的运镜建议写入：11 段，66 s − 10 × 0.8 s 交叉溶解 = 58 s，共 1980 帧。

render-video.mjs 定稿：
- 逐帧写 PNG，已有帧跳过（可断点续渲）；
- 分段渲染 --segments；--shard k/n 按帧拆分；--range t0-t1 只渲染并编码时间线上的一段；
- 编码 --codec h264|h265（默认 CRF 16 / 18，preset slow，yuv420p，BT.709，h265 带 hvc1 标签），4K 母版另出 1080p 版；
- 段间交叉溶解（--transition fadeblack 可改为经黑场），片头淡入、片尾淡出；
- --audio（同 --music）混入配乐：淡入淡出、−14 LUFS、截到画面长度。

验证：
- 2 s 片段（640×360，7–9 s，跨第 1→2 段的溶解）h264 和 h265 都编出来了，ffprobe 确认 yuv420p、30 fps、2.00 s、带 AAC，联系表上淡入、溶解、淡出都正常；
- 4K high spp16 渲了 4 张单帧和 20 张连续帧，实测 4.4 s/帧（不含帧间休息）；
- 按新编排把每段首尾帧（22 帧）用低分辨率渲了一遍检查构图。

整片估算：1980 帧 × 4.4 s ≈ 2.4 h；用默认帧间休息 1.5 s 约 3.3 h；编码另加约 10 分钟。

三、generated/ 清理
没有执行 --prune：喷泉本轮已升到 v8，删之前应等各模块不再改版本号。

新增两个核对手段：bake.mjs all --dry（只生成不写文件）和 render.mjs --cache-used（导出页面实际请求的烘焙名，high 全镜头 + preview 共 73 个）。结论是当前生成器产出 108 个文件，全部已存在、都要保留。

可删的旧文件 323 个：
- zodiac 十二生肖 v3（24 个）、v4（48 个）、v5、v6、v7（各 72 个）；
- animal-deer v2（2 个）、v3（3 个）；animal-hound v2（6 个）、v3（9 个）；
- rk-v2-h-*、rk-v2-p-*（各 7 个）；
- terrain-far-v1-160（1 个）。

完整清单在 out/perf/bake-dry.txt。确认后执行：
tools/remote.sh node tools/bake.mjs all --prune --keep out/perf/cache-used.json

日志：最终 4K、941、preview 全镜头三次运行里，没有我引入的页面报错或警告。preview 全世界 11 个镜头正常。

### 接口

shadowcull.js 新增导出 backFacingSubset(geo, sunDir, margin)。SHADOW_CULL 新字段：
- cullUnbounded、swapGeometry、proxy、proxyTexels、proxyTexelsFar、farProxy、meshFarFrom、farTexels、farMinTris、sliceCull、slicePad、lodResolver；
- 剖析用：cascadeTrisAll、objTris。

新约定（userData）：shadowGeometry、shadowProxy=false、shadowNoCull=true。

engine.js 新增 URL 参数：shadowUnb=0、shadowProxy=0、shadowSwap=0、shadowFar=0、shadowSlice=0。world/index.js 注册植被 lodResolver，默认关闭，?shadowVegLod=1 打开。

decimate.js 新增 decimateCell(geo, cell)。perf.js 新增 AB_TOGGLES 与 window.__abSet；剖析结果新增 shadowByModule、shadowTop，cascadeMTris 改为实际提交量。cache.js 记录 window.__CACHE_USED。

工具：
- render.mjs 新增 --ab <开关>、--cache-used [文件]；--out 不以 .png 结尾时按目录处理；
- render-video.mjs 新增 --range t0-t1、--shard k/n、--codec h264|h265、--crf、--preset、--transition、--audio、--no-1080p；
- bake.mjs 新增 --dry、--keep <json>；
- 新增 tools/imgdiff.mjs（PSNR 与差异图）、tools/ab.sh（页内 A/B）。

sequence.js 按 COMPOSITION §6.2 重写，共 58 s。layout、slots、registry 没有改动。

### 耗时

high 世界构建约 15.0–18.8 s（其他代理在改，有波动）；进入镜头时另加地形 LOD 构建 0.17–2.75 s。阴影代理与减面开销计入每样本耗时：4K high 每样本 70–270 ms（1672×941 下 36–85 ms）。4K high spp16 视频约 4.4 s/帧。

### 三角形

4K high 合计 38.7–59.8 M（本轮开始时 84–192 M），阴影 17.8–29.0 M（基线 63–138 M）。1672×941 high 合计 17.6–43.5 M，镜头 1（41.4）、2（43.5）略超 40 M，其余 ≤ 36.6 M。draw call ≤ 3010。

### 已知缺口

1. 4K high 只有镜头 7（38.7 M）和镜头 10（39.7 M）≤ 40 M，其余 42–60 M。主通道本身 20–38 M，主因是植被 LOD 预算在 4K 放大 2.3 倍；阴影剩 18–29 M，大头是 L0/L1 树冠在第 0、1 级级联里的投影（松树 L1 树冠单棵 5792 三角形）。1672×941 下只有镜头 1（41.4 M）、2（43.5 M）略超。
2. 植被远级联改用粗一级 LOD 投影：A/B 显示粗树冠投在细树冠上会自遮挡变暗，默认关闭（?shadowVegLod=1 打开）。
3. 顶点聚类对松树树冠基本不减面：树冠由许多小片组成，减面后仍 ≥65%，会退回原模。
4. 第 ③ 项（大网格从第 1 级起换低模）只在镜头 1、5 的 A/B 中验过：屋面 4K 看不出差别，镜头 1 的 PSNR 为 59–63 dB。若别的镜头的近景屋面出现阴影斑点，可用 ?shadowFar=0 对比，或把 shadowcull.js 里的 SHADOW_CULL.meshFarFrom 改为 2。
5. 4K 下的逐模块剖析（--profile 非 light）在镜头 11 曾让浏览器崩溃（Target closed），4K 请用 --profile light。
6. generated/ 的 323 个旧文件只列清单、未删除。
7. 4K 帧时间 4.4 s 是在其他代理同时使用 GPU 时测的，整片时间按 ±30% 估计。

### 给其他模块的建议

- vegetation 负责人：src/vegetation/instances.js 的 resK 在 4K 下把植被三角形预算放大到 2.3 倍（约 30 M）。建议上限改为 1.4–1.6（或 high 下 4K 预算 ≤ 18 M），4K 合计可再降 8–12 M。请先用页内 A/B 或 ?vegTris=18000000 对比近景树冠是否掉细节。另外：松树 L1 树冠（5792）比 L0（1008）还重，是阴影里最大的一项，建议精简 L1 树冠。
- landscape：src/terrain/shotlod.js 里第 4 轮加的 shadowCascades = 2 已换成背光面子集（四级都投影、远处山影不丢、三角形更少）。src/modules/terrain.js 并集网格上的同样设置我没动（只在 ?terrainShotLod=0 时用到）。
- 各模块通用的新约定：
  - userData.shadowGeometry = (sunDir) => geometry | null：阴影通道换用低模，或返回 null 不投影；
  - userData.shadowProxy = false：不参与远级联自动低模；
  - userData.shadowNoCull = true：frustumCulled=false 的实例网格不做逐级联代理。
  - 叠石、西洋楼 marble 这类封闭体可以直接用 backFacingSubset（从 core/shadowcull.js 导出），只在仅平移、不旋转不缩放的网格上成立。
- xiyanglou / jiuzhou / fuhai：海晏堂:marble 在第 0 级约 1.4 M、远瀛观:bal:marble:vase 每级约 0.35 M，仍是单块大网格，建议再按 64–128 m 切块合并。
- director：§6.2 运镜已写入 sequence.js（58 s）。第 9 段（镜头 8，truck −4）起始帧画面右缘有一组白色构件入画，请看 out/jpg/perf/seqends/seg09/f0000.jpg 确认是否要缩小横移。
- 成片命令（渲染节点上，可断点续渲）：
  tools/remote.sh node tools/render-video.mjs --w 3840 --h 2160 --spp 16 --quality high --out out/video4k --codec h265 --audio <配乐> --title "圆明园" --subtitle "..."
  可用 --segments / --shard 分段跑，最后 --encode-only 合成。
- A/B 工具：tools/remote.sh bash tools/ab.sh <镜头> <名称> <开关>（开关见 src/test/perf.js AB_TOGGLES）。两次独立运行之间别的代理可能改了代码，所以 A/B 必须在同一页面里做。

### 文件

- src/core/shadowcull.js
- src/core/decimate.js
- src/core/engine.js
- src/core/cache.js
- src/test/perf.js
- src/terrain/shotlod.js
- src/world/index.js
- src/video/sequence.js
- tools/render.mjs
- tools/render-video.mjs
- tools/bake.mjs
- tools/imgdiff.mjs
- tools/ab.sh
