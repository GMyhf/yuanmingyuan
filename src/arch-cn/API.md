# arch-cn：中式木构库 API

归属：chinese-arch 代理（代号 arch）。其他模块 `import * as ARCH from '../arch-cn/index.js'` 使用，**不要修改本目录**；
需要新参数/修 bug 请在报告里提。导出签名保持向后兼容（只增不改）。

## 通用约定
- 单位米；局部坐标 y 向上，**正面朝 +Z**，原点 = 台基中心的地面（建筑底面）。
- 所有 `build*()` 返回 `THREE.Group`，内部每种材质一个 Mesh（材质全局共享）。
  `group.userData`：`footprint`（`{hw, hd}` 半宽/半深，或 `{r}`，或路径型 `{path:[[x,z]…], width}`）、
  `height`（屋脊顶/宝顶高）、`eaveY`、`triangles`、`kind`、`slots`（局部坐标的挂点，见下）。
- 放置：`ARCH.placeOnSite(engine, group, [x, y, z], heading)`——设置位置与朝向（heading = 罗盘角，正立面朝向，
  180 = 朝南），并登记 `engine.footprints`、发布 `engine.slots`。然后 `engine.add(group)`。
  也可以自己设 `group.position / rotation.y = headingToRotY(heading)`。
- **批量**：一个院落几十座建筑时，全部放好后 `const merged = ARCH.mergeByMaterial(groups, { name })`，
  再 `engine.add(merged)`（不要再 add 原 groups）。几十座建筑 → 十来个 draw call。
  先 placeOnSite（登记占地/挂点）再合并。
- 共同参数：`rng`（`engine.rng('label')` 或任意种子字符串/数字；同类建筑传不同种子就会有细节差异：柱高、
  屋面举架、起翘、门扇棂心样式、门扇开合）、`detail`（0..1，传 `engine.quality.detail`；越小几何越简）、
  `lod: 'far'`（远景：不生成筒瓦实体、椽子、走兽，三角形约降到 1/4，着色器仍画瓦垄）。
- 确定性：不用 Math.random / Date。

## buildHall(o) —— 殿、堂、轩、馆、门殿
```js
ARCH.buildHall({
  bays: [4.5, 3.9, 3.6],        // 半列表：明间、次间、梢间…（自动对称 → 5 开间）；或数字（开间数）+ bayWidth
  depth: 12,                     // 进深（前后檐柱中距）
  columnHeight: 4.2,             // 檐柱高（默认 明间×0.8）
  porch: 1.6,                    // 前廊深（0 = 门窗直接在檐柱间）；默认：面阔>8 且进深>6 时自动 1.2~2.2
  roof: 'juanpeng_xieshan',      // xieshan | wudian | juanpeng_xieshan | yingshan | juanpeng_yingshan | xuanshan | juanpeng_xuanshan | luding
  tiers: 1,                      // 2 = 重檐（外圈回廊 + 下檐，内圈金柱承上檐）
  storeys: 1,                    // 2 = 两层楼阁（下层 + 腰檐 + 平坐栏杆 + 上层；upperHeight、doors2 可选）
  tiles: 'grey',                 // grey | yellow | green | blue | purple | black | 'yellow_green_edge'（黄剪边绿心）| {field, edge}
  dougong: 'none',               // none | sandou | wucai | qicai
  painting: 'suzhi',             // hexi 和玺 | xuanzi 旋子 | suzhi 苏式 | plain 素（默认按斗拱等级）
  platform: { height: 0.6, material: 'bluestone', balustrade: false, steps: 'front' },  // material: marble|bluestone|brick；steps: front|both|all|none|[{side,at,width}]
  doors: { front: 'mixed', back: 'wall', sides: 'wall' },  // doors|windows|mixed(明间门、余窗)|wall|open|gate(实榻大门)|gatemid
  lattice: 'red',                // 'green' = 绿边框槅扇
  columnColor: 'red', plaque: true, beasts: 5,
  rng, detail, lod,
})
```
返回的 slots：`plaque`（匾额中心）、`lion`（踏跺两侧石狮位）、`urn`（月台前角）、`lantern`（前檐角）。

## buildTower(o) —— 楼阁（第 2 轮新增，1~3 层）
```js
ARCH.buildTower({
  storeys: 2,                    // 1 | 2 | 3
  bays: [3.8, 3.4], depth: 9,    // 底层檐柱网（同 buildHall）
  heights: [3.3, 2.8],           // 各层柱高（默认 明间×0.85，逐层 ×0.85）
  lower: 'gallery',              // 'gallery' 周围檐廊（金柱圈装门窗）| 'open' 敞厅（只有柱 + 挂落 + 坐凳楣子）| 'closed'（门窗在檐柱上）
  gallery: 1.5,                  // 底层廊深（默认 进深×0.16，1.2~2.0）
  setback: 1.5,                  // 上层退进；数字或 [二层, 三层]（默认 二层 = gallery，三层 = 0）
  waist: true,                   // 腰檐（false = 上下天光式：楼板直接挑出，滴珠板 + 挑梁头）
  pingzuoH: 0.3,                 // 平坐层高（腰檐围脊顶 → 楼板底）
  balcony: { out: 0.12, pattern: 'wan', style: 'xunzhang'|'hua', frame: 'red', lattice: 'green', accent },  // 平坐栏杆（真实镂空）
  upperGallery: 0,               // 上层走马廊深（>0：檐柱间木栏杆 + 挂落，门窗退到金柱）
  seats: true, guaLuo: true, guaLuoPattern: 'bujin',   // 底层檐柱间坐凳楣子 / 挂落
  doors: [{ front:'mixed', back:'windows', sides:'windows' }, { front:'doors' }],  // 按层；或一个对象用于底层
  roof, tiles, dougong, painting, columnColor, platform, plaque, beasts, lattice, rng, detail, lod,   // 同 buildHall
})
```
- 结构：每层一圈檐柱（构架 + 斗拱）；层间 = 腰檐（skirt）+ 平坐（楼板、滴珠板如意齿、退进走马板 + 一排托木、四周木栏杆）+ 上层柱圈。
- `userData.floors` = 各层楼面高 `[y0, y1, …]`（局部）；`eaveY` = 顶檐；`height`；其余同 buildHall（slots: plaque 挂在顶层正面）。
- 典型：方壶胜境/畅襟楼 `{ storeys: 2|3, lower: 'gallery', tiles: 'yellow_green_edge', dougong: 'wucai' }`；
  上下天光 `{ storeys: 2, lower: 'open', waist: false, setback: 0, upperGallery: 1.4, roof: 'juanpeng_xieshan', columnColor: 'green', balcony: { style: 'hua', frame: 'green', lattice: 'red', out: 0.8 } }`。
- `buildHall({ storeys: 2, upperHeight, doors2 })` 仍可用：内部转交 buildTower（lower 'closed'、setback 0）。
- 三角形（preview）：两层灰瓦三开间约 11 万；三层琉璃五踩约 24 万。

## buildPavilion(o) —— 亭
```js
ARCH.buildPavilion({ shape: 'square'|'hex'|'oct'|'round', size: 4, columnHeight, tiers: 1|2,
  tiles, painting, columnColor, roof: 'cuanjian'|'xieshan'|'juanpeng_xieshan'（后两者仅方亭）,
  platform: { height: 0.45, material, steps: 1, balustrade }, seats: true, finial: 'gold'|'tile', rng, detail, lod })
```
`size` = 方亭柱中距 / 多边形外接圆直径（圆亭：16 面屋顶、8 根柱）。入口在 +Z。footprint = `{r}`。

## buildCorridor(points, o) —— 游廊（抄手廊 / 爬山廊 / 跌落廊 / 曲廊 / 靠墙单面廊）
```js
ARCH.buildCorridor([[x, z], …] 或 [[x, y, z], …],   // 中线折线；三元组的 y = 地坪高（爬山廊）
  { width: 2.4, height: 2.6, bay: 3.0, tiles: 'grey', painting: 'suzhi', columnColor: 'green',
    seats: 'both'|'outer'|'inner'|'left'|'right'|'none', floorH: 0.3, ends: true, rng, detail, lod,
    // 第 2 轮新增：
    corner: 'miter'|'cuanjian',      // 转角：搭交（两翼屋面按角平分面裁切，外角加角脊；默认）| 加转角攒尖
    climb: 'slope'|'step',           // 爬山廊：连续坡（默认）| 跌落廊（每间水平、逐间跌落，柱脚落到低侧地坪）
    heightAt: (x, z) => y,           // 二元点的地坪 / 跌落廊每间取地坪（推荐给爬山廊直接传 heightfield）
    foundation: 0.6,                 // 廊基下埋深（跌落时自动落到相邻低侧）
    wall: 'none'|'left'|'right'|'both'|'outer'|'inner',  // 单侧实墙（靠院墙的廊）；left/right 相对行进方向
    wallStyle: 'white'|'red'|'grey', windows: true, windowShapes: ['round','fan',…],   // 墙上什锦窗（每间一个，形状轮换）
    back: false,                     // 坐凳加美人靠（水边）
    guaLuo: true, guaLuoPattern: 'bujin', seatPattern: 'deng' })
```
坐标就是返回 Group 的局部坐标（通常直接用世界坐标，Group 不动）。`outer` = `right` = 行进方向右侧。
挂落、坐凳楣子、美人靠、什锦窗棂格都是真实镂空几何（lod 'far' 退化为色板）。
分段高程：`[[x, y, z], …]` 每个折点给地坪；或二元点 + `heightAt`。坡度变化大的山坡请用 `climb: 'step'`。
三角形（preview）：每 10 m 约 1.5–2 万（含挂落/坐凳棂格）；`lod: 'far'` 约 1/5。

## buildWall(points, o) —— 墙
```js
ARCH.buildWall([[x, z], …], { style: 'red'|'grey'|'white'|'tiger', height, thickness, capTiles: 'green',
  openings: [{ seg: 0, at: 6.0, type: 'moon'|'door'|'window', width, height, r, shape: 'square'|'round' }], detail })
```
red = 宫墙红墙黄瓦（下碱青砖），grey = 青砖墙，white = 粉墙，tiger = 虎皮石墙。墙帽两坡瓦顶 + 脊。

## buildGate(o) —— 门
- `{ type: 'chuihua', width: 3.2, depth: 2.6, height: 3.0, tiles, painting }` 垂花门（卷棚悬山、前檐垂柱莲瓣垂头、花罩、板门）。
- `{ type: 'gongmen', bays: [4.2, 3.6], roof: 'xieshan', tiles: 'yellow', dougong: 'sandou', … }` 宫门（= buildHall + 实榻大门、门钉、铺首）。
- `{ type: 'yuedong', width: 6, r: 1.1, wall: 'white' }` 月洞门（带圆洞的一段墙）。

## buildPaifang(o) —— 牌楼
`{ bays: 3|1, width: 4.2, sideWidth: 3.2, height: 5.5, tiles: 'yellow', painting: 'hexi', material: 'wood'|'stone' }`
三间四柱三楼（庑殿顶、五踩斗拱、匾、夹杆石；`braces: true` 加戗杆）。

## buildBridge(o) —— 桥
局部：桥身沿 X，y = 0 为两岸地坪，水面 `waterY`（默认 -1.2，即 GROUND − WATER_LEVEL）。
- `{ type: 'arch1'|'arch3', span: 14|28, width: 4.5, rise, material: 'marble'|'bluestone', balustrade: true }`
  石拱桥（券脸石、吸水兽、仰天石、雁翅、望柱栏板、抱鼓石）。`userData.deckY(x)` = 桥面高度函数。
- `{ type: 'flat', span, width, deckY }` 平桥（石板 + 桥墩 + 栏杆）。
- `{ type: 'zigzag', points: [[x,z],…], width: 2.2, deckY: -0.2, rail: 'stone'|'wood' }` 曲桥。
  `rail: 'wood'` = 镂空彩色木栏杆：`railPattern`（wan 卍字|bujin 步步锦|gui 龟背|ice 冰裂|huizi 回纹|yaxi 亚字|deng 灯笼框|zhi 直棂）、
  `railStyle`（'hua' 花栏杆整片棂格，默认 | 'xunzhang' 寻杖栏杆：上部净瓶、下部棂格）、`railFrame`（框架漆色，'red'）、
  `railLattice`（棂格漆色，'green'）、`railAccent`（柱头，'gold'）。

## buildPavingPath(points, o) —— 甬路
`{ width: 2.4, style: 'brick'|'paving'|'pebble'|'slab', heightAt: (x,z)=>y 或 y: 常数, lift: 0.03, curb: true }`
沿折线随地形的铺装带 + 牙子石。points 为世界 [x,z]（Group 不动）。

## 小木作（第 2 轮新增，src/arch-cn/joinery.js；全部写入 Kit，局部坐标）
- `woodRailing(kit, pts, o)`：木栏杆，沿折线 `[[x,y,z],…]`（y = 栏杆底，可倾斜 → 楼梯/曲桥坡段）。
  o：`height 0.95, postSp 1.5, style 'xunzhang'|'hua', pattern, cell 0.16, frame 'red', lattice 'green', accent, closed, endPosts, detail, lod`。
- `guaLuo(kit, xa, xb, yTop, z, o)`：挂落（倒挂楣子 + 两端花牙子），沿 x 从 xa 到 xb、上皮 yTop、在 z 平面；
  o：`h 0.38, pattern 'bujin', color 'green', frame, accent 'gold', matrix（放置变换）, detail, lod`。
- `zuoDeng(kit, xa, xb, y0, z, o)`：坐凳楣子（凳面 + 棂格 + 腿），o：`h 0.48, inward ±1（凳面伸向 ±z）, pattern 'deng', color, top, back（美人靠）, matrix`。
- `wallWithWindows(kit, xa, xb, y0, y1, o)`：带什锦窗的墙段，o：`thickness, wall 'whitewall'|'redwall'|'brick', base 'brick', frame 'bluestone',
  lattice 'green'|null, windows: [{ at, y, shape, size, pattern }], matrix`。形状 `SHIJIN_SHAPES`：round hex oct fan peach vase haitang plum square gourd diamond pomegranate。
- `latticePanel(W, H, { pattern, cell, bar, depth, seed, clip })` → 缓存的 MeshBuilder（棂格面板，x∈[0,W], y∈[0,H]）；
  `latticeSegments(pattern, W, H, cell)` → 线段；`shijinShape(shape, size)` → 轮廓。
- `clipBuilder(mb, [f…])`：按线性函数 f(x,y,z) ≥ 0 裁剪 MeshBuilder（游廊搭交用）。
- 石栏杆 `balustrade(kit, pts, o)`（parts.js）签名不变。

## 底层（需要时）
- `buildRoof(kit, R)`：直接生成屋顶（见 roof.js 头注释）。`Kit`：按材质分桶的几何收集器（`kit.mb('red')` → MeshBuilder，
  `kit.finalize()` → Group）。`materialFor(key)`：材质键 → 共享材质。
- `platform / balustrade / column / paintedBeam / dougongGeometry`：构件级函数（见 parts.js）。

## 材质族（src/materials/，只引用不修改）
- `glazed.js`：`tileMaterial({ field, edge })` 琉璃/布瓦；`tileSpec(name)`。
- `painted.js`：`paintedMaterial()` 彩画图集；`atlasRect(kind, name)`。
- `lacquer.js`：`lacquerMaterial({ color: 'red'|'green'|'dark'|'black'|'wood'|'blue'|'gold' })`。
- `brick.js`：`brickMaterial({ variant: 'grey'|'red'|'white'|'tiger'|'paving'|'path'|'pebble' })`（世界空间砌缝，
  地面铺装可直接给地形以外的平面用）。

## 性能参考（M4 Max，preview）
七开间重檐/斗拱大殿约 15–17 万三角形、构建 ~100 ms；五开间卷棚歇山约 4 万；方亭约 2.4 万；游廊每 10 m 约 1 万。
`lod: 'far'` 约降到 1/4。远处（> 300 m）的建筑请用 `lod: 'far'`、`detail: 0.4`。

## 测试
第三组（第 2 轮）：`--params set=3 --view 0..8`（楼阁 1/2/3 层、上下天光式敞厅楼、L 廊搭交、转角攒尖、跌落廊 + 什锦窗、
连续坡红墙爬山廊、曲桥镂空木栏杆）。
`node tools/render.mjs --test arch_cn --view 0..6`（第一组：七开间歇山、卷棚歇山、游廊、垂花门、重檐八角亭、方亭、三孔拱桥、曲桥、牌楼、宫墙、月洞门）；
`--params set=2 --view 0..4`（重檐庑殿、硬山、卷棚硬山、悬山、盝顶、宫门、六角亭、圆亭、两层楼阁、远景 LOD）。

## v2 细部说明（第 2 轮）

- **走兽 / 正吻**：`roof.js` 在 detail ≥ 0.9 且非 far 时用 `beasts.js` 的 SDF 网格（仙人 + 龙凤狮天马海马狻猊押鱼獬豸斗牛行什，按 `BEAST_ORDER`；垂兽、正吻带张口龙头、卷尾、背兽、剑把）；detail < 0.9 用低分辨率 SDF；far 仍用旧的拉伸体。网格按种类缓存，API 不变。
- **斗栱**：按斗口制，`dk` 默认 `max(H/44, 面阔/62)`，夹在 0.075–0.15 m；新增撑头木一层。可在 `buildFrame` 选项里传 `dk` 强制统一（楼阁各层共用首层斗口）。
- **石栏杆**（`parts.js balustrade`）：望柱头（方座、束腰、八瓣仰莲、火焰宝珠）、柱身海棠池线、华板起框 + 凸心、盆唇、荷叶净瓶、八角寻杖。签名不变；detail 低时自动省去瓶与雕饰。
- **彩画图集**（`materials/painted.js`）：和玺金龙改为渐细龙身 + 鳞 + 背鳍 + 三爪足 + 张口龙头 + 火焰珠；旋子为退晕逗号瓣二路瓣 + 头路瓣 + 旋眼螺旋 + 四角栀花；苏式包袱跨檩垫枋三段，包袱心青绿山水（远山皴线、舟、松、亭、飞鸟）或花鸟（折枝花 + 小鸟），找头加聚锦（圆光 / 扇面 / 海棠）。图集布局与 `atlasRect` 不变。游廊檩改为按间分段，每间一幅包袱。
- **棂心 LOD**：`woodRailing / guaLuo / zuoDeng / wallWithWindows` 在 detail < 0.9 时格眼放大 1.4 倍（三角形减约 30%）；far 仍只用平板。

## v3 细部与新增选项（第 3 轮，全部向后兼容）
- **台基** `platform: { sumeru: true|false }`：默认 `material==='marble' && height>=0.9` 时自动做须弥座（圭角、下枋、下枭仰覆莲瓣、皮条线、束腰玛瑙柱子、上枭、上枋，转角马蹄柱）；`lod:'far'` 或 detail<0.42 时退为平直陡板。普通台基增加角柱石。
- **石栏杆** `balustrade(kit, pts, { lod, det })`：远景只出地栿 + 素望柱 + 栏板 + 寻杖；近景 Catmull-Rom 平滑净瓶、华板双层起框（det>0.85）、抱鼓石鼓面圈与鼓心。
- **翼角组件**（roof.js `cornerAssembly`，自动）：老角梁（青）+ 仔角梁（绿，梁头万字）+ 套兽（SDF 雕塑）+ 风铎（铜钟、钟舌、风摆，detail>0.3）。远景套兽退为方块、无风铎。
- **正吻 v3**：清式大吻（张口吞脊、卷尾、背兽、剑把、爪、鳍）；**勾头/滴水**：勾头圆当做贴图浮雕（联珠、旋纹），滴水改为如意形垂尖，近景法线浮雕。
- **彩画图集**：画布 4096²（逻辑坐标仍 2048，`atlasRect` 不变）；掩码 R 通道 = 浮雕高度，近景（<45 m）做沥粉贴金/棂条/边梃凹凸。和玺龙重画（S 形龙身、脊鳍、四足四爪、龙头、火焰珠，枋心二龙戏珠，藻头升降龙）；旋子找头按"一整二破"。
- **Kit 材质键** 新增 `'white'`（白漆，用于白色平座栏杆等）与 `'bronze'`。lacquer 新增 `white`。
- **游廊** `buildCorridor(pts, { stepped: true })` 等价 `climb:'step'`（跌落廊）。
- **桥木栏** `buildBridge({ rail:'wood', railHeight, railPostSp, railCell, railBar })` 细栏选项；joinery 面板 `bar` 可设棂条宽。
- **LOD 建议**：<60 m `detail:1`；60–200 m `detail:0.5`；>200 m `lod:'far'`。瓦垄、斗栱、栏杆、须弥座、雕塑均随 detail/lod 降级。
- **测试**：`?module=arch_cn&set=4`（views 0–10）：总览、翼角仰视、正吻、垂脊走兽、斗栱和玺、槅扇、台基转角、瓦面、旋子、苏式、卷棚山面。

## v4（第 4 轮，全部向后兼容）
- **多边形楼阁** `buildTower({ plan: 'hex'|'oct', size, storeys, … })`：六角 / 八角平面（自鸣钟楼、多宝琉璃楼阁）。
  `size` = 底层檐柱外接圆直径（默认 9，bays/depth 忽略）；其余参数同 buildTower：`heights`、`lower: 'gallery'|'open'|'closed'`、
  `gallery`、`setback`、`waist`、`pingzuoH`、`balcony`、`upperGallery`、`seats`、`guaLuo`、`doors`（front/back/sides）、`roof` 忽略（顶层恒为攒尖 + 宝顶，
  `finial: 'gold'|'tile'`、`finialH`、`k1` 可调）、`tiles`、`dougong`（角科沿角平分线 + 两向）、`painting`、`columnColor`、
  `platform: { height, material, balustrade, steps: 'front'|'both'|'all'|'none' }`、`rng`、`detail`、`lod`。
  正面（入口边）朝 +Z。userData 同 buildTower（floors、eaveY、height、slots、footprint `{ r, hw, hd }`）。
  例：自鸣钟楼 `{ plan:'hex', size: 8, storeys: 2, tiles: 'yellow_green_edge', dougong: 'sandou', painting: 'xuanzi' }`（约 9 万三角形，preview）；
  八角三层 `{ plan:'oct', size: 9, storeys: 3, tiles:'green_yellow_edge', dougong:'wucai', painting:'hexi' }`。
- **平坐**（矩形与多边形楼阁）：滴珠板改为彩画长条（图集 `dizhu.0/1`：绿地青如意 + 金线）；原来的托木换成**平坐斗栱**
  （一斗三升一排 + 平板枋，斗口按腰檐到楼板的空间自动取；空间不足或 detail ≤ 0.5 退回托木）。
- **斗形分层**：detail > 0.75 时斗做成斗耳 / 斗腰 / 斗底三段（斗底两段内收成鰤），坐斗斗耳开十字槽；detail < 0.6 时斗退为单个棱台。
  `dougongGeometry(kind, dk, pal, grade, corner, hq)`：hq = true | false | 'lo'。
- **正吻 / 垂兽**：改为"雕刻板"造型（扁平琉璃构件 + 两级倒角 + 两面浮雕：怒目、粗眉、双角、鼻、须、唇线、鳞、龙爪、尾涡分节；剑把、背兽）。
  轮廓锐利；三角形 q1 约 3.5k（原 SDF 9.8k）。走兽仍为 SDF。
- **和玺龙**：龙身加粗、起伏更大（约 1.3 个波）、龙头加大、四足伸展，不再像"爬行的蜥蜴"。
- **琉璃**：紫琉璃改为 ref5 的灰紫 `[0.085, 0.054, 0.08]`（粗糙度 0.34）；绿琉璃压深 `[0.042, 0.15, 0.062]`；清漆层减弱（俯视不再泛薄荷色）；
  黄琉璃釉色不均：每块瓦上淡下深的流釉、个别釉薄发白 / 火候高偏橙、成片批次色差与中频斑驳。
- **园墙** `buildGardenWall(points[[x,y,z]…], { style:'tiger'|'grey'|'white', height 3.6, thickness 0.9, capTiles, gates:[{ at, heading?, bays?, tiles?, detail?, lod?, name? }], gaps, skip(x,z), chunk, step, detail, lod })`：
  数公里级的随地形园墙（墙身收分、冰盘檐、两坡布瓦墙帽 + 清水脊，瓦垄由着色器画），门楼为三开间歇山门殿（实榻大门）。
  返回 Group：children = 墙块（按 chunk 米分块，便于剔除）+ 门楼；userData `{ length, gates:[{pos, heading, group}], runs, triangles }`。每 10 m 约 26 三角形。
  世界里的园墙由 changchun 模块（src/sites/changchun/gardenwall.js）沿 gardenSD = −2.5 生成，`?gardenWall=0` 可关。
- **阴影**：材质键 `painted`（梁枋、斗栱、槅扇、挂落）、`dark`、`paving`/`path`/`pebble` 的网格不再投影（都在屋檐阴影里或贴地），
  `userData.castShadow = false`（Kit.finalize 与 mergeByMaterial 都会设；`{ castAll: true }` 恢复）。山花板改用 `painted:cast`（同材质，投影）。
- **LOD 再压**：筒瓦截面 det<0.95 用 5×det 段、沿坡非均匀分段（檐口端密）；中景（detail < 0.6）石栏杆用简化版、木栏杆 / 挂落（< 0.55）用色板。
  七开间和玺殿：detail 1 = 306k，detail 0.5 = 95k（原 154k），far = 12k；三层楼阁 590k / 273k（原 326k）/ 26k。
- **测试**：`?module=arch_cn&set=5`（views 0–6：全景、六角楼、八角三层楼平坐、紫琉璃、绿/黄琉璃俯视、园墙门楼、斗形仰视）；`&tris=1` 打印三座样板建筑分 LOD、分材质的三角形数。

## v5（第 5 轮，全部向后兼容）
- **圆边挤出** `pillow(mb, pts, t, r, segs, { zc, front, back, sharp, uv, aux })`（beasts.js 导出）：二维轮廓沿 z 挤出，侧壁 + 四分之一圆倒角过渡到正反面，
  倒角与侧壁法线平滑；`r` 可为逐顶点数组（带状轮廓按半宽给 → 截面近似圆管）；`sharp`（cos 阈值，默认 0.35）以下的折角分开法线（锯齿、剑尖不被抹圆）。
- **正吻**：吻身、龙头、吻尾、背鳍、剑把、角、眉、须、鳞、龙爪全部改用圆边挤出；吻尾涡卷截面近乎圆管、法线平滑，不再是分段直板拼成的"积木"。
  三角形 q1 约 7k / q0 约 2.4k（第 4 轮 3.3k / 1.3k）。缓存键 `w5:`。
- **垂兽 / 戗兽、套兽、背兽**：同一套圆边雕刻语言（龙头侧影共用正吻 HEAD 轮廓）。套兽 = 方筒套口 + 口朝外的厚龙头 + 两侧眼珠眉棱 + 后掠双角 + 鬃卷
  （q1 约 2.8k）；第 3 轮 SDF 套兽保留为 `taoshouMeshSDF()`。
- **走兽**：SDF 造型保留（细节平滑度与圆边正吻一致），每只坐在一块圆边方座上（实物为连烧的筒瓦座），三角形与第 4 轮持平。
- **翼角**：近景（detail ≥ 0.9）老角梁梁头做"霸王拳"（端面三道凸弧、两道凹口，圆边挤出，青色）；中景仍为下抹斜方梁。
- **sweep 端面方向修正**：`caps: true` 的端面统一朝外（earcut 输出方向不定，第 4 轮以前部分戗脊端头被背面剔除，仰视像一个空心方框）。
- **筒瓦**：近景截面 6 → 5 段、沿坡步长 0.72 → 0.8 m（法线平滑，4K 看不出棱）。七开间和玺殿 detail 1：348k（加圆边吻兽后）→ 315k；卷棚五开间 74k → 66k。
- **材质键 `yellow`**（lacquer.js）：暖黄漆（石黄 / 土黄，[0.42, 0.25, 0.055]，非金属）。曲桥花栏用 `woodRailing(kit, pts, { lattice: 'yellow' })`
  或 `buildBridge({ rail: 'wood', railLattice: 'yellow' })`；与 `gold`（鎏金、金属）区分。
- **琉璃 `greyDark`**（glazed.js）：旧布瓦（风化、积尘），园墙墙帽、水关用；鸟瞰下不再泛浅灰。`tileMaterial({ field: 'greyDark' })` / `capTiles: 'greyDark'`。
- **`buildPaifang({ lod: 'far' })`**：斗拱退为一条彩画斗栱带、不出雀替，楼顶用远景屋面（无筒瓦实体、无走兽），detail 自动 ≤ 0.4。
- **`buildWall({ lod: 'far' })`**：墙帽不出筒瓦垄实体（瓦面着色器仍画瓦垄）。
- **`buildHall({ plaque: 'outer' })`**：有前廊的殿也把匾挂到檐柱额枋下正中（柱列外 0.3 m），俯视不被廊下额枋遮挡；挂点 slots.plaque 同步。
- **水关** `buildWaterGate(p0, p1, { height 3.6, thickness 0.9, waterY 0, bed, style, capTiles 'greyDark', span 5, detail, lod, name })`：
  园墙跨河处的石砌券洞（等跨券、券脸石、分水尖、铁栅），券台以上接与园墙同式的墙身与墙帽。返回 Group（世界坐标），
  userData `{ kind:'watergate', arches, span, triangles, footprint }`。世界园墙（changchun/gardenwall.js）自动在沿线连续水面 3–70 m 处生成；
  当前三园园墙沿线没有河道穿墙（离水最近 11.8 m），所以世界里 0 座——河道穿墙时自动出现。
- **测试**：`set=4` 新增视角 11（翼角近景：套兽、仔角梁、老角梁霸王拳）、12（走兽近景）；任一测试集加 `tv=px,py,pz,tx,ty,tz,fov` 追加一个临时视角（编号 = 原视角数）。

## v6（第 6 轮，全部向后兼容；导出签名不变）
- **仙人骑凤重塑**（`beastMesh('xianren', q)`）：凤（鸡形）卵形躯干、挺胸、S 颈、冠与肉垂、收拢双翼、三束上翘尾羽、双足；
  仙人跨坐其背——袍摆覆背、双腿垂于翼外、上身略前倾、宽袖拱手、长须、幞头带展脚与后垂双带。原来的"锥形人身 + 小头"在侧面像尖锥。
  细模网格密度 1/25（粗模 1/12），三角形 q1 约 1.7k / q0 约 0.35k（第 5 轮 0.94k / 0.34k）。
- **走兽 SDF 网格化**：两遍平滑 + 一次投影回零值面（去掉 surface nets 的折痕和台阶），网格 1/22 → 1/18、粗模 1/14 → 1/12；
  q1 平均 1.53k → 1.04k、q0 0.57k → 0.44k，省下的三角形抵消仙人与正吻的增量。凤的双足加粗（粗模下不再悬空）。
  `DEF` 造型可自带 `cell: [q0, q1]`、`box: [min, max]`（目前只有仙人用）。缓存键 `b6:`。
- **正吻**（`wenMesh`，缓存键 `w6:`）：
  - 吻尾分四节、逐节变薄（0.42w → 0.22w），前一节的圆端压在后一节上；去掉平贴在圆面上悬空的节棱细条。
  - 吻尾鳍瓣：卷尾第一圈外缘 8 瓣（粗模 6 瓣）火焰形鳍瓣，尖端向卷尾根部后掠，比卷尾薄，从卷尾圆边里长出。
  - 吻身浮雕加深：错行鱼鳞铺满龙头以外的吻身（原来顶部只有 9 片），凸起 0.024，由上缘齐平到下缘最高，读成鳞鳞相压；
    龙爪放大（粗前臂 + 掌心 + 三趾张开）。
  - 浮雕贴合曲面：新增内部工具 `conform()`，按顶点到宿主轮廓的距离把浮雕沿 z 压到圆边倒角的实际高度
    （唇线、颚线、须、鼻、眉、鳞、龙爪不再悬出圆边、侧看不再像一根根小棍）；颚线上移，留在龙头轮廓内。
  - 三角形 q1 约 8.4k / q0 约 2.7k（第 5 轮 7.1k / 2.4k）。
- **垂兽 / 戗兽**：龙头圆边倒角 2 段 → 1 段（q1 1.89k → 1.76k）。
- **三角形核算**（全世界实例数：正吻 q1 46 / q0 28，仙人 q1 54 / q0 128，走兽 q1 146 / q0 312，垂兽 q1 170 / q0 288）：
  正吻 +71k、仙人 +41k，走兽 −110k、垂兽 −23k，合计约 −21k，4K high 三角形总量不升。
- **测试**：`?module=arch_cn&set=6` 脊兽陈列——仙人 + 十走兽 + 垂兽沿 z 排一列（高 1 m）、两只放大正吻（高 2.4 m）；
  views 0 侧面一列、1 3/4 前视、2 仙人侧面特写、3 正吻正面、4 正吻 3/4、5 仙人正面。日志打印 q0/q1 各件三角形数。

## v6b（第 6 轮补做，全部向后兼容；导出签名不变，只有材质色值与几何细节变化）
- **朱红漆**（lacquer.js `red`）：(0.36, 0.05, 0.03) → **(0.30, 0.034, 0.021)**，粗糙 0.42 → 0.46。褪色项原来是"提亮 + 偏粉偏橙"
  （`c × (1.35, 1.25, 1.2) + 0.02`），日光 + AgX 下整体读成橙粉；改为略降饱和、略发暗的旧漆色 `c × (0.92, 1.12, 1.1)`；
  棱边磨亮 `c × 1.35 + 0.015` → `c × 1.22 + (0.006, 0.002, 0.0015)`（不再往粉白抬）。褪色公式对所有漆色生效（绿漆略偏蓝、整体不再变亮）。
- **木色**（lacquer `wood`）：(0.20, 0.12, 0.07) / fade 0.5 → **(0.18, 0.115, 0.075) / fade 0.25**（偏棕灰的旧木）。
- **宫墙红**（brick.js `red` = 材质键 `redwall`）：(0.34, 0.075, 0.045) → **(0.19, 0.046, 0.028)**，粗糙 0.85 → 0.88。
  往赭红、低明度收（director §8 镜头 1 西墙、镜头 11 含经堂院墙）。镜头 1 西墙日照面屏幕色约 (246, 165, 136) → (180, 103, 85)。
- **绿琉璃**（glazed.js `green`）：(0.042, 0.15, 0.062) → **(0.05, 0.125, 0.066)**（饱和度约 −20%、明度约 −10%），粗糙 0.3 → 0.34；
  `GLAZE` 条目新增可选字段 **`cc`**（清漆层强度，默认 0.38；以场心釉色为准），绿琉璃 0.24——俯视不再像塑料。
  镜头 4 主殿屋面 HSV：s 0.27 → 0.21，v 0.63 → 0.51。
- **琉璃逐块釉色抖动**：每块瓦独立的 ±5% 色相摆动（偏黄 ↔ 偏蓝），叠加在原有明度/窑变抖动之上（所有上釉瓦）。
- **瓦垄明暗按像素足迹淡出**：法线凹凸原来按固定距离 25–140 m 淡出；改为按 `fwidth(uv.x)`（每像素跨过的瓦垄数）0.12–0.3 淡出——
  4K 下更远处仍有瓦垄明暗，预览分辨率下自动收掉、不闪；淡出之后板瓦沟颜色再压 16%，远处屋面保留瓦垄间的平均明暗。
- **鎏金**（材质键 `gold`，kit.js）：metal.js 默认色在天光反射下读成淡棕黄；kit 里改为 `goldMaterial({ color (0.86, 0.5, 0.12), dark (0.24, 0.12, 0.03), roughness 0.36 })`，
  缓存键 `cn:gold6`。宝顶、花栏 'gold' 棂格、净瓶、门钉都更饱和。
- **木栏杆远景色板**（`woodRailing` 在 `lod 'far'` 或 detail < 0.55）：棂格色板 aux.x 0.3 → 0.85，压暗约 40%（模拟镂空透出的暗底），预览下不再是整片亮色板。
- **戗脊"兽前 / 兽后"**（roof.js）：戗兽以前（檐角一段）截面收到 0.64；端头由一块齐头大方墩（截面 0.6）改为三步收分、微微上翘的圆鼻
  （近景 detail ≥ 0.9；中远景仍一步）；圆鼻与檐角第一圈截面下沿抬到屋面附近（`sweep` 新增 `o.floor(i)`）。仙人走兽改落在兽前段顶面。
  三角形：戗脊采样 20·det → 18·det，与圆鼻多出的截面圈抵消（近景持平，中远景每条戗脊少 1 圈）。
- **`sweep(mb, path, profile, { floor })`**（geom.js）：新增可选 `o.floor(i)`，第 i 圈截面纵坐标下限（未缩放坐标），端面同样生效。
- **斗拱金线与晕色**：`dougongGeometry` 的色块内缩 4 → 1.5 px（原来恰好裁掉色块四周 4 px 的金线 / 白粉线，4K 下斗拱是平涂色块）；
  只有构件正侧面（拱的 ±z 面、翘昂的 ±x 面）显示边线，顶面、底面、卷杀端面收进色块内部；中景 `hq 'lo'` 保持 4。
  彩画图集 `blueG / greenG / redG` 色块在金线内加一道 5 px 晕色（浅一色阶）。
- **彩画图集各向异性** 8 → 16（渲染器按硬件上限截断），掠射角下梁枋彩画更清楚。
- **测试**：`?module=arch_cn&set=7`：四座同形绿琉璃小殿 + 宫墙的颜色对照（v0 = 当前正式值；`cmp=1` 时 v1–v3 换候选色），视角 0 俯视、1 平视、2 自北。
- **远景地标**：万寿山、玉泉山的低模剪影由 landscape 在 `src/terrain/landmarks.js` 做了（`registry.terrain.landmarks`，约 2.5k 三角形），
  arch 这边不重复建，避免同一处出现两座佛香阁。

## v7 近景精模档（第 7 轮，全部向后兼容；镜头 1–11 几何与材质不变）

近景镜头（`src/world/shots.js` 的 `CLOSE_SHOTS`，12 起）的人眼高度精模。机制在 `close.js`：

- **生成**：`buildHall / buildTower / buildCorridor / buildPavilion` 入口经 `withClose(body, o, asRng, label)` 包装：
  原模型照常生成（随机数经 `recordRng` 录下，取值与原来完全一样），`group.userData.closeRebuild()` 用 `replayRng` 重放同一序列，
  以 `close: true, lod: 'near', detail ≥ 0.95` 再造一份——柱高、举架、门扇与原模型一致。
  调用方显式传 `close: true / false` 或 `kit` 时不包装（`close: true` 直接得精模，`false` 只出原模型）。
  `buildBridge` **不自动**挂 closeRebuild（九州拱桥由 jiuzhou/closeup.js 另做券石与贴皮，且调用方会改 aux 做旧），需要时显式传 `close: true`。
- **合并**：`mergeByMaterial(groups, { engine?, close? })` 对每座带 closeRebuild 的建筑算世界包围盒，`needsClose(box)` 为真
  （离某个近景机位 < `CLOSE_BUILD_R` = 50 m 且在其加宽视锥内，或贴近机位 < 8 m）才造精模，作为隐藏子节点挂在合并结果里，
  并记下原模型在各合并网格里的索引区间（`mesh.userData.closeRanges / baseIndex`）。`close: false` 关掉整套逻辑。
- **切换**：`bindClose(engine)`（幂等；placeOnSite / footprintTo / publishSlots / mergeByMaterial 传 engine 时自动调用）挂
  `engine.onShot` 与 `engine.onLodLock`：当前镜头 `shot.close` 为真且机位离建筑包围盒 < `CLOSE_SHOW_R` = 55 m 时显示精模，
  并给合并网格换一份剔掉原模型区间的索引缓冲（三角形不重复）；否则复原。成片锁档（非 close 段）按 `CLOSE_FILM_R` = 35 m。
  镜头 16 不参与（fuhai/closeup.js 自己按索引区间换码头精模，避免两套机制改同一网格的索引）。
- **未合并的建筑**：`closeLod(engine, group)`——需要时把精模挂成 group 的隐藏子节点，切换时隐藏原网格。
- **统计**：`closeStats()` → `{ entries, tris }`；每次进近景镜头 console 打一行 `[arch-cn] 镜头 N 近景精模：n/total 座建筑，x M 三角形`。
- **新导出**（index.js）：`closeLod, needsClose, bindClose, closeStats, CLOSE_BUILD_R, CLOSE_SHOW_R`；parts.js 新增 `carvedBoard(kit, outline, rim, spirals, stems, t, o)`
  （雕花板：挤出板 + 金色扫掠边框 + 两面凸起金色卷草带）。
- **Kit({ close: true })**：`red|green|dark|black|wood|blue|white|yellow|painted|painted:cast|gold` 自动换成带 `~c` 后缀的近景材质键
  （`materialFor('red~c')` 等），与原材质分开缓存；`kit.close` 供各部件分支判断。

精模内容（各生成器的 `kit.close` 分支）：

- **斗拱**：`dougongGeometry(..., hq = 'close')`（缓存键 `c`）：瓜拱 4 瓣、万拱 3 瓣、厢拱 5 瓣卷杀；斗欹 4 段内凹；翘头 4 折卷杀、昂嘴上翘、
  最上一层蚂蚱头（`armZ` 新参数 `top`）。垫栱板（攒档红板）加贴金三焰火焰（沥粉凸起 8 mm、空心勾边 + 小火苗）与板上下沿金线。
- **檐椽 / 飞椽**：檐椽改 12 段圆椽 + 椽头圆盘（`rafter(..., round)`）；卷棚游廊顶在脊部加通长罗锅椽。
- **雀替**：`queti` 精模走 `quetiClose`——卷云轮廓、金边、三个金色卷草与梗；游廊花牙子（joinery.js `guaLuo`）改 `carvedBoard`。
- **柱子**：32 段两截（柱根 0.5 m 单独一截），aux.w = 10 + 离柱根高度，供 lacquer 精模做柱根泥污与磨损。
- **汉白玉望柱头**（`balustrade` 在 kit.close 时）：28 段车旋、16 瓣双层仰莲（瓣中起脊）、连珠一圈、火焰宝珠六道螺旋火焰棱。
- **石拱桥**（`close: true`）：撞券错缝条石缝、券脸放射缝、拱腹纵横缝、拱顶吸水兽（`taoshouMesh`）。
- **材质**：`lacquerMaterial({ close: true })`（键后缀 `:c`）——蛇腹 / 龟背断纹（cgVoronoi3）、斑驳起翘掉皮露地仗、柱根泥污磨损、顶面积尘，
  法线按断纹高度求导；去掉原版等值线龟裂。`paintedMaterial({ close: true })`——另一张近景图集（同布局，额外用独立随机序列画包袱
  山水的皴擦、苔点、松针、水纹，花鸟的叶脉花瓣勾线；原图集不变），沥粉凸起加强，旧色剥落与细裂，法线淡出放到 30–90 m。
- **测试**：`?module=arch_cn&set=8`（`near=0` 只出精模）：正大光明式殿、游廊、单孔拱桥，x = 0 精模、x = −60 原模型；
  视角 0 檐下、1 廊内、2 斗拱特写、3 拱桥、4 廊柱特写。
- **三角形**：镜头 13 约 +0.8 M（5 座）、15 约 +0.75 M（3 座）、14 约 +0.05 M；镜头 1–11 不变（arch 各合并网格三角形与 r7base 逐键一致）。

## v8（第 8 轮）近景细节
都只在近景档出（Kit close 精模、或近景镜头里的材质切换），镜头 1–11 的几何与材质不变。
- 屋面：`tileMaterial({ field, edge, close: true })` 是近景版，加了瓦垄积尘、逐垄雨痕、苔斑和地衣、沟里的碎屑。布瓦近景版改用 physical 材质，粗糙度 ≥ 0.9、specularIntensity 0.45，仰看掠射时不泛天光。精模里 'tile:*' 键自动带 '~c'。另外，mergeByMaterial 的瓦面合并网格会登记到 close.js：任何近景镜头（含 16）里，离机位 220 m 以内的瓦面整体换成近景材质，三角形不变。
- 坐凳面：精模的 zuoDeng 凳面走 'seat:<漆色>' 键，即 `lacquerMaterial({ color, close: true, seat: true })`。效果是木纹（uv 以米计）、坐面成片磨穿露木、年轮沟里残留漆、顺纹细裂。远景的 'seat:<色>' 等同原漆色。
- 倒挂楣子：精模走 guaLuoLatticeClose。加仔边；步步锦改为风车式套方，套方内再套一圈小方，四根卡子连接；棂条面宽 1.3 cm。其他图案按格眼 8.5 cm 收细。
- 汉白玉栏板：精模的华板两面写 aux = (积尘, u, v, 7.4)，marble.js 画宝瓶、如意、卷云带和岔角云，并去掉第二道内框线；荷叶净瓶两面写 aux.w = 7.5，画颈箍、瓶腹云线和荷叶叶脉。纹样尺寸由屏幕导数反解，纹样小于约 25 px 时淡出为普通石面。
- 彩画：近景图集的大包袱心改为 landscapeClose 工笔青绿长卷。上段是群峰、云带和雁行，中段是中山与塔，下段是岸石、松、柳、亭、桥、渔舟和鱼鳞水纹。输出宽 ≥ 3000 px 时，近景图集的颜色画布自动用 6144²（closeScale），掩码画布仍是 4096²。
- 漆面近景断纹：线收细，覆盖面收小，压暗从 0.32 降到 0.2。
