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

export function installPerf(engine, shotById) {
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
    SHADOW_CULL.count = true; SHADOW_CULL.cascadeTris = [];
    const all = await one();
    SHADOW_CULL.count = false;
    const cascadeMTris = SHADOW_CULL.cascadeTris.map((t) => +((t || 0) / 1e6).toFixed(2));
    const cascadeWidths = SHADOW_CULL.widths.map((w) => Math.round(w));
    r.shadowMap.autoUpdate = false;
    const main = await one();
    r.shadowMap.autoUpdate = true;
    const res = {
      shot: shotId, quality: engine.quality.name, msPerSample,
      calls: all.calls, mTris: +(all.tris / 1e6).toFixed(2),
      mainCalls: main.calls, mainMTris: +(main.tris / 1e6).toFixed(2),
      shadowCalls: all.calls - main.calls, shadowMTris: +((all.tris - main.tris) / 1e6).toFixed(2),
      cascadeMTris, cascadeWidths, modules: [], top: [],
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
