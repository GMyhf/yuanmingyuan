// 福海景区总装：蓬岛瑶台、方壶胜境、沿岸景点。每个分区一个 Kit（按材质合并网格，便于视锥剔除）。
import * as THREE from 'three';
import { Kit } from './kit.js';
import { buildPengdao } from './pengdao.js';
import { buildFanghu } from './fanghu.js';
import { buildShore } from './shore.js';
import { makeSurfaceAt } from './ctx.js';
import { waterlineVariant } from './mats.js';
import * as L from '../../world/layout.js';

/** 世界模式测试视角（--test fuhai --params fh=world --view n） */
export const TEST_VIEWS = [
  { pos: [796, 62, 100], target: [830, 3, -72], fov: 34 },                 // 0 建议的镜头 4（第 2 轮）
  { pos: [862, 88, -238], target: [892, 6, -455], fov: 52 },               // 1 建议的镜头 5（第 2 轮：含西岸爬山廊与拱桥）
  { pos: [790, 26, 40], target: [818, 6, -40], fov: 40 },                  // 2 蓬岛近景（南偏西）
  { pos: [905, 20, -2], target: [858, 4, -58], fov: 42 },                  // 3 蓬岛东侧（东小岛、平桥）
  { pos: [880, 40, -300], target: [900, 6, -420], fov: 42 },               // 4 方壶近景
  { pos: [760, 24, -80], target: [778, 4, -118], fov: 44 },                // 5 北岛玉宇与曲桥
  { pos: [820, 420, 520], target: [820, 0, -110], fov: 50 },               // 6 福海全景（沿岸景点）
  { pos: [1010, 30, -120], target: [1062, 4, -180], fov: 42 },             // 7 接秀山房
  { pos: [1036, 7, -160], target: [1062, 3, -176], fov: 45 },              // 8 接秀山房近景
  { pos: [792, 72, 92], target: [826, 2, -64], fov: 34 },                  // 9 建议的镜头 4 机位
  { pos: [848, 88, -222], target: [906, 6, -446], fov: 42 },              // 10 建议的镜头 5 机位
  { pos: [812, 24, -356], target: [770, 4, -408], fov: 46 },               // 11 方壶西侧：拱桥与爬山廊
  { pos: [902, 14, -330], target: [900, 6, -392], fov: 50 },               // 12 方壶前台与中亭（近景）
  { pos: [806, 26, -392], target: [758, 6, -450], fov: 48 },               // 13 西岸爬山廊（东南看）
  { pos: [880, 9, -318], target: [918, 6, -372], fov: 55 },                // 14 方壶前台楼阁近景（平座、腰檐）
  { pos: [896, 13, -402], target: [902, 10, -434], fov: 55 },              // 15 中台院落与琼华楼
  { pos: [882, 7, -366], target: [858, 7, -392], fov: 55 },                // 16 前台西楼与楼廊衔接
  { pos: [918, 12, -318], target: [898, 4, -343], fov: 50 },              // 17 水中中亭两级台与垂带栏杆踏跺（第 3 轮）
  { pos: [874, 11, -354], target: [858, 7, -392], fov: 50 },              // 18 前排月台与临水台面
  { pos: [838, 9, -356], target: [812, 3, -380], fov: 55 },               // 19 西拱桥东端码头
  { pos: [812, 24, -356], target: [785, 4, -400], fov: 50 },              // 20 西岸沿岸堤与爬山廊
  { pos: [812, 20, 10], target: [810, 2, -22], fov: 50 },                 // 21 蓬岛南面码头
  { pos: [878, 9, -22], target: [860, 2, -44], fov: 55 },                 // 22 蓬岛东部柳园自然岸与平桥
  { pos: [812, 40, 8], target: [809, 2, -40], fov: 50 },                  // 23 蓬岛院落俯视：甬路、牡丹台、树池、香炉、盆花（第 4 轮）
  { pos: [905, 20, -2], target: [880, 2, -48], fov: 48 },                 // 24 东小岛自然土坡岸、六角亭与平桥（第 4 轮）
  { pos: [900, 40, -368], target: [900, 5, -425], fov: 50 },              // 25 方壶中台院落：御路、牡丹台、盆花（第 4 轮）
  { pos: [918, 12, -318], target: [898, 4, -343], fov: 50 },              // 26 水中亭垂带栏杆（平行四边形华板、抱鼓石，第 4 轮）
  { pos: [842, 78, 58], target: [834, 6, -62], fov: 34 },                 // 27 推近的镜头 4 试验机位（蓬岛为近景主角）
  { pos: [768, 34, -520], target: [745, 12, -536], fov: 45 },             // 28 爬山廊岗上折点（跌落处转角搭交，第 6 轮补做）
  { pos: [782, 30, -478], target: [765, 8, -490], fov: 45 },              // 29 爬山廊岗脚折点
  { pos: [770, 30, -566], target: [746, 14, -584], fov: 45 },             // 30 爬山廊岗顶下折点
];

export async function buildFuhai(engine) {
  const kits = [], sites = [];
  // arch-cn 就绪（READY）则用其建筑；?fhTemp=1 强制用临时生成器
  let arch = null;
  if (!engine.params.get('fhTemp')) {
    try { arch = await import('./arch.js'); } catch (e) { console.warn('[fuhai] arch-cn 不可用，使用临时建筑：', String(e).slice(0, 120)); }
  }
  engine.registry.fuhaiArch = arch;
  // 远景 LOD 版本（?fhFar=0 关闭）
  engine.registry.fuhaiFarLOD = !!arch && engine.params.get('fhFar') !== '0';
  const timing = {};
  let t = performance.now();
  const kp = new Kit('pengdao');
  sites.push(...buildPengdao(engine, kp));
  kits.push(kp);
  timing.pengdao = Math.round(performance.now() - t);
  t = performance.now();
  const kf = new Kit('fanghu');
  sites.push(...buildFanghu(engine, kf));
  kits.push(kf);
  timing.fanghu = Math.round(performance.now() - t);
  t = performance.now();
  const ks = new Kit('shore');
  sites.push(...buildShore(engine, ks));
  kits.push(ks);
  timing.shore = Math.round(performance.now() - t);

  let tris = 0, meshes = 0;
  const trisBy = {};
  for (const k of kits) { const g = k.finish(engine); tris += k.tris; trisBy[k.name] = k.tris; meshes += g.children.length; }
  // arch-cn 建筑合并。第 3 轮：近景版 / 远景版 / 共用 三组；第 4 轮：再按 CELL（144 m）的空间格子切块
  // （视锥与阴影级联剔除才能生效），每格按相机到该格包围盒的距离切换：< NEAR_D 显示近景版，否则远景版
  // （镜头 4 里 550 m 外的方壶、镜头 11 全部都走远景版）。
  if (arch) {
    const NEAR_D = Number(engine.params.get('fhNearD')) || 420, CELL = Number(engine.params.get('fhCell')) || 144;
    const cells = new Map();
    const box = new THREE.Box3(), c = new THREE.Vector3();
    const cellOf = (zone, g) => {
      box.setFromObject(g); box.getCenter(c);
      const key = `${zone}:${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`;
      if (!cells.has(key)) cells.set(key, { near: [], far: [], both: [], box: new THREE.Box3() });
      const cl = cells.get(key);
      cl.box.union(box);
      return cl;
    };
    for (const s of sites) {
      for (const g of s.groups) {
        const cl = cellOf(s.kit.name, g);
        if (g.userData.fhBoth || !g.userData.fhTwin) cl.both.push(g);
        else { cl.near.push(g); cl.far.push(g.userData.fhTwin); }
      }
    }
    const toggles = [];
    for (const [key, cl] of [...cells].sort((p, q) => (p[0] < q[0] ? -1 : 1))) {
      const sets = {};
      for (const k of ['near', 'far', 'both']) {
        if (!cl[k].length) continue;
        const merged = arch.ARCH.mergeByMaterial(cl[k], { name: `fuhai-arch-${key}-${k}` });
        // 第 6 轮补做：arch-cn 台基（汉白玉 / 青白石）换成带水线湿痕的副本——只换贴近水面（包围盒底 < 1.2 m）的合并网格
        merged.traverse((m) => {
          if (!m.isMesh || !/^(marble|bluestone)$/.test(m.userData.matKey || '')) return;
          const bb = m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox);
          if (bb.min.y < 1.2) m.material = waterlineVariant(m.material, m.userData.matKey);
        });
        engine.add(merged);
        sets[k] = merged;
        // 近景版只在离相机 NEAR_D 以内显示，那里只用到前三级级联：最远一级（覆盖千米以外）不必再画一遍精模
        if (k === 'near') merged.traverse((m) => { if (m.isMesh) m.userData.shadowCascades = 3; });
        const zone = key.split(':')[0];
        merged.traverse((m) => { if (m.isMesh) { meshes++; const g = m.geometry; const t = (g.index ? g.index.count : g.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1); if (k !== 'far') tris += t; trisBy[`arch-${zone}-${k}`] = (trisBy[`arch-${zone}-${k}`] || 0) + t; } });
      }
      if (sets.near && sets.far) toggles.push({ sets, box: cl.box });
    }
    const apply = (cam) => {
      for (const t of toggles) {
        const near = t.box.distanceToPoint(cam) < NEAR_D;
        if (t.sets.near.visible !== near) { t.sets.near.visible = near; t.sets.far.visible = !near; }
      }
    };
    for (const t of toggles) t.sets.far.visible = false;
    engine.onShot(() => apply(engine.camera.position));
    let last = -1;
    engine.onUpdate((tm) => { if (engine.lodLocked) return; if (tm - last > 0.25 || tm < last) { last = tm; apply(engine.camera.position); } });
    // 成片锁定：整段运镜中任一机位进入近景范围就用近景版
    engine.onLodLock?.((cam, cams) => {
      for (const t of toggles) {
        const near = cams.some((c) => t.box.distanceToPoint(c.position) < NEAR_D);
        t.sets.near.visible = near; t.sets.far.visible = !near;
      }
    });
    timing.cells = cells.size;
  }
  engine.registry.fuhai = {
    islands: L.PENGDAO_YAOTAI.islands,
    /** 福海各台基/岛面/院落的顶面高度；不在范围内返回 null */
    surfaceAt: makeSurfaceAt(sites),
    sites: sites.map((s) => ({ name: s.name, origin: s.o })),
    timing,
  };
  for (const k in trisBy) trisBy[k] = Math.round(trisBy[k] / 1e3) + 'k';
  console.log(`[fuhai] timing ${JSON.stringify(timing)} tris ${JSON.stringify(trisBy)}`);
  return { tris, meshes };
}
