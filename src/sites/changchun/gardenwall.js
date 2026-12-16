import { LIMITS as B, WALL_INSET, WALL_CORNERS } from '../../world/boundary.js';
import { DAGONGMEN } from '../../world/layout.js';
import {ZHENGJUE} from '../../world/calibration.js';
import { includeDated } from '../../world/period.js';
// 园墙（第 4 轮，arch 代理）：沿三园外界（heightfield.gardenSD = −2.5 的等值线）一圈虎皮石墙 + 布瓦墙帽，
// 开 5 座门楼（圆明园西、北，长春园北、东，绮春园南——宫门前）。大宫门处不砌墙：南墙在中轴两侧各折向北，
// 接 jiuzhou 大宫门两侧的红墙（门外朝房广场留在墙外，与史实"大宫门在园墙上"一致）。
// 避让：水面（河道穿墙处断开）、已登记的建筑/院落占地（jiuzhou、fuhai、changchun 先于本函数构建）。
// LOD：按镜头可见距离（site.viewDistance）——园墙近景只多一线勾头滴水；门楼 <250 m 用 detail 0.6，再远 lod 'far'。
import * as THREE from 'three';
import * as ARCH from '../../arch-cn/index.js';
import { gardenSD, heightAt, waterSDF } from '../../world/heightfield.js';
import { viewDistance } from './site.js';

const ISO = -WALL_INSET;   // 园墙中线：园界内 2.5 m

/** 把点投影到 gardenSD = ISO 等值线上（数值梯度牛顿迭代） */
function project([x, z]) {
  for (let k = 0; k < 6; k++) {
    const d = gardenSD(x, z) - ISO;
    if (Math.abs(d) < 0.01) break;
    const e = 0.5;
    const gx = (gardenSD(x + e, z) - gardenSD(x - e, z)) / (2 * e), gz = (gardenSD(x, z + e) - gardenSD(x, z - e)) / (2 * e);
    const g2 = gx * gx + gz * gz || 1;
    x -= (d * gx) / g2; z -= (d * gz) / g2;
  }
  return [x, z];
}

/** 园墙中线（世界 [x, z]）：自中轴西侧 (−60, 南界) 起，向西→北→东→南绕一圈，回到中轴东侧 (60, 南界) */
function wallPath() {
  const z = B.south - WALL_INSET;
  const C = [[-60,z], ...WALL_CORNERS, [60,z]];
  const pts = [];
  for (let i = 0; i < C.length - 1; i++) {
    const [ax, az] = C[i], [bx, bz] = C[i + 1];
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 12));
    for (let k = 0; k < n; k++) pts.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  pts.push(C[C.length - 1]);
  // 去掉过密点（凸角处投影后会挤在一起）
  const out = [pts[0]];
  for (const p of pts) { const q = out[out.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 6) out.push(p); }
  return out;
}

export function buildGardenWalls(engine) {
  const t0 = performance.now();
  const zS = B.south - WALL_INSET;
  // 接大宫门两侧红墙（jiuzhou：(±46, 610) 起向北）：中轴两侧南墙折向北
  const zDa = DAGONGMEN.center[1];
  const west = [[-47.2, zDa + 0.6], [-60, zDa + 0.6], [-60, zS]];
  const east = [[60, zS], [60, zDa + 0.6], [47.2, zDa + 0.6]];
  const path2 = [...west, ...wallPath().slice(1, -1), ...east];
  const P = path2.map(([x, z]) => [x, heightAt(x, z), z]);
  // 沿线距离
  const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
  const sAt=(x,z)=>{let best=0,dmin=Infinity;for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],dx=b[0]-a[0],dz=b[2]-a[2],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz)));const d=Math.hypot(x-a[0]-t*dx,z-a[2]-t*dz);if(d<dmin){dmin=d;best=S[i-1]+t*(S[i]-S[i-1]);}}return best;};
  // 门楼：[x, z, 朝向（朝园外）]
  const GATES = [
    { at: [B.west, 40], heading: 270, name: '西南门' },
    { at: [330, B.north], heading: 0, name: '北门' },
    { at: [1660, B.eastNorth], heading: 0, name: '长春园北门' },
    { at: [B.east, -255], heading: 90, name: '长春园东门' },
    { at: [1580, B.eastSouth], heading: 180, name: '绮春园宫门外门' },
  ];
  if(engine.registry.zhengjueCalibration)for(const [i,dx] of ZHENGJUE.northGateOffsets.entries())GATES.push({at:[ZHENGJUE.x+dx,ZHENGJUE.northWallZ],heading:180,name:'正觉寺北通园门'+(i+1),sharedTemple:true});
  const F = engine.footprints;
  const blocked = (x, z, r) => (F ? F.query(x, z, r).some((it) => !/grove|gardenwall/.test(it.tag || '') && !(engine.registry.zhengjueCalibration && Math.abs(z-ZHENGJUE.northWallZ)<2 && it.tag==='正觉寺-wall')) : false);
  const gates = [];
  for (const G of GATES) {
    if (G.name === '绮春园宫门外门' && !includeDated(engine, G.name, 1809, 'refs/V131.md#宫门')) continue;
    const [x, z] = project(G.at);
    if (waterSDF(x, z) < 6 || (!G.sharedTemple && blocked(x, z, 6))) continue;
    const vd = viewDistance(x, z, 12);
    gates.push({ at: sAt(x, z), heading: G.heading, name: G.name, bays: G.sharedTemple?[2.4]:[4.2,3.4],depth:G.sharedTemple?2.2:6.2,columnHeight:G.sharedTemple?2.6:3.9, detail: vd < 250 ? 0.6 : 0.35, lod: vd < 250 ? 'near' : 'far' });
  }
  // 水关（第 5 轮）：园墙跨河处（沿线连续水面 3–70 m）不再整段断开，砌石券水关，墙身从券上越过
  const WET = 1.5;
  const wet = (sv) => { const i = Math.min(P.length - 2, Math.max(0, S.findIndex((v) => v >= sv) - 1)); const t = (sv - S[i]) / Math.max(1e-6, S[i + 1] - S[i]); const x = P[i][0] + (P[i + 1][0] - P[i][0]) * t, z = P[i][2] + (P[i + 1][2] - P[i][2]) * t; return waterSDF(x, z) < WET; };
  const total = S[S.length - 1];
  const wgSpans = [];
  { let s0 = null; for (let sv = 0; sv <= total; sv += 1) { const w = wet(sv); if (w && s0 === null) s0 = sv; if (!w && s0 !== null) { if (sv - s0 >= 3 && sv - s0 <= 70) wgSpans.push([s0 - 0.5, sv - 0.5]); s0 = null; } } }
  const ptAt = (sv) => { let i = 1; while (i < P.length - 1 && S[i] < sv) i++; const t = Math.min(1, Math.max(0, (sv - S[i - 1]) / Math.max(1e-6, S[i] - S[i - 1]))); const x = P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, z = P[i - 1][2] + (P[i][2] - P[i - 1][2]) * t; return [x, heightAt(x, z), z]; };
  const vdMin = Math.min(...[0, 0.25, 0.5, 0.75].map((f) => { const p = P[Math.floor(f * (P.length - 1))]; return viewDistance(p[0], p[2], 400); }));
  const wall = ARCH.buildGardenWall(P, {
    style: 'tiger', height: 3.6, thickness: 0.9, capTiles: 'greyDark', chunk: 600, step: 10, gates, gaps: wgSpans,
    detail: engine.quality.detail, lod: vdMin < 300 ? 'near' : 'far', rng: engine.rng('gardenwall'),
    skip: (x, z) => waterSDF(x, z) < 1.5 || blocked(x, z, 1.4),
  });
  // 登记占地（墙段 + 门楼），植被不会长在墙上
  if (F) {
    for (const R of wall.userData.runs) F.addPath(R, 0.9, 'gardenwall');
    for (const g of wall.userData.gates) { g.group.updateMatrixWorld(true); ARCH.footprintTo(engine, g.group); }
  }
  // 门楼合并成一个 Group；墙块各自一组（视锥 / 阴影剔除）
  const gateGroups = wall.userData.gates.map((g) => g.group);
  for (const g of gateGroups) wall.remove(g);
  let tris = 0;
  if (gateGroups.length) {
    const merged = ARCH.mergeByMaterial(gateGroups, { name: 'gardenwall-gates' });
    for (const g of gateGroups) g.traverse((m) => { if (m.isMesh && m.geometry) m.geometry.dispose(); });
    engine.add(merged, { castShadow: true, receiveShadow: true });
    tris += merged.userData.triangles;
  }
  // 水关：按到镜头的可见距离取 LOD；合并成一个 Group
  const wgs = [];
  for (const [s0, s1] of wgSpans) {
    const a = ptAt(s0), b = ptAt(s1);
    const vd = viewDistance((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, 20);
    try {
      const g = ARCH.buildWaterGate(a, b, { height: 3.6, thickness: 0.9, style: 'tiger', capTiles: 'greyDark', detail: vd < 200 ? engine.quality.detail : 0.4, lod: vd < 450 ? 'near' : 'far', name: '水关' });
      wgs.push(g);
      if (F) F.addPath(g.userData.footprint.path, 1.2, 'gardenwall');
    } catch (e) { console.error('[changchun] 水关构建失败', e.stack || e); }
  }
  if (wgs.length) {
    const merged = ARCH.mergeByMaterial(wgs, { name: 'gardenwall-watergates' });
    for (const g of wgs) g.traverse((m) => { if (m.isMesh && m.geometry) m.geometry.dispose(); });
    for (const m of merged.children) if (m.isMesh) m.userData.shadowCascades = 3;
    engine.add(merged, { castShadow: true, receiveShadow: true });
    tris += merged.userData.triangles;
  }
  for (const c of wall.children) { for (const m of c.children) if (m.isMesh) m.userData.shadowCascades = 3; tris += c.userData.triangles || 0; }
  engine.add(wall, { castShadow: true, receiveShadow: true });
  const nRuns = wall.userData.runs.length;
  console.log(`[changchun] 园墙: ${(wall.userData.length / 1000).toFixed(2)} km, ${nRuns} 段, ${gateGroups.length} 座门楼, ${wgs.length} 座水关 [${wgSpans.map(([a, b]) => Math.round(b - a)).join(',')} m], ${(tris / 1e3).toFixed(0)} k tris, ${Math.round(performance.now() - t0)} ms`);
  engine.registry.gardenWall = { length: wall.userData.length, gates: wall.userData.gates.map((g) => ({ pos: g.pos, heading: g.heading, name:g.group.name })), runs: wall.userData.runs, waterGates: wgSpans.map(([a, b]) => { const p = ptAt((a + b) / 2); return { pos: p, span: b - a }; }) };
  return tris;
}
void THREE;
