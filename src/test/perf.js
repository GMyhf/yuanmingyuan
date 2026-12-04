// 性能剖析（perf 代理）：按模块统计某个镜头实际绘制的 draw call / 三角形（主通道与阴影通道分开），
// 并在 CPU 上按视锥估算主通道里最重的网格。用法：
//   tools/remote.sh node tools/render.mjs --shot 11 --quality high --profile --out out/perf
//   → 页面里调用 window.__perf(id)，结果打印并写到 out/perf/perfN.json
import * as THREE from 'three';
import { SHADOW_CULL } from '../core/shadowcull.js';
import { REFLECTIONS, REFL_STATS } from '../water/reflection.js';
import { OCC } from '../core/occlusion.js';

/** 统计一个对象（含实例数）在视锥内的三角形；返回 [{key, tris, calls}] */
function frustumTris(roots, camera) {
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const out = new Map();
  const sphere = new THREE.Sphere();
  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverseVisible((m) => {
      if (!(m.isMesh || m.isPoints || m.isLine) || !m.geometry) return;
      const g = m.geometry;
      if (m.frustumCulled !== false) {
        if (m.isInstancedMesh || m.isBatchedMesh) {
          if (!m.boundingSphere) m.computeBoundingSphere?.();
          if (m.boundingSphere) { sphere.copy(m.boundingSphere).applyMatrix4(m.matrixWorld); if (!frustum.intersectsSphere(sphere)) return; }
        } else {
          if (!g.boundingSphere) g.computeBoundingSphere();
          sphere.copy(g.boundingSphere).applyMatrix4(m.matrixWorld);
          if (!frustum.intersectsSphere(sphere)) return;
        }
      }
      let n = (g.index ? g.index.count : g.attributes.position?.count || 0) / 3;
      if (g.drawRange && g.drawRange.count !== Infinity) n = Math.min(n, g.drawRange.count / 3);
      if (m.isInstancedMesh) n *= m.count;
      if (m.isBatchedMesh) n = (g.index ? g.index.count : g.attributes.position.count) / 3; // 上限
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      const key = (m.name || '') + '|' + (mat?.name || mat?.type || '') + (m.isInstancedMesh ? '|inst' : '');
      const e = out.get(key) || { key, tris: 0, calls: 0 };
      e.tris += n; e.calls += Array.isArray(m.material) ? m.material.length : 1;
      out.set(key, e);
    });
  }
  return [...out.values()];
}

// 页内 A/B（perf r4）：同一次页面加载里切换开关重渲，避免两次运行之间别的代理改了代码造成的差异。
// render.mjs --ab <名称,...> 先按正常设置出图，再关掉这些开关出 shotN_A.png。
export const AB_TOGGLES = {
  unb: (on) => { SHADOW_CULL.cullUnbounded = on; },
  shcull: (on) => { SHADOW_CULL.enabled = on; },
  proxy: (on) => { SHADOW_CULL.proxy = on; },
  swap: (on) => { SHADOW_CULL.swapGeometry = on; },
  far: (on) => { SHADOW_CULL.farProxy = on; },
  slice: (on) => { SHADOW_CULL.sliceCull = on; },
  slicepad: (on) => { SHADOW_CULL.slicePadMode = on ? 'exact' : 'fixed'; }, // perf r5：精确切片余量 / 旧的固定余量
  reflrect: (on) => { for (const rf of REFLECTIONS) { rf.cullRect = on; rf.invalidate(); } }, // perf r8：反射只画水面矩形 / 整幅
  // perf r8：关 = 反射图清成品红并停更（检验水面是否真被挡住：A 图与正常图相同即反射不可见）
  reflmagenta: (on) => {
    for (const rf of REFLECTIONS) {
      rf.enabled = on; rf.invalidate();
      if (!on) {
        const r = rf.engine.renderer, prev = r.getRenderTarget(), c = new THREE.Color(), a = r.getClearAlpha();
        r.getClearColor(c); r.setRenderTarget(rf.rt); r.setClearColor(0xff00ff, 1); r.clear(true, false, false);
        r.setClearColor(c, a); r.setRenderTarget(prev);
      }
    }
  },
  reflocc: (on) => { for (const rf of REFLECTIONS) { rf.occlusion = on; rf._vis = null; rf.invalidate(); } }, // perf r8：遮挡查询跳过反射
  reflkey: (on) => { for (const rf of REFLECTIONS) { rf.legacyKey = !on; rf.invalidate(); } }, // perf r8：反射缓存 1 cm 容差 / 旧键
  occ: (on) => { OCC.enabled = on; }, // perf r8：主通道样本间遮挡跳过
  noop: () => {}, // perf r8：空开关（测同一页面两次渲染之间的本底差异）
  veglod: (on) => { if (on) SHADOW_CULL.lodResolver = SHADOW_CULL.__lodResolver ?? SHADOW_CULL.lodResolver; else { SHADOW_CULL.__lodResolver = SHADOW_CULL.lodResolver; SHADOW_CULL.lodResolver = null; } },
};

export function installPerf(engine, shotById) {
  // perf r5：植被主通道三角形预算的页内 A/B（关 = 用 ?abVegTris=（默认 1000 万）作 vegTris，下次 applyShot 生效）
  const vt0 = engine.params?.get?.('vegTris');
  AB_TOGGLES.vegbudget = (on) => {
    if (on) { if (vt0) engine.params.set('vegTris', vt0); else engine.params.delete('vegTris'); }
    else engine.params.set('vegTris', engine.params.get('abVegTris') || '10000000');
  };
  window.__abSet = (names, on) => { for (const n of String(names).split(',')) { if (!AB_TOGGLES[n]) throw new Error('unknown A/B toggle ' + n); AB_TOGGLES[n](on); } };
  const r = engine.renderer;
  // perf r8：反射 pass 按相机位姿缓存；景深抖动会移动相机，所以计时那次（spp 4）之后第一次 one() 会重渲反射、
  // 之后几次走缓存——旧版把这部分误记进了"阴影"（镜头 16 的 29 M）。现在每次测量前作废缓存，反射单独计数。
  // perf r8：主通道遮挡跳过（core/occlusion.js）只在同一张静帧的样本之间生效，所以测量用 spp 2、只计最后一个样本
  // （稳态：静帧 / 视频每帧的第 2 个样本起都是这个数）；first = 第 1 个样本（全量提交，含反射 pass）。
  // 报告里 main = 主通道（不含反射），shadow = 阴影，refl = 一次反射 pass（每张静帧只渲一次）。
  const resetCounters = () => {
    REFL_STATS.tris = 0; REFL_STATS.calls = 0; REFL_STATS.passes = 0; REFL_STATS.skipped = 0; REFL_STATS.occluded = 0; REFL_STATS.area = 0; REFL_STATS.objTris = new Map();
    if (SHADOW_CULL.count) { SHADOW_CULL.cascadeTris = []; SHADOW_CULL.cascadeTrisAll = []; SHADOW_CULL.objTris = new Map(); }
    OCC.stats = { queried: 0, skipped: 0, skippedTris: 0 };
  };
  const one = async (spp = OCC.enabled ? 2 : 1) => {
    for (const rf of REFLECTIONS) rf.invalidate();
    REFL_STATS.count = true; resetCounters();
    const rs = engine.renderSample;
    // 最后一个样本前再作废反射缓存：反射 pass 单独计一次（实际渲染里它每张静帧只在第一个样本渲一次，见 reflection.js）
    engine.renderSample = function (i, o) { if (i === spp - 1 && i > 0) { resetCounters(); for (const rf of REFLECTIONS) rf.invalidate(); } return rs.call(this, i, o); };
    try { await engine.renderStill(spp); } finally { REFL_STATS.count = false; engine.renderSample = rs; }
    return { calls: engine.stats.calls, tris: engine.stats.triangles, ms: engine.stats.renderMs, rTris: REFL_STATS.tris, rCalls: REFL_STATS.calls, rPasses: REFL_STATS.passes, rSkipped: REFL_STATS.skipped + REFL_STATS.occluded, rOcc: REFL_STATS.occluded, rArea: REFL_STATS.area, occ: { ...OCC.stats } };
  };
  window.__perf = async (shotId, { top = 30, timeSpp = 4, perModule = true } = {}) => {
    engine.applyShot(shotById(shotId));
    const first = await one(1); // 预热（延迟编译的着色器）；单样本 = 不做遮挡跳过的全量提交
    // 每样本耗时（含阴影与后期）
    await engine.renderStill(timeSpp);
    const msPerSample = +(engine.stats.renderMs / timeSpp).toFixed(1);
    SHADOW_CULL.count = true; SHADOW_CULL.cascadeTris = []; SHADOW_CULL.cascadeTrisAll = []; SHADOW_CULL.objTris = new Map();
    const all = await one();
    SHADOW_CULL.count = false;
    // perf r4：按 renderBufferDirect 实际提交计数（含 frustumCulled = false 的植被分页）
    const cascadeMTris = SHADOW_CULL.cascadeTrisAll.map((t) => +((t || 0) / 1e6).toFixed(2));
    // 阴影通道最重的对象（按模块归属）
    const owner = new Map();
    for (const [name, objs] of Object.entries(engine.moduleRoots || {})) for (const o of objs) o.traverse((m) => owner.set(m, name));
    const shRows = new Map();
    for (const [o, e] of SHADOW_CULL.objTris) {
      const src = o.userData.__shSrc || o; // 逐级联代理 → 源网格
      const key = (owner.get(src) || '?') + '|' + (src.name || src.parent?.name || src.type).replace(/:p\d+$|#bin\d+(lo)?$/, '');
      const r = shRows.get(key) || { key, c: [0, 0, 0, 0], tot: 0, calls: 0 };
      for (let i = 0; i < 4; i++) r.c[i] += e[i];
      r.tot += e[4]; r.calls++;
      shRows.set(key, r);
    }
    const shadowTop = [...shRows.values()].sort((a, b) => b.tot - a.tot).slice(0, top)
      .map((r) => ({ key: r.key, mTris: +(r.tot / 1e6).toFixed(3), byCascade: r.c.map((t) => +(t / 1e6).toFixed(2)), objs: r.calls }));
    // perf r5：植被阴影按 LOD 级与级联分项（veg:<变体>:L<l>:<部件>）
    const shadowVegLod = {};
    for (const r of shRows.values()) {
      const mm = /\|veg:[^:]+:L(\d+):(\w+)/.exec(r.key);
      if (!mm) continue;
      const k = 'L' + mm[1] + ':' + mm[2];
      const e = (shadowVegLod[k] ||= [0, 0, 0, 0]);
      for (let i = 0; i < 4; i++) e[i] = +(e[i] + r.c[i] / 1e6).toFixed(2);
    }
    const shadowByModule = {};
    for (const r of shRows.values()) { const m = r.key.split('|')[0]; shadowByModule[m] = +(((shadowByModule[m] || 0) + r.tot / 1e6)).toFixed(3); }
    const cascadeWidths = SHADOW_CULL.widths.map((w) => Math.round(w));
    r.shadowMap.autoUpdate = false;
    const main = await one();
    // 反射 pass 里最重的对象（按模块归属）
    const rfRows = new Map();
    for (const [o, n] of REFL_STATS.objTris) {
      const key = (owner.get(o) || '?') + '|' + (o.name || o.parent?.name || o.type).replace(/:p\d+$|#bin\d+(lo)?$/, '');
      const e = rfRows.get(key) || { key, tris: 0, objs: 0 };
      e.tris += n; e.objs++; rfRows.set(key, e);
    }
    const reflTop = [...rfRows.values()].sort((a, b) => b.tris - a.tris).slice(0, top).map((e) => ({ key: e.key, mTris: +(e.tris / 1e6).toFixed(3), objs: e.objs }));
    const reflByModule = {};
    for (const e of rfRows.values()) { const m = e.key.split('|')[0]; reflByModule[m] = +(((reflByModule[m] || 0) + e.tris / 1e6)).toFixed(3); }
    r.shadowMap.autoUpdate = true;
    // 主通道 = 场景总提交 − 阴影 − 反射；"阴影" = 两次测量之差（两次都含同样的反射 pass）
    const res = {
      shot: shotId, quality: engine.quality.name, msPerSample,
      calls: all.calls, mTris: +(all.tris / 1e6).toFixed(2),
      mainCalls: main.calls - main.rCalls, mainMTris: +((main.tris - main.rTris) / 1e6).toFixed(2),
      shadowCalls: all.calls - main.calls, shadowMTris: +((all.tris - main.tris) / 1e6).toFixed(2),
      firstMTris: +(first.tris / 1e6).toFixed(2), occ: all.occ, occSkippedMTris: +(all.occ.skippedTris / 1e6).toFixed(2),
      reflCalls: main.rCalls, reflMTris: +(main.rTris / 1e6).toFixed(2), reflPasses: main.rPasses, reflSkipped: main.rSkipped, reflArea: +main.rArea.toFixed(3), reflByModule, reflTop,
      cascadeMTris, cascadeWidths, shadowByModule, shadowVegLod, shadowTop, modules: [], top: [],
    };
    const roots = engine.moduleRoots || {};
    if (perModule) {
      for (const [name, objs] of Object.entries(roots)) {
        const vis = objs.map((o) => o.visible);
        objs.forEach((o) => (o.visible = false));
        const a = await one();
        r.shadowMap.autoUpdate = false;
        const b = await one();
        r.shadowMap.autoUpdate = true;
        objs.forEach((o, i) => (o.visible = vis[i]));
        res.modules.push({
          module: name,
          calls: all.calls - a.calls, mTris: +((all.tris - all.rTris - a.tris + a.rTris) / 1e6).toFixed(2),
          mainCalls: main.calls - b.calls, mainMTris: +((main.tris - main.rTris - b.tris + b.rTris) / 1e6).toFixed(2),
          reflMTris: +((main.rTris - b.rTris) / 1e6).toFixed(2),
        });
      }
      res.modules.sort((x, y) => y.mTris - x.mTris);
    }
    // CPU 视锥估算：主通道最重的网格
    const rows = [];
    for (const [name, objs] of Object.entries(roots)) {
      for (const e of frustumTris(objs, engine.camera)) rows.push({ module: name, key: e.key, mTris: +(e.tris / 1e6).toFixed(3), calls: e.calls });
    }
    rows.sort((x, y) => y.mTris - x.mTris);
    res.top = rows.slice(0, top);
    await one(); // 恢复正常状态
    return res;
  };
}
