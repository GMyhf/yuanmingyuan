// 福海景区总装：蓬岛瑶台、方壶胜境、沿岸景点。每个分区一个 Kit（按材质合并网格，便于视锥剔除）。
import { Kit } from './kit.js';
import { buildPengdao } from './pengdao.js';
import { buildFanghu } from './fanghu.js';
import { buildShore } from './shore.js';
import { makeSurfaceAt } from './ctx.js';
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
  // arch-cn 建筑按分区合并（每区十来个 draw call）。第 3 轮：近景版 / 远景版 / 共用 三组，
  // 相机离分区中心超过 FAR_D 时只显示远景版（鸟瞰镜头 11 等），近处只显示近景版。
  if (arch) {
    const FAR_D = 900;
    const zones = new Map();
    for (const s of sites) {
      const key = s.kit.name;
      if (!zones.has(key)) zones.set(key, { near: [], far: [], both: [], c: [0, 0], n: 0 });
      const zn = zones.get(key);
      for (const g of s.groups) (g.userData.fhBoth ? zn.both : zn.near).push(g);
      zn.far.push(...s.farGroups);
      zn.c[0] += s.o[0]; zn.c[1] += s.o[1]; zn.n++;
    }
    const toggles = [];
    for (const [name, zn] of zones) {
      const c = [zn.c[0] / zn.n, zn.c[1] / zn.n];
      const sets = {};
      for (const k of ['near', 'far', 'both']) {
        if (!zn[k].length) continue;
        const merged = arch.ARCH.mergeByMaterial(zn[k], { name: `fuhai-arch-${name}-${k}` });
        engine.add(merged);
        sets[k] = merged;
        merged.traverse((m) => { if (m.isMesh) { meshes++; const g = m.geometry; const t = (g.index ? g.index.count : g.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1); if (k !== 'far') tris += t; trisBy[`arch-${name}-${k}`] = (trisBy[`arch-${name}-${k}`] || 0) + t; } });
      }
      // 分区半径：沿岸景点分散，按各点到相机的最近距离判断
      const pts = sites.filter((s) => s.kit.name === name).map((s) => s.o);
      if (sets.near && sets.far) toggles.push({ sets, pts, c });
    }
    const apply = (cam) => {
      for (const t of toggles) {
        let d = Infinity;
        for (const p of t.pts) d = Math.min(d, Math.hypot(cam.x - p[0], cam.y, cam.z - p[1]));
        const near = d < FAR_D;
        if (t.sets.near.visible !== near) { t.sets.near.visible = near; t.sets.far.visible = !near; }
      }
    };
    for (const t of toggles) t.sets.far.visible = false;
    engine.onShot(() => apply(engine.camera.position));
    let last = -1;
    engine.onUpdate((tm) => { if (tm - last > 0.25 || tm < last) { last = tm; apply(engine.camera.position); } });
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
