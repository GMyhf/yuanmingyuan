// 多边形楼阁（谐奇趣八角楼厅、黄花阵八角亭、线法山八角亭、远瀛观两侧方亭…）
// 每个面是一段单开间立面（elements.facade），各角放壁柱/独立柱，檐部用闭合扫掠线脚。
import * as THREE from 'three';
import { box, sweep, lathe, lerp } from './geom.js';
import { columnGeometry } from './orders.js';
import { facade, entablatureProfile, bandProfile, plinthProfile, balustrade, stairs } from './elements.js';
import { pyramidRoof, helmetProfile } from './roof.js';
import { finial, shell, sg } from './ornament.js';

/** 正多边形顶点（罗盘角 a_k = rot + k·2π/n；俯视顺时针，与 sweep outward=+1 一致） */
export function polyVerts(n, r, rot = Math.PI / n) {
  const out = [];
  for (let k = 0; k < n; k++) { const a = rot + (k / n) * Math.PI * 2; out.push([Math.sin(a) * r, -Math.cos(a) * r]); }
  return out;
}

/**
 * 在多边形每个面上运行 fn(faceIndex, L)（XB 变换已移到该面：面中心、+Z 朝外）。
 */
export function eachFace(B, n, r, fn, rot = Math.PI / n) {
  const ap = r * Math.cos(Math.PI / n), L = 2 * r * Math.sin(Math.PI / n);
  for (let k = 0; k < n; k++) {
    const a = rot + ((k + 0.5) / n) * Math.PI * 2;
    B.push(); B.translate(Math.sin(a) * ap, 0, -Math.cos(a) * ap); B.rotateY(Math.PI - a);
    fn(k, L, a);
    B.pop();
  }
}

/**
 * 多边形楼阁。o: { n, r, storeys:[{h, order, win, door:faces[], cols:'pair'|'single'|null, pil, ent:{H,P}, inlay}],
 *   roof:{H, prof:'helmet'|'normal', mat, finial}, base:{h}, balTop, detail }
 * 局部原点 = 地坪中心。返回顶部 y。
 */
export function polyPavilion(B, o) {
  const n = o.n ?? 8, r = o.r ?? 6, d = o.detail ?? 1;
  const verts = polyVerts(n, r);
  let y = 0;
  const bh = o.base?.h ?? 0.6;
  if (bh > 0) {
    // 台基
    const vb = polyVerts(n, r + 0.9);
    sweep(B.m('stone'), plinthProfile(bh, 0.12), vb, 0, { closed: true });
    const top = B.m('stone');
    // 顶面（扇形三角）
    const c = top.v(0, bh, 0, 0, 1, 0, [0, 0, 0, 5.08]);
    const base = top.count;
    for (const [x, z] of vb) top.v(x * 1.01, bh, z * 1.01, 0, 1, 0, [0, 0, 0, 5.08]);
    for (let k = 0; k < n; k++) top.t(c, base + (k + 1) % n, base + k);
    y = bh;
  }
  for (const st of o.storeys) {
    eachFace(B, n, r, (k, L) => {
      const isDoor = st.door && st.door.includes(k);
      const win = isDoor ? st.doorWin : st.win;
      facade(B, {
        x0: -L / 2, x1: L / 2, y0: y, T: 0.7, detail: d,
        bays: [L],
        storeys: [{ h: st.h, order: st.order, win, inlay: st.inlay && !isDoor, pil: st.facePil ?? null }],
      });
    });
    // 角柱 / 角壁柱
    if (st.cols) {
      const D = st.colD ?? 0.55;
      const colH = st.h - 0.05;
      // r3：成对角柱多达 32 根，柱头叶片细节系数 0.8 → 0.6（preview 下每根 24k → 15k 三角形，楼厅只在中远景出现）
      const { geometry } = columnGeometry({ order: st.order === 'ionic' ? 'ionic' : 'corinthian', height: colH, diameter: D, detail: d * 0.6 });
      for (let k = 0; k < n; k++) {
        const [vx, vz] = verts[k];
        const l = Math.hypot(vx, vz);
        const ox = vx / l, oz = vz / l;
        const offs = st.cols === 'pair' ? [-1, 1] : [0];
        for (const s of offs) {
          // 角两侧沿相邻两面各放一根
          const tx = -oz, tz = ox;
          const px = vx + ox * D * 0.7 + tx * s * D * 0.75, pz = vz + oz * D * 0.7 + tz * s * D * 0.75;
          B.addInstance(`col:${st.order}:${colH.toFixed(2)}:${D}`, geometry, new THREE.Matrix4().makeTranslation(px, y, pz), 'marble');
        }
      }
    }
    y += st.h;
    if (st.ent) {
      const vb = polyVerts(n, r + (st.cols ? (st.colD ?? 0.55) * 1.3 : 0));
      sweep(B.m('marble'), st.ent.full === false ? bandProfile(st.ent.H, st.ent.P) : entablatureProfile(st.ent.H, st.ent.P), vb, y, { closed: true });
      // 顶面盖板（防止从上往下看到空洞）
      y += st.ent.H;
      if (st.ent.cap !== false) {
        const top = B.m('stone');
        const c = top.v(0, y + 0.01, 0, 0, 1, 0, [0, 0, 0, 0]);
        const base = top.count;
        for (const [x, z] of vb) top.v(x, y + 0.01, z, 0, 1, 0, [0, 0, 0, 0]);
        for (let k = 0; k < n; k++) top.t(c, base + (k + 1) % n, base + k);
      }
    }
    if (st.balTop) {
      const vb = polyVerts(n, r + (st.cols ? (st.colD ?? 0.55) * 1.3 : 0) + (st.ent?.P ?? 0) - 0.25);
      balustrade(B, vb, y, 1.0, { closed: true, postEvery: 2.4, finial: 'urn', finialH: 0.9, detail: d * 0.7 });
    }
  }
  if (o.roof) {
    const R = o.roof;
    const prof = R.prof === 'helmet' ? helmetProfile : undefined;
    // 屋顶下的鼓座（收进的女儿墙）
    const rr = R.r ?? r * 0.92;
    if (R.drum) {
      sweep(B.m('marble'), bandProfile(R.drum, 0.15), polyVerts(n, rr), y, { closed: true });
      y += R.drum;
    }
    const res = pyramidRoof(B, rr, R.H, { y0: y, sides: n, over: R.over ?? 0.6, prof, mat: R.mat || 'roofS', trim: R.trim || 'roofY', finial: R.finial ?? 'urn', finialH: R.finialH ?? 1.6, lift: R.lift ?? 0.35, flare: R.flare ?? 0.25, cornerLen: 1.2, detail: d });
    y = res.yTop;
  }
  return y;
}

export { stairs, finial, shell, lathe, box, lerp, sg };
