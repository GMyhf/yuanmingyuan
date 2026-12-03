// 实例收集器：各摆放逻辑往里 push（组名、变体、位置、朝向、倾斜、三轴缩放），最后每个变体生成一个 InstancedMesh。
// 归属：rockery。
import * as THREE from 'three';
import { taihuMaterial, huangshiMaterial, qingshiMaterial } from '../materials/stone.js';

const MATS = new Map();
/** 材质按石种共享（太湖石 / 黄石 / 青石） */
export function stoneMat(set) {
  const kind = set.startsWith('taihu') ? 'taihu' : set.startsWith('huang') ? 'huang' : 'qing';
  if (!MATS.has(kind)) {
    const m = kind === 'taihu' ? taihuMaterial() : kind === 'huang' ? huangshiMaterial() : qingshiMaterial();
    MATS.set(kind, m);
  }
  return MATS.get(kind);
}

export class RockBatch {
  constructor(lib) {
    this.lib = lib;
    this.items = new Map();   // "set|v" → [matrix…]
    this.count = 0;
    this.tris = 0;
  }
  /** 变体的规范包围盒（米） */
  box(set, v) { const n = this.lib[set].length; const g = this.lib[set][((v % n) + n) % n]; if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox; }
  nVar(set) { return this.lib[set].length; }
  /** 按目标比例 [L, h, d] 挑选最接近的变体（在最接近的 k 个里随机），避免过度非均匀缩放成"木板" */
  pick(set, L, h, d, rng, k = 3) {
    const arr = this.lib[set];
    const sc = arr.map((g, i) => {
      const b = this.box(set, i);
      const bx = b.max.x - b.min.x, by = Math.max(0.05, b.max.y), bz = b.max.z - b.min.z;
      return [Math.abs(Math.log((bx / by) / (L / h))) + Math.abs(Math.log((bz / by) / (d / h))), i];
    }).sort((a, b) => a[0] - b[0]);
    return sc[Math.floor(rng.random() * Math.min(k, sc.length))][1];
  }
  /**
   * @param {string} set  组名（taihuPeak / taihuLump / huang / qing / …Lo）
   * @param {number} v    变体序号（自动取模）
   * @param {number[]} pos 底面中心的世界坐标（几何体底面在 y≈0）
   * @param {number} rotY 绕 y 旋转（弧度）
   * @param {number[]} scale 三轴缩放
   * @param {number[]} [tilt] [绕 x, 绕 z] 小角度倾斜（弧度）
   */
  add(set, v, pos, rotY, scale, tilt = null) {
    const n = this.lib[set].length;
    v = ((v % n) + n) % n;
    const key = set + '|' + v;
    let arr = this.items.get(key);
    if (!arr) { arr = []; this.items.set(key, arr); }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt ? tilt[0] : 0, rotY, tilt ? tilt[1] : 0, 'YXZ'));
    m.compose(new THREE.Vector3(pos[0], pos[1], pos[2]), q, new THREE.Vector3(scale[0], scale[1], scale[2]));
    arr.push(m);
    this.count++;
    this.tris += this.lib[set][v].index.count / 3;
  }
  /** 生成网格（加入 engine），返回 InstancedMesh 列表 */
  flush(engine, name = 'rockery') {
    const group = new THREE.Group();
    group.name = name;
    for (const [key, mats] of this.items) {
      const [set, v] = key.split('|');
      const geo = this.lib[set][+v];
      const mesh = new THREE.InstancedMesh(geo, stoneMat(set), mats.length);
      mesh.name = `${name}-${set}-${v}`;
      for (let i = 0; i < mats.length; i++) mesh.setMatrixAt(i, mats[i]);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      // 远景粗模（离所有镜头 > 170 m）不投影：影子只有几个像素，却要在每个级联里再画一遍
      if (set.endsWith('Lo')) { mesh.castShadow = false; mesh.userData.castShadow = false; }
      group.add(mesh);
    }
    engine.add(group, { castShadow: true, receiveShadow: true });
    return group;
  }
}
