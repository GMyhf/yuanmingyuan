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
  if (engine.params.get('set') === '2') return testSet2(engine, put, groups, det, t0);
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
