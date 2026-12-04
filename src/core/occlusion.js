// 主通道遮挡跳过（perf r8）。
//
// 近景镜头（12–19）里大量网格在视锥内、却整个藏在近处殿宇、墙、栏杆后面（镜头 15 月台上看出去，殿后的
// 荷塘、林带、西洋楼都在视锥里），three 只做视锥剔除，照画不误。静帧每个像素累积 spp 个样本、视频每帧
// 也是同一位姿下的 spp 个样本（景深只挪几毫米），所以这里用硬件遮挡查询做"样本间"的遮挡剔除：
//   - 主通道（相机 = engine.camera，非阴影、非反射 pass）里三角形 ≥ minTris 的绘制，包一层
//     ANY_SAMPLES_PASSED_CONSERVATIVE 查询；
//   - 结果回来后（下一个样本起，renderStill 每样本之间等 GPU 围栏），若这次绘制一个片元都没通过深度测试，
//     且相机位姿与查询时一致（景深的毫米级位移、亚像素抖动算一致），之后的样本就不再提交这次绘制。
// 一个片元都没通过深度测试的绘制既不写颜色也不写深度，跳过它画面不变（只差亚像素抖动在轮廓上可能露出的
// 零星像素）。保守查询只会多报"可见"，不会漏。阴影通道、反射 pass 不受影响（遮挡关系只对主相机成立）。
// 位姿一变（运镜的下一帧、换镜头）就全部重新绘制、重新查询。?occ=0 关闭。
import { SHADOW_CULL } from './shadowcull.js';

/** 全局：同一时刻只能有一个 ANY_SAMPLES_PASSED 查询（water/reflection.js 的水面查询也用它） */
export const GLQ = { active: null };

export const OCC = {
  enabled: true,
  minTris: 20000,     // 只给这么重的绘制做查询（查询本身也有开销）
  results: new Map(), // 绘制键 → { pose, visible }
  pending: [],        // [{ q, key, pose }]
  pose: null, frame: -1,
  epoch: 0,           // engine.renderStill 每次 +1：结果只在同一张静帧的样本之间沿用（场景可见性在静帧之间可能变）
  stats: { queried: 0, skipped: 0, skippedTris: 0 },
  camera: null,
  bypass: 0,          // >0 时不查询也不跳过（反射 pass 等）
};

function poseOf(cam, time) {
  const e = cam.matrixWorld.elements;
  return [e[12], e[13], e[14], e[8], e[9], e[10], e[4], e[5], e[6], cam.fov, cam.aspect, cam.near, time];
}
function samePose(a, b) {
  if (!a || !b) return false;
  const dp = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const dd = a[3] * b[3] + a[4] * b[4] + a[5] * b[5], dr = a[6] * b[6] + a[7] * b[7] + a[8] * b[8];
  return dp < 0.05 && dd > 0.999995 && dr > 0.999995 && a[9] === b[9] && a[10] === b[10] && a[11] === b[11] && Math.abs(a[12] - b[12]) < 1;
}

/** 安装（每个页面一次）：必须在 installShadowCull 之前，好让阴影剖析的 renderBufferDirect 包装链经过这里 */
export function installOcclusion(engine) {
  const renderer = engine.renderer, gl = renderer.getContext();
  if (!gl.createQuery || gl.ANY_SAMPLES_PASSED_CONSERVATIVE === undefined) { OCC.enabled = false; return; }
  OCC.enabled = engine.params?.get?.('occ') !== '0' && engine.params?.get?.('mode') === 'still';
  OCC.camera = engine.camera;
  const T = gl.ANY_SAMPLES_PASSED_CONSERVATIVE;
  const poll = () => {
    const P = OCC.pending;
    let i = 0;
    for (; i < P.length; i++) {
      const p = P[i];
      if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) break;
      const vis = gl.getQueryParameter(p.q, gl.QUERY_RESULT) > 0;
      gl.deleteQuery(p.q);
      // 同一帧里同一绘制键可能提交多次（双面透明分两遍）：任一次可见即可见
      const r = OCC.results.get(p.key);
      if (r && r.frame === p.frame) r.visible = r.visible || vis;
      else OCC.results.set(p.key, { pose: p.pose, visible: vis, frame: p.frame, epoch: p.epoch });
    }
    if (i) P.splice(0, i);
    if (P.length > 20000) { for (const p of P) gl.deleteQuery(p.q); P.length = 0; } // 防御：结果迟迟不来
  };
  const rbd = renderer.renderBufferDirect;
  renderer.renderBufferDirect = function (camera, fog, geometry, material, object, group) {
    if (!OCC.enabled || OCC.bypass > 0 || camera !== OCC.camera || SHADOW_CULL.active || GLQ.active) {
      return rbd.call(this, camera, fog, geometry, material, object, group);
    }
    const fr = renderer.info.render.frame;
    if (fr !== OCC.frame) { OCC.frame = fr; OCC.pose = poseOf(camera, engine.time); poll(); }
    let n = geometry.index ? geometry.index.count : geometry.attributes.position?.count || 0;
    if (geometry.drawRange && geometry.drawRange.count !== Infinity) n = Math.min(n, geometry.drawRange.count);
    if (group) n = Math.min(n, group.count);
    n /= 3;
    if (object.isInstancedMesh) n *= object.count;
    else if (geometry.isInstancedBufferGeometry) n *= Math.min(geometry.instanceCount, geometry._maxInstanceCount ?? Infinity);
    if (n < OCC.minTris) return rbd.call(this, camera, fog, geometry, material, object, group);
    const key = object.id + ':' + material.id + ':' + (group ? group.start : -1) + ':' + material.side;
    const r = OCC.results.get(key);
    if (r && !r.visible && r.epoch === OCC.epoch && samePose(r.pose, OCC.pose)) { OCC.stats.skipped++; OCC.stats.skippedTris += n; return; }
    const q = gl.createQuery();
    gl.beginQuery(T, q);
    GLQ.active = OCC;
    try { return rbd.call(this, camera, fog, geometry, material, object, group); } finally {
      gl.endQuery(T);
      GLQ.active = null;
      OCC.pending.push({ q, key, pose: OCC.pose, frame: fr, epoch: OCC.epoch });
      OCC.stats.queried++;
    }
  };
}

/** 清空结果（换镜头时不必调用：位姿不同自然失效；剖析 A/B 用） */
export function resetOcclusion() { OCC.results.clear(); }
