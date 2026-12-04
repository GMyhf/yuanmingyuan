// arch_cn：中式木构库的展示/测试模块。build() 为空（世界里的建筑由 jiuzhou、fuhai 等模块用 src/arch-cn/ 生成），
// test() 在原点附近摆出构件库的代表性建筑：七开间歇山大殿、卷棚歇山殿、重檐八角亭、方亭、游廊、垂花门、
// 三孔石拱桥、曲桥（外加牌楼、宫墙、月洞门、甬路）。视角 0 近景、1 远景，2–4 各组近景。
import * as ARCH from '../arch-cn/index.js';

export async function build() {}

export async function test(engine) {
  const t0 = performance.now();
  if (engine.params.get('atlas')) {
    // 调试：直接显示彩画图集
    const { paintedMaterial } = await import('../materials/painted.js');
    const THREE = await import('three');
    const m = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ map: paintedMaterial().map }));
    m.position.set(0, 10.5, 0); m.userData.noPatch = true; m.material.userData.noPatch = true;
    engine.scene.add(m);
    return { views: [{ pos: [0, 10.5, 19], target: [0, 10.5, 0], fov: 56 }] };
  }
  const det = engine.quality.detail;
  const groups = [];
  const put = (g, x, y, z, heading = 180) => { ARCH.placeOnSite(engine, g, [x, y, z], heading); groups.push(g); return g; };
  if (engine.params.get('tris')) triReport(engine);
  // 开发用（第 5 轮）：tv=px,py,pz,tx,ty,tz,fov 追加为当前测试集的最后一个视角
  const tv = engine.params.get('tv');
  if (tv) {
    const v = tv.split(',').map(Number);
    const set = engine.params.get('set');
    const r = await (set === '8' ? testSet8 : set === '2' ? testSet2 : set === '3' ? testSet3 : set === '4' ? testSet4 : set === '5' ? testSet5 : set === '6' ? testSet6 : async () => null)(engine, put, groups, det, t0);
    if (r) { r.views.push({ pos: v.slice(0, 3), target: v.slice(3, 6), fov: v[6] || 40 }); return r; }
  }
  if (engine.params.get('set') === '2') return testSet2(engine, put, groups, det, t0);
  if (engine.params.get('set') === '3') return testSet3(engine, put, groups, det, t0);
  if (engine.params.get('set') === '4') return testSet4(engine, put, groups, det, t0);
  if (engine.params.get('set') === '5') return testSet5(engine, put, groups, det, t0);
  if (engine.params.get('set') === '6') return testSet6(engine, put, groups, det, t0);
  if (engine.params.get('set') === '7') return testSet7(engine, put, groups, det, t0);
  if (engine.params.get('set') === '8') return testSet8(engine, put, groups, det, t0);
  // 七开间歇山大殿（黄琉璃剪边绿心、五踩斗拱、和玺彩画、汉白玉台基栏杆）
  put(ARCH.buildHall({ bays: [5.2, 4.6, 4.2, 3.6], depth: 15, roof: 'xieshan', tiles: 'yellow_green_edge', dougong: 'wucai', painting: 'hexi', platform: { height: 1.4, material: 'marble', balustrade: true, steps: 'front' }, rng: engine.rng('hall7'), detail: det }), 0, 0, 0);
  // 卷棚歇山殿（灰瓦、苏式彩画、无斗拱、前廊）
  put(ARCH.buildHall({ bays: [3.8, 3.3], depth: 8, roof: 'juanpeng_xieshan', tiles: 'grey', dougong: 'none', painting: 'suzhi', platform: { height: 0.6, material: 'bluestone' }, porch: 1.4, rng: engine.rng('jp'), detail: det }), -40, 0, -2);
  // 抄手游廊：卷棚殿东侧连到垂花门
  put(ARCH.buildCorridor([[-32, -2], [-26, -2], [-26, 16], [-34, 16]], { rng: engine.rng('cor'), detail: det }), 0, 0, 0);
  // 垂花门 + 两侧粉墙
  put(ARCH.buildGate({ type: 'chuihua', rng: engine.rng('ch'), detail: det }), -40, 0, 18);
  put(ARCH.buildWall([[-52, 18.5], [-42.2, 18.5]], { style: 'white', detail: det }), 0, 0, 0);
  put(ARCH.buildWall([[-37.8, 18.5], [-34.5, 18.5]], { style: 'white', detail: det }), 0, 0, 0);
  // 重檐八角亭、方亭
  put(ARCH.buildPavilion({ shape: 'oct', size: 6, tiers: 2, tiles: 'yellow', painting: 'hexi', platform: { height: 0.9, material: 'marble' }, rng: engine.rng('oct'), detail: det }), 34, 0, 4);
  put(ARCH.buildPavilion({ shape: 'square', size: 4, tiles: 'grey', painting: 'suzhi', rng: engine.rng('sq'), detail: det }), 24, 0, 22);
  // 三孔石拱桥、曲桥（桥头地坪 = 1.2，水面 = 0 = 测试地面）
  put(ARCH.buildBridge({ type: 'arch3', span: 28, width: 5, rng: engine.rng('b3'), detail: det }), 0, 1.2, 46);
  put(ARCH.buildBridge({ type: 'zigzag', points: [[-10, 0], [-5, 3], [0, -1.5], [5, 2.5], [10, 0]], rng: engine.rng('zz'), detail: det }), 34, 1.2, 40);
  // 牌楼、宫墙、月洞门、甬路
  put(ARCH.buildPaifang({ rng: engine.rng('pf'), detail: det }), 0, 0, 30);
  put(ARCH.buildWall([[14, -14], [14, 14]], { style: 'red', detail: det }), 0, 0, 0);
  put(ARCH.buildGate({ type: 'yuedong', wall: 'white', detail: det }), 22, 0, 12, 90);
  put(ARCH.buildPavingPath([[0, 13], [0, 27], [0, 33], [0, 39]], { width: 5, style: 'paving', y: 0, detail: det }), 0, 0, 0);
  put(ARCH.buildPavingPath([[-40, 21], [-40, 30], [-30, 34], [-16, 34]], { width: 2.2, style: 'pebble', y: 0 }), 0, 0, 0);
  // 批量合并（演示正式用法）
  const merged = ARCH.mergeByMaterial(groups, { name: 'arch_cn_test' });
  engine.add(merged);
  const ms = Math.round(performance.now() - t0);
  console.log(`[arch_cn] test built in ${ms} ms, ${(merged.userData.triangles / 1e6).toFixed(2)} M tris, ${merged.children.length} meshes`);
  return {
    views: [
      { pos: [9, 3.2, 27], target: [1, 6.5, 6], fov: 42 },
      { pos: [70, 60, 95], target: [-6, 0, 12], fov: 45 },
      { pos: [-27, 4.5, 30], target: [-38, 3.5, 6], fov: 52 },
      { pos: [46, 7, 52], target: [28, 2.5, 22], fov: 48 },
      { pos: [-14, 3, 60], target: [0, 2, 46], fov: 45 },
      { pos: [-10.5, 3.2, 15.5], target: [-15.5, 8.2, 8.6], fov: 40 },
      { pos: [-34, 2.4, 10], target: [-38, 3.6, 2.5], fov: 50 },
    ],
  };
}

// 第二组：其余形制（重檐庑殿、硬山、悬山、盝顶、卷棚硬山、宫门、六角亭、圆亭、远景 LOD）
function testSet2(engine, put, groups, det, t0) {
  put(ARCH.buildHall({ bays: [5.6, 5.0, 4.4, 4.0, 3.4], depth: 20, roof: 'wudian', tiers: 2, tiles: 'yellow', dougong: 'qicai', painting: 'hexi', platform: { height: 2.0, material: 'marble', balustrade: true, steps: 'all' }, rng: engine.rng('taihe'), detail: det }), 0, 0, -10);
  put(ARCH.buildHall({ bays: [3.4, 3.0], depth: 6.5, roof: 'yingshan', tiles: 'grey', platform: { height: 0.45 }, porch: 0, doors: { front: 'mixed', back: 'wall' }, rng: engine.rng('ying'), detail: det }), -42, 0, 6);
  put(ARCH.buildHall({ bays: [3.4, 3.0], depth: 6.5, roof: 'juanpeng_yingshan', tiles: 'grey', platform: { height: 0.45 }, porch: 0, rng: engine.rng('jpy'), detail: det }), -42, 0, 22);
  put(ARCH.buildHall({ bays: [3.6, 3.2], depth: 7, roof: 'xuanshan', tiles: 'green', platform: { height: 0.5 }, porch: 0, rng: engine.rng('xuan'), detail: det }), -24, 0, 22);
  put(ARCH.buildHall({ bays: [3.6, 3.2], depth: 9, roof: 'luding', tiles: 'green_yellow_edge', dougong: 'sandou', painting: 'xuanzi', platform: { height: 0.8 }, rng: engine.rng('lu'), detail: det }), 26, 0, 24);
  put(ARCH.buildGate({ type: 'gongmen', bays: [4.4, 3.8], rng: engine.rng('gm'), detail: det }), 0, 0, 34);
  put(ARCH.buildPavilion({ shape: 'hex', size: 5, tiles: 'blue', painting: 'xuanzi', platform: { height: 0.6, material: 'marble', balustrade: true }, rng: engine.rng('hex'), detail: det }), 40, 0, 2);
  put(ARCH.buildPavilion({ shape: 'round', size: 4.4, tiles: 'grey', rng: engine.rng('round'), detail: det }), 48, 0, 18);
  put(ARCH.buildPavilion({ shape: 'square', size: 5, roof: 'juanpeng_xieshan', tiles: 'grey', rng: engine.rng('sqx'), detail: det }), -22, 0, 4);
  // 两层楼阁（卷棚歇山，平坐栏杆）
  put(ARCH.buildHall({ bays: [3.8, 3.4], depth: 7, storeys: 2, roof: 'xieshan', tiles: 'green_yellow_edge', painting: 'suzhi', platform: { height: 0.5 }, rng: engine.rng('lou'), detail: det }), 12, 0, 56);
  // 远景 LOD 对照：同一座殿 lod far
  put(ARCH.buildHall({ bays: [3.8, 3.3], depth: 8, roof: 'juanpeng_xieshan', tiles: 'grey', dougong: 'none', porch: 1.4, rng: engine.rng('far'), detail: 0.4, lod: 'far' }), 26, 0, 44);
  const merged = ARCH.mergeByMaterial(groups, { name: 'arch_cn_test2' });
  engine.add(merged);
  console.log(`[arch_cn] set2 built in ${Math.round(performance.now() - t0)} ms, ${(merged.userData.triangles / 1e6).toFixed(2)} M tris, ${merged.children.length} meshes`);
  return {
    views: [
      { pos: [60, 55, 90], target: [0, 0, 10], fov: 45 },
      { pos: [22, 6, 30], target: [0, 9, -6], fov: 50 },
      { pos: [-30, 4, 40], target: [-38, 3, 16], fov: 50 },
      { pos: [44, 3.5, 40], target: [36, 3.5, 18], fov: 55 },
      { pos: [26, 6, 74], target: [16, 5, 54], fov: 50 },
    ],
  };
}

// 第三组（第 2 轮）：楼阁 1/2/3 层、敞厅楼（上下天光式）、游廊转角搭交 / 转角攒尖、跌落爬山廊 + 单侧实墙什锦窗、
// 曲桥镂空彩色木栏杆、平坐栏杆近景
function testSet3(engine, put, groups, det, t0) {
  // 一层（楼阁形制的单层：周围廊 + 挂落 + 坐凳）
  put(ARCH.buildTower({ storeys: 1, bays: [3.8, 3.3], depth: 8, lower: 'open', roof: 'juanpeng_xieshan', tiles: 'grey', columnColor: 'green', rng: engine.rng('t1'), detail: det }), -34, 0, 0);
  // 两层：檐廊 + 腰檐 + 平坐 + 上层退进
  put(ARCH.buildTower({ storeys: 2, bays: [3.8, 3.4], depth: 9, lower: 'gallery', roof: 'xieshan', tiles: 'grey', rng: engine.rng('t2'), detail: det }), -12, 0, 0);
  // 三层：琉璃、斗拱（方壶胜境式）
  put(ARCH.buildTower({ storeys: 3, bays: [4.2, 3.6, 3.2], depth: 11, lower: 'gallery', roof: 'xieshan', tiles: 'yellow_green_edge', dougong: 'wucai', painting: 'hexi', platform: { height: 1.2, material: 'marble', balustrade: true }, balcony: { pattern: 'gui' }, rng: engine.rng('t3'), detail: det }), 14, 0, -2);
  // 上下天光式：敞厅底层、无腰檐、平坐挑出、白色卍字栏杆、上层走马廊
  put(ARCH.buildTower({ storeys: 2, bays: [4.0, 3.6, 3.2], depth: 10, lower: 'open', waist: false, setback: 0, upperGallery: 1.4, roof: 'juanpeng_xieshan', tiles: 'grey', columnColor: 'green', balcony: { pattern: 'wan', style: 'hua', frame: 'green', lattice: 'red', out: 0.8 }, rng: engine.rng('t4'), detail: det }), 42, 0, 2);
  // 游廊：L 形搭交 + 转角攒尖
  put(ARCH.buildCorridor([[-40, 14], [-24, 14], [-24, 26]], { rng: engine.rng('c1'), back: true, detail: det }), 0, 0, 0);
  put(ARCH.buildCorridor([[-18, 26], [-18, 14], [-6, 14], [-6, 22]], { corner: 'cuanjian', columnColor: 'red', rng: engine.rng('c2'), detail: det }), 0, 0, 0);
  // 跌落爬山廊（单侧粉墙 + 什锦窗）
  put(ARCH.buildCorridor([[2, 0, 16], [14, 2.4, 16], [20, 3.6, 24]], { climb: 'step', wall: 'left', rng: engine.rng('c3'), detail: det }), 0, 0, 0);
  // 连续坡爬山廊
  put(ARCH.buildCorridor([[24, 0, 14], [36, 2.0, 14]], { climb: 'slope', wall: 'right', wallStyle: 'red', rng: engine.rng('c4'), detail: det }), 0, 0, 0);
  // 曲桥：镂空彩色木栏杆
  put(ARCH.buildBridge({ type: 'zigzag', points: [[-10, 0], [-5, 3], [0, -1.5], [5, 2.5], [10, 0]], rail: 'wood', railPattern: 'wan', railStyle: 'hua', railFrame: 'red', railLattice: 'green', rng: engine.rng('zz'), detail: det }), 6, 1.2, 40);
  put(ARCH.buildBridge({ type: 'flat', span: 12, width: 3, rail: 'stone', rng: engine.rng('fl'), detail: det }), 34, 1.2, 40);
  const merged = ARCH.mergeByMaterial(groups, { name: 'arch_cn_test3' });
  engine.add(merged);
  console.log(`[arch_cn] set3 built in ${Math.round(performance.now() - t0)} ms, ${(merged.userData.triangles / 1e6).toFixed(2)} M tris, ${merged.children.length} meshes`);
  return {
    views: [
      { pos: [-2, 9, 34], target: [2, 5, 0], fov: 60 },          // 0 楼阁全景
      { pos: [-6, 7.5, 13], target: [-12, 6.5, 2], fov: 50 },     // 1 二层平坐近景
      { pos: [30, 7, 15], target: [42, 5.5, 3], fov: 50 },        // 2 上下天光式
      { pos: [-30, 3, 32], target: [-24, 2.5, 16], fov: 55 },     // 3 L 廊转角
      { pos: [-9, 5, 32], target: [-14, 3, 16], fov: 52 },        // 4 转角攒尖
      { pos: [4, 3.2, 26], target: [12, 3, 17], fov: 55 },        // 5 跌落廊 + 什锦窗
      { pos: [1, 3, 49], target: [6, 1.4, 41], fov: 50 },         // 6 曲桥木栏杆
      { pos: [8, 14, 10], target: [14, 11, -2], fov: 50 },        // 7 三层楼阁上部（斗拱、走兽）
      { pos: [24, 4, 24], target: [30, 2.5, 14], fov: 55 },       // 8 连续坡爬山廊红墙
      { pos: [6.5, 3.2, 12.5], target: [9.5, 1.6, 9.0], fov: 45 },  // 9 汉白玉栏杆近景（三层楼阁台基）
      { pos: [27, 18.5, 9], target: [20.5, 17.6, -2], fov: 30 },    // 10 顶层正吻、走兽近景
    ],
  };
}

// 第四组（第 3 轮）：4K 近景逐项核对。和玺黄琉璃七开间（五踩斗拱、汉白玉台基栏杆）、旋子绿琉璃五开间（一斗三升）、
// 苏式灰瓦卷棚歇山；视角逐一对准：翼角、正吻、垂兽走兽、斗拱与和玺彩画、槅扇、栏板望柱、台基角柱、瓦面、旋子、苏式包袱、卷棚山面。
function testSet4(engine, put, groups, det, t0) {
  put(ARCH.buildHall({ bays: [5.2, 4.6, 4.2, 3.6], depth: 15, roof: 'xieshan', tiles: 'yellow', dougong: 'wucai', painting: 'hexi', platform: { height: 1.4, material: 'marble', balustrade: true, steps: 'front' }, rng: engine.rng('h4a'), detail: det }), 0, 0, 0);
  put(ARCH.buildHall({ bays: [4.2, 3.8, 3.4], depth: 10, roof: 'xieshan', tiles: 'green', dougong: 'sandou', painting: 'xuanzi', platform: { height: 0.9, material: 'bluestone', steps: 'front' }, rng: engine.rng('h4b'), detail: det }), -42, 0, 6);
  put(ARCH.buildHall({ bays: [3.8, 3.3], depth: 8, roof: 'juanpeng_xieshan', tiles: 'grey', dougong: 'none', painting: 'suzhi', platform: { height: 0.6, material: 'bluestone' }, porch: 1.4, rng: engine.rng('h4c'), detail: det }), 40, 0, 8);
  const merged = ARCH.mergeByMaterial(groups, { name: 'arch_cn_test4' });
  engine.add(merged);
  console.log(`[arch_cn] set4 built in ${Math.round(performance.now() - t0)} ms, ${(merged.userData.triangles / 1e6).toFixed(2)} M tris, ${merged.children.length} meshes`);
  return {
    views: [
      { pos: [30, 9, 40], target: [0, 6, 0], fov: 45 },              // 0 和玺殿全景
      { pos: [21.5, 5.2, 13.5], target: [17, 7.6, 9.2], fov: 40 },    // 1 翼角（仔角梁、套兽、风铎、翼角椽）仰视
      { pos: [6, 15.6, 14], target: [11.5, 14.6, 0], fov: 26 },       // 2 正吻（正立面方向看侧影）
      { pos: [20.5, 12.0, 16.5], target: [15.5, 9.8, 9.5], fov: 34 },   // 3 戗脊走兽、垂兽
      { pos: [4.0, 3.2, 12.5], target: [6.5, 6.4, 7.5], fov: 50 },    // 4 斗拱层次 + 和玺梁枋（廊下仰视）
      { pos: [-1.5, 2.6, 9.2], target: [1.5, 2.8, 5.0], fov: 46 },    // 5 槅扇棂心、绦环板、裙板
      { pos: [19.5, 1.9, 12.5], target: [16, 1.0, 8.8], fov: 44 },    // 6 台基角部：角柱石、陡板、栏板望柱
      { pos: [8, 12.0, 15.0], target: [4, 8.6, 7.5], fov: 34 },       // 7 瓦面（筒瓦、勾头滴水、釉色不均）
      { pos: [-38, 2.2, 15.5], target: [-41, 4.4, 11.5], fov: 50 },   // 8 旋子彩画 + 一斗三升
      { pos: [37.5, 1.9, 15.5], target: [40, 3.4, 12], fov: 52 },     // 9 苏式包袱（廊下）
      { pos: [49, 4.8, 15], target: [45, 4.8, 9], fov: 45 },          // 10 卷棚歇山山面转角
      { pos: [21.0, 6.6, 13.2], target: [17.4, 7.7, 9.6], fov: 26 },  // 11 翼角近景（套兽、仔角梁、老角梁霸王拳）——第 5 轮
      { pos: [18.6, 11.4, 13.4], target: [15.6, 9.9, 9.6], fov: 20 },  // 12 走兽近景——第 5 轮
    ],
  };
}

// 第五组（第 4 轮）：六角两层楼（自鸣钟楼式）、八角三层琉璃楼阁、紫琉璃 / 绿琉璃 / 黄琉璃殿（釉色核对）、园墙与门楼。
function testSet5(engine, put, groups, det, t0) {
  put(ARCH.buildTower({ plan: 'hex', size: 8, storeys: 2, lower: 'gallery', tiles: 'yellow_green_edge', dougong: 'sandou', painting: 'xuanzi', platform: { height: 0.9, material: 'marble', balustrade: true }, balcony: { pattern: 'gui' }, rng: engine.rng('hx'), detail: det }), 0, 0, 0);
  put(ARCH.buildTower({ plan: 'oct', size: 9, storeys: 3, lower: 'gallery', tiles: 'green_yellow_edge', dougong: 'wucai', painting: 'hexi', platform: { height: 1.2, material: 'marble', balustrade: true, steps: 'all' }, rng: engine.rng('oc'), detail: det }), 26, 0, -4);
  put(ARCH.buildHall({ bays: [4.4, 3.8], depth: 10, roof: 'xieshan', tiles: { field: 'purple', edge: 'green' }, dougong: 'wucai', painting: 'hexi', platform: { height: 0.9, material: 'marble' }, rng: engine.rng('pu'), detail: det }), -26, 0, -2);
  put(ARCH.buildHall({ bays: [4.4, 3.8], depth: 10, roof: 'xieshan', tiles: 'green', dougong: 'sandou', painting: 'xuanzi', platform: { height: 0.9, material: 'bluestone' }, rng: engine.rng('gr'), detail: det }), -26, 0, 26);
  put(ARCH.buildHall({ bays: [4.4, 3.8], depth: 10, roof: 'wudian', tiles: 'yellow', dougong: 'wucai', painting: 'hexi', platform: { height: 0.9, material: 'marble' }, rng: engine.rng('ye'), detail: det }), 2, 0, 28);
  // 园墙 + 门楼
  const wallPts = [[30, 18], [46, 22], [62, 22], [78, 30]];
  const gw = ARCH.buildGardenWall(wallPts.map(([x, z]) => [x, 0, z]), { gates: [{ at: 28 }], detail: det, rng: engine.rng('gw') });
  for (const c of gw.children) groups.push(c);
  const merged = ARCH.mergeByMaterial(groups, { name: 'arch_cn_test5' });
  engine.add(merged);
  console.log(`[arch_cn] set5 built in ${Math.round(performance.now() - t0)} ms, ${(merged.userData.triangles / 1e6).toFixed(2)} M tris, ${merged.children.length} meshes`);
  return {
    views: [
      { pos: [10, 22, 58], target: [8, 6, 4], fov: 50 },             // 0 全景
      { pos: [6, 6, 17], target: [0, 7, 0], fov: 50 },               // 1 六角楼近景
      { pos: [36, 13, 14], target: [26, 11, -4], fov: 50 },          // 2 八角三层楼（平坐、斗拱、角科）
      { pos: [-14, 13, 10], target: [-26, 7, -2], fov: 45 },         // 3 紫琉璃
      { pos: [-12, 14, 42], target: [-10, 6, 26], fov: 50 },         // 4 绿 / 黄琉璃俯视（镜头 4/5 的俯角）
      { pos: [54, 4, 40], target: [56, 3, 22], fov: 55 },            // 5 园墙与门楼
      { pos: [29.5, 5.3, 4.5], target: [27, 6.4, -1], fov: 45 },     // 6 斗拱斗形（八角楼底层仰视）
    ],
  };
}

// 第六组（第 6 轮）：脊兽陈列——仙人骑凤 + 十种走兽 + 垂兽沿 z 排成一列（高 1 m，面朝 +Z，同戗脊上的朝向），
// 旁边是放大的正吻（高 2.4 m）。用于逐件核对雕刻造型；q 由 detail 决定（≥ 0.9 细模）。
async function testSet6(engine, put, groups, det, t0) {
  const { Kit } = ARCH;
  const { beastMesh, wenMesh, BEAST_ORDER } = await import('../arch-cn/beasts.js');
  const kit = new Kit('beasts6', { tileKey: 'tile:yellow:yellow' });
  const mb = kit.mb('tile');
  const q = det >= 0.9 ? 1 : 0;
  const aux = [0.1, 0.3, 0, 2];
  const kinds = ['xianren', ...BEAST_ORDER, 'chuishou'];
  let tris = 0;
  kinds.forEach((k, i) => {
    const b0 = mb.count, m = beastMesh(k, q);
    tris += m.triangles;
    mb.push(); mb.translate(0, 0, 6 - i * 1.3); mb.scale(k === 'chuishou' ? 1.3 : 1); mb.merge(m); mb.pop();
    for (let j = b0; j < mb.count; j++) mb.A.a.set(aux, j * 4);
  });
  for (const [x, s] of [[-3, 1], [3, -1]]) {
    const b0 = mb.count; mb.push(); mb.translate(x, 0, -2); if (s < 0) mb.scale(-1, 1, 1); mb.scale(2.4); mb.merge(wenMesh(0.3, q)); mb.pop();
    for (let j = b0; j < mb.count; j++) mb.A.a.set(aux, j * 4);
  }
  const per = (qq) => `xianren ${beastMesh('xianren', qq).triangles}, wen ${wenMesh(0.3, qq).triangles}, long ${beastMesh('long', qq).triangles}, chuishou ${beastMesh('chuishou', qq).triangles}, 走兽均值 ${Math.round(BEAST_ORDER.reduce((a, k) => a + beastMesh(k, qq).triangles, 0) / BEAST_ORDER.length)}`;
  console.log(`[arch_cn] set6 q${q} 合计 ${tris}；q1: ${per(1)}；q0: ${per(0)}`);
  const g = kit.finalize();
  engine.add(g);
  console.log(`[arch_cn] set6 built in ${Math.round(performance.now() - t0)} ms, ${(g.userData.triangles / 1e3).toFixed(1)} k tris`);
  return {
    views: [
      { pos: [9, 1.6, 0], target: [0, 0.5, 0], fov: 50 },            // 0 侧面一列（戗脊上的侧影）
      { pos: [3.2, 1.4, 9.2], target: [0, 0.5, 5], fov: 34 },         // 1 仙人与前几只走兽 3/4 前视
      { pos: [2.4, 0.9, 6.0], target: [0, 0.5, 6], fov: 30 },         // 2 仙人骑凤侧面特写
      { pos: [-3, 1.6, 4.5], target: [-3, 1.4, -2], fov: 40 },        // 3 正吻正面（吻身浮雕）
      { pos: [-7.5, 2.4, 2.0], target: [-3, 1.5, -2], fov: 36 },      // 4 正吻 3/4（吻尾鳍瓣）
      { pos: [-0.6, 1.5, 9.5], target: [0, 0.45, 5.5], fov: 30 },     // 5 仙人正面
    ],
  };
}

// 第七组（第 6 轮补做）：釉色 / 漆色 / 宫墙红 对照。四座同形小殿（绿琉璃 + 朱红柱）各配一段宫墙，
// 每座换一组颜色（v0 = 当前正式值；v1–v3 为候选，开发参数 cmp=1 时启用），用于在同一光照下横向比较。
async function testSet7(engine, put, groups, det, t0) {
  const { GLAZE, tileMaterial } = await import('../materials/glazed.js');
  const { LACQUER_COLORS, lacquerMaterial } = await import('../materials/lacquer.js');
  const { brickMaterial } = await import('../materials/brick.js');
  const THREE = await import('three');
  const cmp = engine.params.get('cmp') === '1';
  // 候选：[绿琉璃 c, 朱红漆 c, 宫墙红 tint（乘在正式底色上）]
  const VAR = [
    null,
    [[0.05, 0.125, 0.066], [0.27, 0.03, 0.019], [0.72, 0.62, 0.66]],
    [[0.056, 0.118, 0.07], [0.24, 0.027, 0.017], [0.62, 0.58, 0.64]],
    [[0.06, 0.11, 0.072], [0.21, 0.025, 0.016], [0.54, 0.56, 0.62]],
  ];
  VAR.forEach((v, i) => {
    const hall = ARCH.buildHall({ bays: [3.6, 3.2], depth: 8, roof: 'xieshan', tiles: 'green', dougong: 'none', painting: 'xuanzi', platform: { height: 0.6, material: 'bluestone' }, rng: 'v7', detail: det });
    const wall = ARCH.buildWall([[-8, 9], [8, 9]], { style: 'red', detail: det });
    const g = new THREE.Group(); g.add(hall, wall);
    if (cmp && v) {
      GLAZE['_g' + i] = { ...GLAZE.green, c: v[0] };
      LACQUER_COLORS['_r' + i] = { ...LACQUER_COLORS.red, c: v[1] };
      g.traverse((m) => {
        const k = m.userData?.matKey; if (!m.isMesh || !k) return;
        if (k.startsWith('tile') && !k.startsWith('tile:yellow')) m.material = tileMaterial({ field: '_g' + i });
        else if (k === 'red') m.material = lacquerMaterial({ color: '_r' + i });
        else if (k === 'redwall') m.material = brickMaterial({ variant: 'red', tint: new THREE.Color(...v[2]).getHex() });
      });
    }
    ARCH.placeOnSite(engine, g, [i * 22 - 33, 0, 0], 180);
    engine.add(g);
  });
  console.log(`[arch_cn] set7 built in ${Math.round(performance.now() - t0)} ms (cmp ${cmp})`);
  return {
    views: [
      { pos: [10, 30, 62], target: [0, 3, 0], fov: 42 },     // 0 俯视（镜头 4/5 的俯角）
      { pos: [6, 4, 34], target: [0, 3, 6], fov: 55 },        // 1 平视（宫墙、柱）
      { pos: [-30, 9, -30], target: [-22, 3, 0], fov: 50 },   // 2 自北看 v1 殿背面（柱、檐下）
    ],
  };
}

// 第八组（第 7 轮）：近景精模对照。东侧（x>0）为 close: true 精模，西侧为原模型（同种子）。
// 正大光明式七开间和玺殿（五踩、灰瓦）、苏式游廊、单孔石拱桥。视角对应镜头 15 / 13 / 14 的取景距离。
// ?near=0 只建精模（省时）。
function testSet8(engine, put, groups, det, t0) {
  const both = engine.params.get('near') !== '0';
  const hallO = { bays: [5.4, 5.0, 4.7, 4.4], depth: 15, columnHeight: 5.3, porch: 2.4, roof: 'xieshan', tiles: 'grey', dougong: 'wucai', painting: 'hexi', platform: { height: 1.6, material: 'marble', balustrade: true, steps: 'front' }, beasts: 5, rng: 'zdgm', detail: det, plaque: false };
  const corO = (close) => ({ width: 2.4, height: 2.7, columnColor: 'green', seats: 'both', rng: 'cor8', detail: det, close });
  const brO = { type: 'arch1', span: 14, width: 4.5, rng: 'br8', detail: det };
  const sets = both ? [[false, -60], [true, 0]] : [[true, 0]];
  for (const [close, ox] of sets) {
    put(ARCH.buildHall({ ...hallO, close }), ox, 0, 0);
    put(ARCH.buildCorridor([[ox - 20, 40], [ox + 20, 40]], corO(close)), 0, 0, 0);
    put(ARCH.buildBridge({ ...brO, close }), ox, 1.2, 80);
  }
  const merged = ARCH.mergeByMaterial(groups, { name: 'arch_cn_set8' });
  engine.add(merged);
  console.log(`[arch_cn] set8 built in ${Math.round(performance.now() - t0)} ms, ${(merged.userData.triangles / 1e6).toFixed(2)} M tris`);
  const V = (ox) => [
    { pos: [ox - 14, 3.0, 26], target: [ox - 2, 8.6, 13], fov: 45 },     // 0 镜头 15 式：月台上望前檐斗拱
    { pos: [ox + 19, 1.6 + 0.3, 40], target: [ox - 20, 1.5, 40], fov: 50 }, // 1 镜头 13 式：廊内一点透视
    { pos: [ox - 6, 5.6, 14.5], target: [ox - 3, 7.9, 7.6], fov: 45 },    // 2 斗拱、椽头特写
    { pos: [ox + 9, 0.0, 96], target: [ox, 1.2, 80], fov: 45 },          // 3 镜头 14 式：贴水看拱桥
    { pos: [ox + 16.5, 1.9, 40.4], target: [ox + 12.5, 2.4, 38.9], fov: 50 }, // 4 廊柱、雀替、坐凳特写
  ];
  return { views: [...V(0), ...(both ? V(-60) : [])] };
}

// 三角形分项（开发用，?tris=1）：七开间和玺殿、三层楼阁在 detail 1 / 0.5 / far 下按材质键的三角形数
function triReport(engine) {
  const mk = {
    hall7: (d, lod) => ARCH.buildHall({ bays: [5.2, 4.6, 4.2, 3.6], depth: 15, roof: 'xieshan', tiles: 'yellow', dougong: 'wucai', painting: 'hexi', platform: { height: 1.4, material: 'marble', balustrade: true, steps: 'front' }, rng: 'h7', detail: d, lod }),
    tower3: (d, lod) => ARCH.buildTower({ storeys: 3, bays: [4.2, 3.6, 3.2], depth: 11, tiles: 'yellow_green_edge', dougong: 'wucai', painting: 'hexi', platform: { height: 1.2, material: 'marble', balustrade: true }, rng: 't3', detail: d, lod }),
    jp5: (d, lod) => ARCH.buildHall({ bays: [3.8, 3.3, 3.0], depth: 8, roof: 'juanpeng_xieshan', tiles: 'grey', painting: 'suzhi', porch: 1.4, rng: 'jp', detail: d, lod }),
  };
  for (const [name, f] of Object.entries(mk)) for (const [d, lod] of [[1, 'near'], [0.5, 'near'], [0.4, 'far']]) {
    const g = f(d, lod);
    const parts = g.children.map((m) => [m.userData.matKey, Math.round(m.geometry.index.count / 3 / 100) / 10]).sort((a, b) => b[1] - a[1]);
    console.log(`[arch_cn:tris] ${name} d${d} ${lod}: ${(g.userData.triangles / 1e3).toFixed(1)} k = ${parts.map(([k, v]) => k + ' ' + v + 'k').join(', ')}`);
  }
}
