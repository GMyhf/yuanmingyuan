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

## buildPavilion(o) —— 亭
```js
ARCH.buildPavilion({ shape: 'square'|'hex'|'oct'|'round', size: 4, columnHeight, tiers: 1|2,
  tiles, painting, columnColor, roof: 'cuanjian'|'xieshan'|'juanpeng_xieshan'（后两者仅方亭）,
  platform: { height: 0.45, material, steps: 1, balustrade }, seats: true, finial: 'gold'|'tile', rng, detail, lod })
```
`size` = 方亭柱中距 / 多边形外接圆直径（圆亭：16 面屋顶、8 根柱）。入口在 +Z。footprint = `{r}`。

## buildCorridor(points, o) —— 游廊（抄手廊 / 爬山廊 / 曲廊）
```js
ARCH.buildCorridor([[x, z], …] 或 [[x, y, z], …],   // 中线折线；三元组的 y = 地坪高（爬山廊）
  { width: 2.4, height: 2.6, bay: 3.0, tiles: 'grey', painting: 'suzhi', columnColor: 'green',
    seats: 'both'|'outer'|'inner'|'none', floorH: 0.3, ends: true, rng, detail, lod })
```
坐标就是返回 Group 的局部坐标（通常直接用世界坐标，Group 不动）。转角处两段屋面搭接。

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

## buildPavingPath(points, o) —— 甬路
`{ width: 2.4, style: 'brick'|'paving'|'pebble'|'slab', heightAt: (x,z)=>y 或 y: 常数, lift: 0.03, curb: true }`
沿折线随地形的铺装带 + 牙子石。points 为世界 [x,z]（Group 不动）。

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
`node tools/render.mjs --test arch_cn --view 0..6`（第一组：七开间歇山、卷棚歇山、游廊、垂花门、重檐八角亭、方亭、三孔拱桥、曲桥、牌楼、宫墙、月洞门）；
`--params set=2 --view 0..4`（重檐庑殿、硬山、卷棚硬山、悬山、盝顶、宫门、六角亭、圆亭、两层楼阁、远景 LOD）。
