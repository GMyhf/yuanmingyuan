// 性能剖析（perf 代理）：按模块统计某个镜头实际绘制的 draw call / 三角形（主通道与阴影通道分开），
// 并在 CPU 上按视锥估算主通道里最重的网格。用法：
//   tools/remote.sh node tools/render.mjs --shot 11 --quality high --profile --out out/perf
//   → 页面里调用 window.__perf(id)，结果打印并写到 out/perf/perfN.json
import * as THREE from 'three';
import { SHADOW_CULL } from '../core/shadowcull.js';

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
  const one = async () => {
    await engine.renderStill(1);
    return { calls: engine.stats.calls, tris: engine.stats.triangles, ms: engine.stats.renderMs };
  };
  window.__perf = async (shotId, { top = 30, timeSpp = 4, perModule = true } = {}) => {
    engine.applyShot(shotById(shotId));
    await one(); // 预热（延迟编译的着色器）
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
    r.shadowMap.autoUpdate = true;
    const res = {
      shot: shotId, quality: engine.quality.name, msPerSample,
      calls: all.calls, mTris: +(all.tris / 1e6).toFixed(2),
      mainCalls: main.calls, mainMTris: +(main.tris / 1e6).toFixed(2),
      shadowCalls: all.calls - main.calls, shadowMTris: +((all.tris - main.tris) / 1e6).toFixed(2),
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
          calls: all.calls - a.calls, mTris: +((all.tris - a.tris) / 1e6).toFixed(2),
          mainCalls: main.calls - b.calls, mainMTris: +((main.tris - b.tris) / 1e6).toFixed(2),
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
