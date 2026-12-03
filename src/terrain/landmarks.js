// 园外远景地标的极低模剪影（landscape r6b，director r6 §8.1 镜头 11 第 1 条："三山五园"的地理坐标）。
//  万寿山：前山中轴的佛香阁（八角三层四重檐，立在约 20 m 高的石台上）、脊顶智慧海、前山排云殿一组、
//          后山（北坡，正对鸟瞰机位）四大部洲：香岩宗印之阁与四色喇嘛塔、白台；昆明湖北岸长廊。
//  玉泉山：主峰玉峰塔（八角七层，约 47 m）、北峰妙高塔（白色喇嘛塔）。
// 只在 5–7 km 外被看到：每座建筑几十个三角形，按材质合并成 7 个网格（全部约 2–3 千三角形）。
// 颜色用真实反照率，远处的发灰、发蓝交给空气透视。不投影（远级联覆盖不到 5 km 外）。
// 归属 landscape；arch 可以用 registry.terrain.landmarks（Group）整体替换成更细的版本，位置见 layout.FAR。
import * as THREE from 'three';
import * as L from '../world/layout.js';
import { heightAt } from '../world/heightfield.js';

const COL = {
  yellow: [0.55, 0.38, 0.06],   // 黄琉璃
  green: [0.10, 0.24, 0.10],    // 绿琉璃
  red: [0.30, 0.06, 0.04],      // 朱红墙柱
  white: [0.62, 0.60, 0.56],    // 汉白玉 / 白灰
  stone: [0.40, 0.38, 0.34],    // 虎皮石台、条石
  gray: [0.11, 0.11, 0.115],    // 布瓦
  brick: [0.50, 0.47, 0.41],    // 塔身（浅灰砖石）
};

/** 局部几何收集器：按材质键累积非索引三角形 */
class Bucket {
  constructor() { this.parts = {}; }
  add(key, geo, x, y, z, ry = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.rotateY(ry); g.translate(x, y, z);
    (this.parts[key] ||= []).push(g);
  }
  build() {
    const group = new THREE.Group();
    let tris = 0;
    for (const [key, list] of Object.entries(this.parts)) {
      let n = 0; for (const g of list) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
      let o = 0;
      for (const g of list) {
        if (!g.attributes.normal) g.computeVertexNormals();
        pos.set(g.attributes.position.array, o); nrm.set(g.attributes.normal.array, o); o += g.attributes.position.array.length;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      geo.computeBoundingSphere();
      const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(...COL[key]), roughness: key === 'yellow' || key === 'green' ? 0.45 : 0.85, flatShading: false });
      const m = new THREE.Mesh(geo, mat);
      m.name = 'landmark_' + key;
      m.castShadow = m.receiveShadow = false;
      group.add(m);
      tris += n / 3;
    }
    return { group, tris };
  }
}

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
/** 八角柱（底在 y = 0） */
const oct = (r0, r1, h) => new THREE.CylinderGeometry(r1, r0, h, 8, 1, false).rotateY(Math.PI / 8).translate(0, h / 2, 0);
/** 四坡顶（庑殿/歇山的远景近似）：矩形底 w × d，高 h，正脊长 w - d */
function hipRoof(w, d, h, over = 1.2) {
  const W = w / 2 + over, D = d / 2 + over, r = Math.max(0.5, W - D);
  const p = [
    [-W, 0, -D], [W, 0, -D], [W, 0, D], [-W, 0, D], [-r, h, 0], [r, h, 0],
  ];
  const f = [[0, 4, 1], [1, 4, 5], [1, 5, 2], [2, 5, 3], [3, 5, 4], [3, 4, 0]];
  const pos = [];
  for (const t of f) for (const i of t) pos.push(...p[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
/** 一座殿：台基 + 墙身 + 屋顶 */
function hall(B, x, z, { w, d, h = 7, roof = 'yellow', ry = 0, base = 1.2, y = null, wall = 'red' }) {
  const g = y ?? heightAt(x, z);
  B.add('stone', box(w + 2, base + 2, d + 2), x, g - 2, z, ry);
  B.add(wall, box(w, h, d), x, g + base, z, ry);
  B.add(roof, hipRoof(w, d, Math.min(w, d) * 0.42), x, g + base + h, z, ry);
}
/** 喇嘛塔（白塔/四色塔）：方台 + 覆钵 + 相轮 */
function stupa(B, x, z, s, key = 'white', y = null) {
  const g = y ?? heightAt(x, z);
  B.add('white', box(4.2 * s, 2.2 * s, 4.2 * s), x, g, z);
  B.add(key, new THREE.SphereGeometry(2.0 * s, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.62).translate(0, 2.2 * s + 0.6 * s, 0), x, g, z);
  B.add(key, new THREE.CylinderGeometry(0.35 * s, 0.9 * s, 3.2 * s, 6).translate(0, 2.2 * s + 2.4 * s + 1.6 * s, 0), x, g, z);
}

/** 万寿山：佛香阁、智慧海、排云殿、四大部洲、长廊 */
function wanshou(B) {
  const R = L.FAR.wanshouRidge;
  const [fx, fz] = R.foxiang;
  const hF = heightAt(fx, fz);
  // 佛香阁石台：前（南）面高约 20 m，后面嵌进山坡
  const ty = hF + 11;
  B.add('stone', box(46, ty - (hF - 12), 42), fx, hF - 12, fz);
  // 台上：汉白玉台基 + 八角三层四重檐（总高约 41 m）
  let y = ty;
  B.add('white', oct(17, 16.5, 2.2), fx, y, fz); y += 2.2;
  const tiers = [[12.5, 8.5, 17, 3.0], [10.5, 6.5, 14.5, 2.6], [8.6, 5.6, 12.2, 2.4]];
  for (const [rb, hb, re, he] of tiers) {
    B.add('red', oct(rb, rb * 0.98, hb), fx, y, fz); y += hb;
    B.add('yellow', oct(re, rb * 0.82, he), fx, y, fz); y += he * 0.7;
  }
  B.add('red', oct(7.2, 7.0, 4.2), fx, y, fz); y += 4.2;
  B.add('yellow', oct(10.5, 0.6, 8.0), fx, y, fz); y += 8.0;
  B.add('yellow', new THREE.CylinderGeometry(0.25, 0.9, 3.0, 6).translate(0, 1.5, 0), fx, y, fz);
  // 排云殿一组：佛香阁以南、顺坡而下到湖岸（殿、门、配殿）
  const pyz = [[fz + 52, 34, 17, 8, 'yellow'], [fz + 84, 28, 14, 7, 'yellow'], [fz + 108, 22, 11, 6, 'yellow']];
  for (const [z, w, d, h, roof] of pyz) hall(B, fx, z, { w, d, h, roof });
  for (const s of [-1, 1]) {
    hall(B, fx + s * 30, fz + 70, { w: 14, d: 26, h: 6, roof: 'yellow' });
    // 东西两侧：转轮藏、宝云阁一带的灰瓦小院
    hall(B, fx + s * 95, fz + 40, { w: 24, d: 14, h: 6, roof: 'gray' });
    hall(B, fx + s * 160, fz + 70, { w: 20, d: 12, h: 5.5, roof: 'gray' });
    hall(B, fx + s * 230, fz + 30, { w: 18, d: 11, h: 5, roof: 'gray' });
  }
  // 智慧海：脊顶的无梁殿（黄绿琉璃砖面），东西长
  const [zx, zz] = R.zhihuihai;
  hall(B, zx, zz, { w: 32, d: 14, h: 11, roof: 'yellow', wall: 'green' });
  // 后山（北坡）四大部洲：中央香岩宗印之阁（三层）、四色喇嘛塔、白台
  const sx = fx, sz = L.FAR.wanshoushan.center[1] - 88;
  const hs = heightAt(sx, sz);
  B.add('white', box(60, 6, 46), sx, hs - 3, sz);
  hall(B, sx, sz, { w: 22, d: 22, h: 9, roof: 'yellow', y: hs + 3 });
  B.add('red', box(14, 6, 14), sx, hs + 3 + 1.2 + 9 + 4, sz);
  B.add('yellow', hipRoof(14, 14, 6), sx, hs + 3 + 1.2 + 9 + 4 + 6, sz);
  const tones = ['red', 'white', 'gray', 'green'];
  [[-34, -24], [34, -24], [-34, 22], [34, 22]].forEach(([dx, dz], i) => stupa(B, sx + dx, sz + dz, 1.9, tones[i]));
  for (const [dx, dz, w, d] of [[-70, -10, 22, 14], [70, -10, 22, 14], [-52, -60, 18, 12], [52, -60, 18, 12], [0, -62, 26, 12]]) {
    const g = heightAt(sx + dx, sz + dz);
    B.add('white', box(w, 7, d), sx + dx, g - 1, sz + dz);
    B.add('red', box(w * 0.9, 1.0, d * 0.9), sx + dx, g + 6, sz + dz);
  }
  // 昆明湖北岸长廊：沿湖岸东西约 730 m（2 m 一节的长条，远看是一道红绿细线）
  const KM = L.FAR.kunminghu;
  if (KM) {
    let prev = null;
    for (let x = fx - 400; x <= fx + 330; x += 30) {
      // 从山脚往南找湖岸（距水 8 m）
      let z = fz;
      for (; z < fz + 400; z += 4) if (heightAt(x, z) < L.GROUND + 1.5) break;
      z -= 8;
      if (prev) {
        const [px, pz] = prev, len = Math.hypot(x - px, z - pz), a = Math.atan2(z - pz, x - px);
        const mx = (x + px) / 2, mz = (z + pz) / 2, g = Math.max(heightAt(mx, mz), L.GROUND);
        B.add('red', box(len + 0.4, 3.2, 4.2), mx, g, mz, -a);
        B.add('green', box(len + 0.6, 0.9, 5.6), mx, g + 3.2, mz, -a);
      }
      prev = [x, z];
    }
  }
}

/** 玉泉山：玉峰塔（主峰）、妙高塔（北峰） */
function yuquan(B) {
  const [px, pz] = L.FAR.yuquanshan.pagoda;
  let y = heightAt(px, pz) - 1;
  B.add('stone', oct(9, 8.6, 3), px, y, pz); y += 3;
  // 八角七层（仿镇江金山寺慈寿塔），层层收分，每层一道腰檐
  for (let k = 0; k < 7; k++) {
    const r = 6.0 - k * 0.42, h = 5.6 - k * 0.22;
    B.add('brick', oct(r, r * 0.97, h), px, y, pz); y += h;
    B.add('green', oct(r + 1.5, r * 0.9, 0.9), px, y - 0.5, pz);
  }
  B.add('yellow', oct(3.4, 0.4, 4.2), px, y, pz); y += 4.2;
  B.add('yellow', new THREE.CylinderGeometry(0.2, 0.6, 3.2, 6).translate(0, 1.6, 0), px, y, pz);
  // 北峰妙高塔（白色喇嘛塔）
  const [nx, nz] = L.FAR.yuquanRidge.peaks[1];
  stupa(B, nx, nz, 3.2, 'white', heightAt(nx, nz) - 0.5);
}

/**
 * @param {Engine} engine
 * @returns {{ group: THREE.Group, tris: number }}
 */
export function buildLandmarks(engine) {
  const B = new Bucket();
  if (L.FAR.wanshouRidge) wanshou(B);
  if (L.FAR.yuquanRidge) yuquan(B);
  const { group, tris } = B.build();
  group.name = 'farLandmarks';
  // 只在看得到它们的镜头里画（鸟瞰）：机位朝向与地标方向夹角 < 60°、距离 > 1.5 km
  const C = [-3200, 30, 600];
  engine.onShot?.((shot) => {
    const p = shot.pos, t = shot.target;
    if (!p || !t) { group.visible = true; return; }
    const f = [t[0] - p[0], t[1] - p[1], t[2] - p[2]], d = [C[0] - p[0], C[1] - p[1], C[2] - p[2]];
    const lf = Math.hypot(...f), ld = Math.hypot(...d);
    group.visible = ld > 1500 && (f[0] * d[0] + f[1] * d[1] + f[2] * d[2]) / (lf * ld) > 0.5;
  });
  return { group, tris };
}
