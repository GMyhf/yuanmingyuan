// 植被模块：北京乡土树种——垂柳、油松、白皮松、侧柏/桧柏、国槐、榆、银杏、梧桐、桃杏、竹丛、灌木。
// 全部几何与纹理在代码里生成（src/vegetation/*、src/materials/foliage.js），零外部素材。
//   build(engine)：按地形、水面、建筑占地（engine.footprints）与挂点（engine.slots）散布全园植被，
//                  按当前镜头逐实例分 LOD（近景真几何叶片 → 叶团 → billboard）并剔除。
//   test(engine)：原点附近的独立场景：每个树种近景一排 + 一片混交林远景。
// 移植改写自 athenaion src/modules/vegetation.js（MIT，见 NOTICE）。
import * as THREE from 'three';
import { VegSystem } from '../vegetation/instances.js';
import { buildLibrary } from '../vegetation/library.js';
import { WIND, BARK_NEAR } from '../materials/foliage.js';
import { RNG } from '../core/rng.js';
import { ATMO } from '../core/atmosphere.js';

function hookSystem(engine, sys) {
  // 调试开关：?vegNoAtmo=1 关闭空气透视，?vegLod=n 强制某级 LOD
  if (engine.params.get('vegNoAtmo')) ATMO.uAtmoEnabled.value = 0;
  if (engine.params.get('vegLod')) sys.forceLod = Number(engine.params.get('vegLod'));
  engine.add(sys.group);
  engine.onShot((shot) => {
    BARK_NEAR.value = shot && shot.close ? 1 : 0;   // 第 7 轮：近景镜头的树皮近看细节
    sys.resetHistory();
    const s = sys.update(engine.camera);
    console.log(`[vegetation] shot LOD: drawn ${s.drawn}/${s.instances} instances, ~${(s.tris / 1e6).toFixed(2)} M tris (LOD scale ${s.lodScale})${sys.reflMode === 1 ? `, 反射 ~${(s.reflTris / 1e6).toFixed(2)} M` : ''}, ${s.updateMs} ms`);
    if (engine.params.get('vegHist')) console.log('[vegetation] LOD 分布（树种 距离段:各级实例数）\n' + sys.distHistogram(engine.camera));
  });
  engine.onUpdate((t) => { WIND.uWindTime.value = t; sys.maybeUpdate(engine.camera); });
  // 成片：整段运镜锁定一次（选档按最近机位，视锥取整段并集）
  engine.onLodLock?.((cam, cams) => {
    sys.lockCams = cams; sys.resetHistory(); sys.update(cam); sys.lockCams = null;
  });
  engine.registry.vegetation = sys;
}

export async function build(engine) {
  const t0 = performance.now();
  const sys = new VegSystem(engine);
  const lib = buildLibrary(sys, engine);
  const { scatterWorld } = await import('../vegetation/scatter.js');
  const st = scatterWorld(engine, sys, lib);
  // V13.9：西洋楼线法山门楼与盘山道的树干剔除。scatter 之后按位置过滤（不进入散布随机序列）：
  // 其余树的位置与散布随机流不变，只去掉落在门楼矩形或盘山道中线 1.05 m 内的实例
  {
    const cull = engine.registry.xiyangVegCull?.xianfashan;
    if (cull) {
      const hitRect = (x, z) => cull.rects.some(([cx, cz, hw, hd]) => Math.abs(x - cx) < hw && Math.abs(z - cz) < hd);
      const hitPath = (x, z) => {
        const P = cull.path;
        for (let i = 0; i < P.length - 1; i++) {
          const [ax, az] = P[i], [bx, bz] = P[i + 1], ex = bx - ax, ez = bz - az;
          const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
          if (Math.hypot(x - ax - ex * t, z - az - ez * t) < cull.pathR) return true;
        }
        return false;
      };
      let removed = 0;
      for (const v of sys.variants) {
        if (!v.inst.length) continue;
        v.inst = v.inst.filter((it) => { if (hitRect(it.x, it.z) || hitPath(it.x, it.z)) { removed++; return false; } return true; });
      }
      st.cull = removed;
      console.log(`[vegetation] xiyang xianfashan cull: ${removed} instances (gates / hill path)`);
    }
  }
  // 第 8 轮：近景镜头 12、16 的压顶岸柳（scatter 之后追加，不进入散布随机序列；只在对应近景机位附近画）
  const { addOverhangs } = await import('../vegetation/overhang.js');
  st.overhang = addOverhangs(sys, engine, sys.speciesDefs.willow.materials, sys.speciesDefs.willow.px);
  sys.finalize();
  hookSystem(engine, sys);
  // 第 9 轮（understory）：近景镜头树下与路边的地被（只读树的位置；独立随机流；只在近景机位附近画）
  try { (await import('../vegetation/understory.js')).buildUnderstory(engine, sys); } catch (e) { console.error('[understory]', e.stack || e); }
  console.log(`[vegetation] built ${sys.stats.instances} instances (${Object.entries(st).map(([k, v]) => `${k} ${v}`).join(', ')}) in ${Math.round(performance.now() - t0)} ms`);
}

export async function test(engine) {
  const sys = new VegSystem(engine);
  const lib = buildLibrary(sys, engine);
  const rng = new RNG('veg-test');
  const P = engine.params;
  const tint = () => [rng.range(0.92, 1.06), rng.range(0.94, 1.04), rng.range(0.9, 1.0)];
  const place = (v, x, z, s = 1, yaw = rng.random() * 6.28) => sys.add(v, x, 0, z, yaw, s, { tint: tint(), width: rng.range(0.92, 1.08) });
  // --- 视角 0：针叶 + 垂柳一排（油松三种姿态、白皮松、侧柏/桧柏、垂柳）
  const row0 = [lib.pine[0], lib.pine[1], lib.pine[2], lib.baipi[0], lib.bai[0], lib.bai[1], lib.bai[2] || lib.bai[0], lib.willow[0], lib.willow[1]];
  row0.forEach((v, i) => place(v, -48 + i * 12, -30 - (i % 2) * 5, 1, i * 0.7));
  // --- 视角 1：阔叶一排（国槐、榆、银杏、梧桐、桃杏、竹丛、灌木、灌丛）
  const row1 = [lib.huai[0], lib.huai[1], lib.elm[0], lib.ginkgo[0], lib.wutong[0], lib.peach[0], lib.peach[1], lib.bamboo[0], lib.shrub[0], lib.thicket[0]];
  row1.forEach((v, i) => place(v, 300 - 40.5 + i * 9, -30 - (i % 2) * 5, 1, i * 0.9));
  // --- 视角 2/5：一片混交林（土山松柏林 + 水边柳 + 槐榆杂木），从高处俯瞰（≈ 镜头 2 的距离）
  for (let i = 0; i < 3500; i++) {
    const x = rng.range(-500, 500), z = rng.range(-1400, -250);
    const r = rng.random();
    const set = r < 0.28 ? lib.pine : r < 0.42 ? lib.bai : r < 0.55 ? lib.willow : r < 0.72 ? lib.huai : r < 0.8 ? lib.elm : r < 0.85 ? lib.baipi : r < 0.88 ? lib.peach : r < 0.9 ? lib.ginkgo : r < 0.92 ? lib.bamboo : lib.shrub;
    place(set[Math.floor(rng.random() * set.length)], x, z, rng.range(0.8, 1.2));
  }
  sys.finalize();
  hookSystem(engine, sys);
  if (P.get('atlas')) {
    // 调试：把三张图集作为不受光的平面摆出来（视角 6）
    const { coniferAtlas, leafAtlas, willowAtlas } = await import('../vegetation/atlas.js');
    const mk = (tex, x) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ map: tex, transparent: false, alphaTest: 0.02, side: THREE.DoubleSide }));
      m.position.set(x, 12, -3000); m.userData.noPatch = true; m.material.userData.noPatch = true;
      engine.scene.add(m);
    };
    mk(coniferAtlas(), -21); mk(leafAtlas(), 0); mk(willowAtlas(), 21);
  }
  const sun = P.get('sunEl') ? { azimuth: Number(P.get('sunAz') || 125), elevation: Number(P.get('sunEl')) } : { azimuth: 150, elevation: 38 };
  const views = [
    { pos: [0, 4, 10], target: [0, 6.5, -30], fov: 62 },            // 0 针叶 + 柳
    { pos: [300, 3, 4], target: [300, 4.5, -30], fov: 62 },         // 1 阔叶
    { pos: [0, 95, 0], target: [0, 0, -420], fov: 42 },             // 2 混交林俯瞰（镜头 2 的距离感）
    { pos: [42, 2.0, -12], target: [44, 5, -32], fov: 58 },         // 3 垂柳近景
    { pos: [-40, 3.0, -12], target: [-44, 7.5, -32], fov: 62 },     // 4 油松近景
    { pos: [0, 400, 600], target: [0, 0, -800], fov: 45 },          // 5 高空俯瞰（billboard 带）
    { pos: [0, 12, -2965], target: [0, 12, -3000], fov: 50 },       // 6 图集（?atlas=1）
    { pos: [284, 2.0, -4], target: [282, 4, -32], fov: 55 },        // 7 桃杏、竹、灌木近景
  ];
  return { views: views.map((v) => ({ ...v, sun })) };
}
