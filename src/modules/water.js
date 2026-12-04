// WATER：圆明园全部静水面（后湖、前湖、福海、河道、长春园水系、西洋楼方河），常水位 y = 0，
// 形状由 heightfield.waterSDF 决定；平面反射、细波纹、近岸变浅变清、岸边湿痕；荷叶荷花、芦苇、菖蒲。
// 结构改写自 athenaion src/modules/water.js（MIT，见 NOTICE），去掉了瀑布/海洋/激流。
//
// 对外：engine.registry.water = {
//   level, depthAt(x,z), isWater(x,z), uniforms, surface, reflection, maps,
//   heightTexture, heightBounds, plants: { stats }, createPoolWater(opts)  // 见 src/water/surface.js
// }
import * as THREE from 'three';
import * as L from '../world/layout.js';
import { waterSDF } from '../world/heightfield.js';
import { captureHeightMap } from '../water/heightmap.js';
import { OceanTile } from '../water/ocean.js';
import { PlanarReflection } from '../water/reflection.js';
import { createWaterSurface, createPoolWater, POOL_SHARED, NEAR_W } from '../water/surface.js';
import { scanWater, buildWaterGeometry, buildShoreWet, mergeWaterGeometry, WATER_BOUNDS } from '../water/shore.js';
import { buildAquaticPlants, AQ_WIND } from '../water/plants.js';

export const NEAR_BOUNDS = WATER_BOUNDS;
export const FAR_BOUNDS = [-6000, -6000, 6000, 6000];

export async function build(engine) {
  const t0 = performance.now();
  const q = engine.quality;
  const level = L.WATER_LEVEL ?? 0;

  // ---- 地形捕获（水深、岸线）
  const near = captureHeightMap(engine, { bounds: NEAR_BOUNDS, res: q.detail >= 1 ? 2048 : 1536 });
  const far = captureHeightMap(engine, { bounds: FAR_BOUNDS, res: 512 });
  const maps = { near, far };
  const groundH = (x, z) => near.sample(x, z) ?? far.sample(x, z) ?? -2;
  const depthAt = (x, z) => level - groundH(x, z);
  const t1 = performance.now();
  if (engine.params?.get?.('waterLog')) {
    const { heightAt } = await import('../world/heightfield.js');
    for (const [x, z] of [[-82, 15], [0, 0], [820, 100], [0, 300]]) console.log(`[water] probe ${x},${z}: capture ${near.sample(x, z)?.toFixed(2)} heightAt ${heightAt(x, z).toFixed(2)} sdf ${waterSDF(x, z).toFixed(1)}`);
  }

  // ---- 水面网格（只铺水系附近）
  const scan = scanWater(8);
  let geo = buildWaterGeometry(scan, level, 14);
  // landscape r6b：园外昆明湖（镜头 11 鸟瞰）：16 m 粗网格，并入同一张水面网格
  const KM = L.FAR.kunminghu;
  if (KM) {
    const xs = KM.poly.map((p) => p[0]), zs = KM.poly.map((p) => p[1]);
    const kmScan = scanWater(16, [Math.min(...xs) - 64, Math.min(...zs) - 64, Math.max(...xs) + 64, Math.max(...zs) + 64]);
    geo = mergeWaterGeometry(geo, buildWaterGeometry(kmScan, level, 24));
  }
  const t2 = performance.now();

  // ---- 水生植物
  const plants = buildAquaticPlants(engine, { depthAt, sdf: waterSDF, scan, level });
  const tp = performance.now();
  engine.add(plants.group, { castShadow: true, receiveShadow: true });
  // r4：荷叶、芦苇贴水的细碎影子只在最近一级级联里画（远级联里只是噪点，却占 2–5 M 三角形）
  plants.group.traverse((o) => { if (o.isMesh) o.userData.shadowCascades = 1; });
  // ---- 波纹纹理、平面反射、水面
  const ocean = new OceanTile({ n: 256, size: 18, wind: 3.2, windDir: 0.9, seed: 11 });
  POOL_SHARED.ocean = ocean;
  const reflection = new PlanarReflection(engine, { level, scale: q.name === 'preview' ? 0.8 : 0.85 }); // r3：preview 0.6→0.8，镜头 4、5 的倒影不再成马赛克
  const water = createWaterSurface(engine, { geo, maps, ocean, reflection, level, time: POOL_SHARED.time, lotus: plants.mask });
  engine.add(water.group, { castShadow: false, receiveShadow: true });

  // ---- 岸边湿痕
  const wet = buildShoreWet(scan, near, { level, step: q.detail >= 1 ? 1.2 : 2.0 });
  engine.add(wet, { castShadow: false, receiveShadow: false });
  reflection.hidden.push(wet);
  if (engine.params?.get?.('waterNoWet')) wet.visible = false;   // 调试：隐藏湿痕
  const t3 = performance.now();

  engine.onUpdate((t) => {
    ocean.update(t);
    POOL_SHARED.time.value = t;
    AQ_WIND.uAqTime.value = t;
  });

  // 所有模块构建完成后（第一次 applyShot）按建筑/桥/码头占地剔除水生植物
  let culled = false;
  const debug0 = water.uniforms.uDebug.value;
  engine.onShot((shot) => {
    if (!culled) {
      culled = true;
      const n = plants.cullByFootprints(engine.footprints);
      if (n) console.log(`[water] 按占地剔除水生植物 ${n} 株`);
    }
    const U = water.uniforms;
    NEAR_W.value = shot.close ? 1 : 0;   // 第 7 轮：近景镜头打开近处水面细节（毛细波纹、浮萍）
    U.uDebug.value = shot.waterDebug ?? debug0;
    for (const [k, v] of Object.entries(shot.waterTune || {})) {
      if (!U[k]) continue;
      if (Array.isArray(v) && U[k].value?.fromArray) U[k].value.fromArray(v); else U[k].value = v;
    }
    const sky = engine.registry.skyEnvScale;
    if (sky) U.uEnvBoost.value = 1 / sky;
  });

  engine.registry.water = {
    level, maps, depthAt,
    isWater: (x, z) => waterSDF(x, z) < 0 && depthAt(x, z) > 0,
    surface: water.surface, uniforms: water.uniforms, reflection, ocean,
    heightTexture: near.tex, heightBounds: near.bounds,
    plants: { stats: plants.stats },
    createPoolWater: (opts) => createPoolWater({ engine, ...opts }),
  };

  const ms = Math.round(performance.now() - t0);
  const s = plants.stats;
  console.log(`[water] built in ${ms} ms（捕获 ${Math.round(t1 - t0)} ms：${near.meshes} 网格 ${near.W}x${near.H}；水面网格 ${Math.round(t2 - t1)} ms ${geo.index.count / 3} 三角形；` +
    `湿痕 ${Math.round(t3 - tp)} ms ${wet.geometry.index.count / 3} 三角形；植物 ${Math.round(tp - t2)} ms：立叶 ${s.leafRaised}、花 ${s.flowers}、苞 ${s.buds}、芦苇 ${s.reeds}、菖蒲 ${s.calamus}，${(s.tris / 1e6).toFixed(2)} M 三角形）`);
}

// ------------------------------------------------------------------ 独立测试：真实地形 + 水
export const TEST_VIEWS = [
  // 0：后湖西岸荷花片区近景（低机位）
  { pos: [-40, 4.5, 30], target: [-85, 0, 5], fov: 50 },
  // 1：后湖俯瞰向北（类似镜头 3）
  { pos: [-30, 48, 130], target: [0, 8, -140], fov: 40 },
  // 2：福海南岸向北（类似镜头 4）
  { pos: [830, 70, 300], target: [820, 4, -60], fov: 34 },
  // 3：岸边芦苇、湿痕特写
  { pos: [745, 1.8, 140], target: [700, 0.6, 172], fov: 50 },
  // 4：小水池（createPoolWater）
  { pos: [-104, 5, 20], target: [-118, 1.4, 4], fov: 45 },
];

export async function test(engine) {
  for (const o of engine.scene.children) if (o.name === 'testGround') o.visible = false;
  const terrain = await import('./terrain.js');
  await terrain.build(engine);
  await build(engine);
  // 倒影检验用的几根柱子与一个"亭子"体块
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.35, 0.05, 0.03), roughness: 0.6 });
  const roof = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.12, 0.12, 0.12), roughness: 0.7 });
  const g = new THREE.Group();
  for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 5, 12), mat); c.position.set(x, 2.5, z); g.add(c); }
  const r = new THREE.Mesh(new THREE.ConeGeometry(7.5, 3.5, 4), roof); r.position.y = 6.6; r.rotation.y = Math.PI / 4; g.add(r);
  g.position.set(-118, 1.3, -10);
  engine.add(g, { castShadow: true, receiveShadow: true });
  // 小水池（createPoolWater）检验：亭前 10×5 m 石砌方池，水位 1.65 m，深 0.6 m
  const stone = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.55, 0.53, 0.5), roughness: 0.8 });
  const basin = new THREE.Group();
  for (const [w, d, x, z] of [[11, 0.5, 0, -2.75], [11, 0.5, 0, 2.75], [0.5, 6, -5.25, 0], [0.5, 6, 5.25, 0]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, d), stone); b.position.set(x, 1.45, z); basin.add(b); }
  const floor = new THREE.Mesh(new THREE.BoxGeometry(10, 0.2, 5), stone); floor.position.y = 0.95; basin.add(floor);
  basin.position.set(-118, 0, 6);
  engine.add(basin, { castShadow: true, receiveShadow: true });
  const pool = await engine.registry.water.createPoolWater({ shape: [[-123, 3.5], [-113, 3.5], [-113, 8.5], [-123, 8.5]], level: 1.65, depth: 0.6 });
  engine.add(pool, { castShadow: false, receiveShadow: true });
  return { views: TEST_VIEWS.map((v) => ({ ...v, sun: { azimuth: 125, elevation: 35 } })) };
}
