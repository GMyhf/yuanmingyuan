// 实例收集器：各摆放逻辑往里 push（组名、变体、位置、朝向、倾斜、三轴缩放），最后每个变体生成一个 InstancedMesh。
// 归属：rockery。
import * as THREE from 'three';
import { taihuMaterial, huangshiMaterial, qingshiMaterial } from '../materials/stone.js';
import { decimate } from '../core/decimate.js';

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
  /**
   * 生成网格（加入 engine），返回组。
   * r4：按镜头再分一级 LOD。每个精模变体另备两档顶点聚类粗模（core/decimate.js，约 30% / 10% 三角形），
   * 每次 applyShot 按当前相机下实例的投影像素把实例重新分到 精 / 中 / 粗 三个 InstancedMesh：
   * 原先按"离所有镜头的最近距离"静态选型，镜头 1 附近的精模在镜头 2、11 里照样整套绘制。
   * 中档只在前两级阴影级联里投影，粗档不投影。?rockLod=0 关闭（退回静态选型）。
   */
  flush(engine, name = 'rockery') {
    const group = new THREE.Group();
    group.name = name;
    const lodOn = engine.params?.get?.('rockLod') !== '0';
    const tiers = [];
    for (const [key, mats] of this.items) {
      const [set, v] = key.split('|');
      const geo = this.lib[set][+v];
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      const triN = geo.index.count / 3;
      const geos = [geo];
      if (lodOn && !set.endsWith('Lo') && triN >= 200) geos.push(decimate(geo, 0.3), decimate(geo, 0.1));
      const meshes = geos.map((g, li) => {
        const mesh = new THREE.InstancedMesh(g, stoneMat(set), mats.length);
        mesh.name = `${name}-${set}-${v}${li ? ':L' + li : ''}`;
        if (li === 0) for (let i = 0; i < mats.length; i++) mesh.setMatrixAt(i, mats[i]);
        mesh.count = li === 0 ? mats.length : 0;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        // 远景粗模（离所有镜头 > 170 m）与按镜头的粗档不投影：影子只有几个像素，却要在每个级联里再画一遍
        if (set.endsWith('Lo') || li === 2) { mesh.castShadow = false; mesh.userData.castShadow = false; }
        if (li === 1) mesh.userData.shadowCascades = 2;
        group.add(mesh);
        return mesh;
      });
      if (meshes.length > 1) {
        // 每个实例的世界包围球（中心、半径）
        const sph = new Float32Array(mats.length * 4);
        const c = new THREE.Vector3(), sc = new THREE.Vector3(), q = new THREE.Quaternion(), t = new THREE.Vector3();
        mats.forEach((m, i) => {
          m.decompose(t, q, sc);
          c.copy(geo.boundingSphere.center).applyMatrix4(m);
          sph.set([c.x, c.y, c.z, geo.boundingSphere.radius * Math.max(sc.x, sc.y, sc.z)], i * 4);
        });
        tiers.push({ mats, sph, meshes });
      }
    }
    engine.add(group, { castShadow: true, receiveShadow: true });
    if (tiers.length) {
      const relod = () => this._relod(engine, tiers);
      engine.onShot(relod);
      if (engine.shot) relod();
    }
    return group;
  }

  /** 按当前相机重新分档（投影直径按 941 px 高的画面计；4K 静帧按 2160 计，阈值随之放宽） */
  _relod(engine, tiers) {
    const cam = engine.camera;
    cam.updateMatrixWorld(true);
    const cp = cam.position;
    const focal = (Math.max(941, engine.height || 941) * 0.5) / Math.tan((cam.fov * Math.PI) / 360);
    const PX_HI = 110, PX_MID = 34;
    let n = [0, 0, 0], tris = [0, 0, 0];
    for (const T of tiers) {
      const cnt = [0, 0, 0];
      const { mats, sph, meshes } = T;
      for (let i = 0; i < mats.length; i++) {
        const d = Math.max(1, Math.hypot(sph[i * 4] - cp.x, sph[i * 4 + 1] - cp.y, sph[i * 4 + 2] - cp.z));
        const px = (2 * sph[i * 4 + 3] * focal) / d;
        const l = px > PX_HI ? 0 : px > PX_MID ? 1 : 2;
        meshes[l].setMatrixAt(cnt[l]++, mats[i]);
      }
      meshes.forEach((m, l) => {
        m.count = cnt[l]; m.visible = cnt[l] > 0;
        m.instanceMatrix.needsUpdate = true;
        m.boundingSphere = null; if (cnt[l]) m.computeBoundingSphere();
        n[l] += cnt[l]; tris[l] += cnt[l] * m.geometry.index.count / 3;
      });
    }
    console.log(`[rockery] shot LOD: hi ${n[0]} / mid ${n[1]} / lo ${n[2]} stones, ${(tris[0] / 1e6).toFixed(2)} + ${(tris[1] / 1e6).toFixed(2)} + ${(tris[2] / 1e6).toFixed(2)} M tris`);
  }
}
