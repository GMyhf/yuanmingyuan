// ROCKERY：太湖石（孤赏石、峰石、湖岸点石）、黄石叠山（石面、蹬道、山洞）、青石驳岸。
// 归属：rockery。运行在各景区模块之后、植被之前：避让 engine.footprints 中的建筑，自己的石头也登记占地。
//
// 读取：engine.slots 中 tag === 'rock' 的挂点（或 engine.slots.rock 里的全部挂点）：
//   { pos:[x,y,z], size: 主峰高/堆高(米，默认 2.2–3.2), kind: 'peak'|'group'|'lump'|'yellow', facing, companions }
//   （tag 'yellowstone' 或 kind 'yellow' → 黄石叠石堆；其余 → 太湖石峰石组）
// 写出：engine.registry.rockery = { revetLength, counts, tris, shore: 岸线折线 }
import * as THREE from 'three';
import { loadLibrary } from '../rockery/library.js';
import { RockBatch } from '../rockery/batch.js';
import { revetment, taihuGroup, yellowBand, steps, shoreCluster, yellowPile } from '../rockery/compose.js';
import { buildWorldRockery } from '../rockery/world.js';
import { buildCloseHeroes, heroGeo, heroMaterial, HEROES } from '../rockery/close.js';
import { proceduralMaterial } from '../core/materials.js';

export async function build(engine) {
  const t0 = performance.now();
  const lib = await loadLibrary(engine.quality.name);
  const t1 = performance.now();
  const batch = new RockBatch(lib);
  const info = buildWorldRockery(engine, batch);
  batch.flush(engine, 'rockery');
  buildCloseHeroes(engine);   // 第 7 轮：近景镜头的前景太湖石（只在该镜头下显示、首次进入时生成）
  const t2 = performance.now();
  engine.registry.rockery = { ...info, instances: batch.count, tris: batch.tris };
  console.log(`[rockery] library ${Math.round(t1 - t0)} ms, placement ${Math.round(t2 - t1)} ms; ${batch.count} stones, ${(batch.tris / 1e6).toFixed(2)} M tris; ` +
    `revetment ${Math.round(info.revetLength)} m, shore clusters ${info.clusters}, hill faces ${info.bands}, peaks ${info.peaks}; scarps [${(info.scarps || []).join(", ")}]; revet styles ${JSON.stringify(info.revetStyles || {})}`);
}

// ------------------------------------------------------------------ 独立测试场景
// 一块高 1.2 m 的岸地（前缘为青石驳岸，入水），左后方一座土丘（黄石石面 + 山洞 + 蹬道），中间太湖石峰石组，右侧湖岸点石。
const shoreZ = (x) => 6 + 1.4 * Math.sin(x * 0.23) + 0.6 * Math.sin(x * 0.71 + 1.0);
function mound(x, z) { const d = Math.hypot(x + 10, z + 11); return 5.0 * Math.exp(-((d / 8) ** 2)); }
function groundT(x, z) {
  const s = shoreZ(x) - z;   // > 0 在岸上
  const land = 1.2 + mound(x, z) + 0.05 * Math.sin(x * 1.3) * Math.sin(z * 1.1);
  // x > 12：自然缓坡岸（6 m 内降到水下）；其余为驳岸直立岸
  const nat = Math.min(1, Math.max(0, (x - 11) / 2));
  const slope = -1.2 + (land + 1.2) * Math.min(1, Math.max(0, (s + 2) / 8));
  if (s < 0) return nat > 0 ? Math.max(-1.2, slope * nat - 1.2 * (1 - nat)) : -1.2;
  return land * (1 - nat) + slope * nat;
}

function testTerrain(engine) {
  const g = new THREE.PlaneGeometry(80, 70, 320, 280).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i) - 5;
    p.setXYZ(i, x, groundT(x, z), z);
  }
  g.computeVertexNormals();
  const mat = proceduralMaterial({
    name: 'rockeryTestGround', params: { color: 0xffffff, roughness: 0.95 },
    color: `float n = cgVfbm2(cgP.xz * 0.15, 4); float f = cgVnoise2(cgP.xz * 3.0);
      vec3 grass = mix(vec3(0.06, 0.09, 0.03), vec3(0.11, 0.12, 0.045), n) * (0.85 + 0.3 * f);
      vec3 soil = vec3(0.12, 0.10, 0.075);
      vec3 c = mix(soil, grass, smoothstep(0.6, 1.1, cgP.y) * smoothstep(0.2, 0.7, cgN.y));
      c = mix(vec3(0.07, 0.075, 0.07), c, smoothstep(0.25, 0.6, cgN.y));   // 直立岸（驳岸背后的兜底石色）
      diffuseColor.rgb = c;`,
  });
  engine.add(new THREE.Mesh(g, mat), { castShadow: false, receiveShadow: true });
  // 水面（简单的深绿灰水，测试用）
  const w = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: 0x1a2a26, roughness: 0.08, metalness: 0, ior: 1.33 }));
  w.position.set(0, 0.03, 200);
  engine.add(w, { castShadow: false, receiveShadow: true });
}

// 全园检视视角（?test=rockery&params=world=1&view=n）：在完整世界里近看叠石
const WORLD_VIEWS = [
  { pos: [130, 38, 470], target: [40, 6, 395], fov: 40 },      // 0 正大光明殿后寿山：峰石林、叠石
  { pos: [45, 14, 70], target: [0, 1.5, 116], fov: 45 },        // 1 九州清晏岛北岸驳岸
  { pos: [860, 14, -5], target: [822, 2, -40], fov: 45 },        // 2 蓬岛瑶台驳岸与湖岸点石
  { pos: [40, 30, -250], target: [-15, 8, -320], fov: 45 },      // 3 上下天光后的土岗：黄石石面
  { pos: [820, 30, -280], target: [752, 6, -322], fov: 45 },     // 4 方壶胜境西岗峰石
  // r2：叠山陡坎（heightfield.SCARPS）与金鱼池
  { pos: [-4, 16, 452], target: [-22, 6, 410], fov: 50 },        // 5 寿山南坎
  { pos: [-24, 16, -258], target: [-36, 7, -298], fov: 50 },     // 6 上下天光后山坎
  { pos: [866, 30, -512], target: [878, 19, -549], fov: 50 },    // 7 方壶后山坎
  { pos: [-150, 14, 26], target: [-176, 0, 0], fov: 50 },        // 8 坦坦荡荡金鱼池（地形下挖）
  { pos: [-30, 14, 590], target: [10, 0, 558], fov: 50 },        // 9 金水河
];

export async function test(engine) {
  if (engine.params.get('world')) {
    const tg = engine.scene.getObjectByName('testGround');
    if (tg) tg.visible = false;
    const { buildWorld } = await import('../world/index.js');
    await buildWorld(engine);
    return { views: WORLD_VIEWS };
  }
  if (engine.params.get('hero')) return testHero(engine);
  const t0 = performance.now();
  const lib = await loadLibrary(engine.quality.name);
  const batch = new RockBatch(lib);
  const rng = engine.rng('rockery-test');
  testTerrain(engine);
  const lod = () => 0;
  // 驳岸
  const shore = [];
  for (let x = -34; x <= 34; x += 0.5) shore.push([x, shoreZ(x)]);
  const toWater = (x) => { const d = 1.4 * 0.23 * Math.cos(x * 0.23) + 0.6 * 0.71 * Math.cos(x * 0.71 + 1.0); const l = Math.hypot(d, 1); return [-d / l, 1 / l]; };
  revetment(batch, rng, shore.filter((p) => p[0] < 12), { ground: groundT, toWater: (x) => toWater(x), lod });
  // 右侧自然岸：点石
  for (let x = 14; x < 30; x += rng.range(2.5, 4.5)) shoreCluster(batch, rng, x, shoreZ(x), { ground: groundT, toWater: (xx) => toWater(xx), lod, kind: 'mix' });
  // 太湖石峰石组与孤赏石
  taihuGroup(batch, rng, 3.5, -1.5, { ground: groundT, height: 3.6, lod: 0, variant: 0 });
  taihuGroup(batch, rng, 9.5, -5, { ground: groundT, height: 2.6, lod: 0, variant: 1, companions: 2 });
  taihuGroup(batch, rng, 13, 0.5, { ground: groundT, height: 1.9, lod: 0, variant: 3, companions: 1 });
  for (let i = 0; i < 4; i++) taihuGroup(batch, rng, 18 + i * 3.2, -9 + (i % 2) * 2.5, { ground: groundT, height: 2.2 + 0.9 * (i % 3), lod: 0, variant: 4 + i, companions: 1 });
  yellowPile(batch, rng, 24, -2, { ground: groundT, height: 3.2, lod: 0 });
  // 土丘：黄石石面（等高线 ~1.6 m）+ 山洞 + 蹬道
  const line = [];
  for (let a = -1.25; a <= 1.15; a += 0.12) {
    const dir = [Math.sin(a), Math.cos(a)];
    const r = 8 * Math.sqrt(Math.log(5.0 / 1.6));
    line.push({ x: -10 + dir[0] * r, z: -11 + dir[1] * r, nx: dir[0], nz: dir[1] });
  }
  yellowBand(batch, rng, line, { ground: groundT, lod, tiers: 3, cave: 0.55 });
  const path = [];
  for (let t = 0; t <= 1; t += 0.05) { const a = -1.75 + 0.35 * t, r = lerp(14, 2.5, t); path.push([-10 + Math.sin(a) * r, -11 + Math.cos(a) * r]); }
  steps(batch, rng, path, { ground: groundT, lod });
  batch.flush(engine, 'rockery-test');
  console.log(`[rockery] test built in ${Math.round(performance.now() - t0)} ms: ${batch.count} stones, ${(batch.tris / 1e6).toFixed(2)} M tris`);
  return {
    views: [
      { pos: [10, 8, 26], target: [-2, 1.2, -3], fov: 45 },
      { pos: [7.5, 3.2, 5.5], target: [3.5, 2.0, -1.5], fov: 42 },
      { pos: [1.5, 1.9, 14], target: [-4, 0.6, 6], fov: 42 },
      { pos: [-4, 4.5, 5], target: [-9, 2.2, -5], fov: 48 },
      { pos: [-19, 2.8, -4.5], target: [-17, 1.4, -12], fov: 50 },
    ],
  };
}
const lerp = (a, b, t) => a + (b - a) * t;

// 第 8 轮：近景太湖石精模检视（?test=rockery&params=hero=1）：镜头 14 的三块石头并排立在水里
function testHero(engine) {
  testTerrain(engine);
  const H = HEROES[0];
  const mat = heroMaterial();
  const xs = [-2.2, 0.6, 2.6];
  H.rocks.forEach((r, i) => {
    const t0 = performance.now();
    const geo = heroGeo(H, i);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(xs[i], -0.85, 10.5 + (i === 0 ? 0 : 0.8));
    m.rotation.y = -geo.userData.faceAng + (i - 1) * 0.3;
    engine.add(m, { castShadow: true, receiveShadow: true });
    console.log(`[rockery] hero ${i} ${r[0]} ${r[1]} m：${(geo.index.count / 3e3).toFixed(0)} k 三角形，${Math.round(performance.now() - t0)} ms`);
  });
  return {
    views: [
      { pos: [0.4, 0.9, 18.5], target: [0.2, 0.9, 10.5], fov: 45 },     // 0 人眼贴水，正面
      { pos: [-4.5, 1.2, 14.5], target: [-1.8, 1.3, 10.5], fov: 40 },   // 1 峰石近看（侧逆光）
      { pos: [-2.0, 1.4, 13.2], target: [-2.2, 1.2, 10.5], fov: 45 },   // 2 峰石 3 m 特写
      { pos: [5.5, 1.0, 15.0], target: [2.0, 0.5, 11.0], fov: 40 },     // 3 团石近看
    ],
  };
}
