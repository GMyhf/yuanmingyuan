// 实例收集器：各摆放逻辑往里 push（组名、变体、位置、朝向、倾斜、三轴缩放），最后每个变体生成一个 InstancedMesh。
// 归属：rockery。
import * as THREE from 'three';
import { taihuMaterial, huangshiMaterial, qingshiMaterial } from '../materials/stone.js';
import { decimate } from '../core/decimate.js';
import { nearClose } from '../terrain/closelod.js';
import { variantHi, tierOf } from './library.js';
import { SEQUENCE, cameraAt } from '../video/sequence.js';
import { dirFromAzEl, SUN as SUN_DEFAULT } from '../world/layout.js';

// 第 7 轮：离近景机位（shots.js CLOSE_SHOTS）这么近的石块，在近景镜头下换成同形的高分辨率精模 + 近景材质
const CLOSE_ROCK_R = 45;     // 候选（任一近景机位附近）
const CLOSE_HI_R = 22;       // 当前近景镜头下真正换精模的半径（且在机位前方）
const MATS_NEAR = new Map();
function stoneMatNear(set) {
  const kind = set.startsWith('taihu') ? 'taihu' : set.startsWith('huang') ? 'huang' : 'qing';
  if (!MATS_NEAR.has(kind)) MATS_NEAR.set(kind, kind === 'taihu' ? taihuMaterial({ near: true }) : kind === 'huang' ? huangshiMaterial({ near: true }) : qingshiMaterial({ near: true }));
  return MATS_NEAR.get(kind);
}
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * 第 9 轮补修（r9b）：近景镜头"可能看得见"的判定——画面内，或影子 / 水中倒影可能落进画面。
 * 视锥取并集：镜头定稿机位 + 成片（video/sequence.js）里该镜头那一段运镜的 9 个采样机位（含 orbit / crane / truck 余量），
 * 每个视锥再放宽 1.15 倍（景深、抖动）。实例包围球先按阴影沿太阳反方向扫到地面（同 core/instcull.js），
 * 再加上以水面 y = 0 镜像的一份（倒影）。返回 (球心 x, y, z, 半径) → bool。
 */
const WIDEN = 1.15;
function shotVisTest(shot, aspect) {
  const cams = [{ pos: shot.pos, target: shot.target, fov: shot.fov ?? 40 }];
  for (const seg of SEQUENCE) {
    if (String(seg.shot) !== String(shot.id)) continue;
    for (let k = 0; k <= 8; k++) cams.push(cameraAt(shot, seg, k / 8));
  }
  const _mm = new THREE.Matrix4();
  const frs = cams.map((c) => {
    const pc = new THREE.PerspectiveCamera(Math.min(170, (c.fov ?? 40) * WIDEN), aspect * WIDEN, 0.3, 2000);
    pc.position.set(c.pos[0], c.pos[1], c.pos[2]);
    pc.up.set(0, 1, 0);
    pc.lookAt(c.target[0], c.target[1], c.target[2]);
    pc.updateMatrixWorld(true);
    return new THREE.Frustum().setFromProjectionMatrix(_mm.multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse));
  });
  const sun = shot.sun || {};
  const d = dirFromAzEl(sun.azimuth ?? SUN_DEFAULT.azimuth, sun.elevation ?? SUN_DEFAULT.elevation);
  const dy = Math.max(0.05, d[1]);
  const s = new THREE.Sphere();
  const hit = () => frs.some((f) => f.intersectsSphere(s));
  return (cx, cy, cz, r) => {
    s.center.set(cx, cy, cz); s.radius = r;
    if (hit()) return true;
    // 影子：包围球沿太阳反方向扫到地面以下 2 m（地面起伏余量），用扫掠段的外接球近似
    const t = Math.min(300, Math.max(0, cy + r + 2) / dy);
    s.center.set(cx - d[0] * t * 0.5, cy - d[1] * t * 0.5, cz - d[2] * t * 0.5); s.radius = r + t * 0.5;
    if (hit()) return true;
    // 倒影：以水面 y = 0 镜像
    s.center.set(cx, -cy, cz); s.radius = r;
    return hit();
  };
}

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
    this.close = new Map();   // 第 7 轮："set|v" → 近景机位附近的实例序号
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
    if (nearClose(pos[0], pos[2], CLOSE_ROCK_R)) { let c = this.close.get(key); if (!c) this.close.set(key, (c = [])); c.push(arr.length - 1); }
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
    const tiers = [], statics = [];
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
      if (meshes.length === 1 && this.close.has(key)) statics.push({ mesh: meshes[0], mats, key });
      if (meshes.length > 1) {
        // 每个实例的世界包围球（中心、半径）
        const sph = new Float32Array(mats.length * 4);
        const c = new THREE.Vector3(), sc = new THREE.Vector3(), q = new THREE.Quaternion(), t = new THREE.Vector3();
        mats.forEach((m, i) => {
          m.decompose(t, q, sc);
          c.copy(geo.boundingSphere.center).applyMatrix4(m);
          sph.set([c.x, c.y, c.z, geo.boundingSphere.radius * Math.max(sc.x, sc.y, sc.z)], i * 4);
        });
        tiers.push({ mats, sph, meshes, key });
      }
    }
    engine.add(group, { castShadow: true, receiveShadow: true });
    if (this.close.size) this._closeSetup(engine, group, statics, name);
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
      const sel = engine.shot && engine.shot.close && this._closeSel ? this._closeSel(engine.shot).get(T.key) : null;
      const hideM = sel ? new Uint8Array(mats.length) : null;
      if (sel) for (const i of sel) hideM[i] = 1;
      for (let i = 0; i < mats.length; i++) {
        if (hideM && hideM[i]) continue;   // 第 7 轮：近景镜头下由精模代替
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

  /**
   * 第 7 轮：近景机位附近的石块在近景镜头下换精模。只换当前近景机位 CLOSE_HI_R 米内、机位前方的石块；
   * 原网格里的这些实例在该镜头下隐藏（分档网格在 _relod 里跳过，不分档的网格把矩阵置零）。
   * 精模在第一次进入该近景镜头时才生成（variantHi，同步），镜头 1–11 不受影响。
   */
  _closeSetup(engine, group, statics, name) {
    const sels = new Map(), groups = new Map();
    // 当前近景镜头要换的实例：key → [序号]
    this._closeSel = (shot) => {
      if (sels.has(shot.id)) return sels.get(shot.id);
      const m = new Map();
      const fx = shot.target[0] - shot.pos[0], fz = shot.target[2] - shot.pos[2], fl = Math.hypot(fx, fz) || 1;
      const vis = shotVisTest(shot, (engine.width || 16) / (engine.height || 9));
      const sph = new THREE.Sphere();
      let culled = 0;
      for (const [key, idx] of this.close) {
        const mats = this.items.get(key);
        const [set, v] = key.split('|');
        const geo = this.lib[set][+v];
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        const out = idx.filter((i) => {
          const e = mats[i].elements, dx = e[12] - shot.pos[0], dz = e[14] - shot.pos[2];
          if (!(Math.hypot(dx, dz) < CLOSE_HI_R && (dx * fx + dz * fz) / fl > -3)) return false;
          // r9b：画面外、影子与倒影也进不了画面的石块不换精模（留在原网格的普通档）。镜头 20 机位身后的青石精模原先在阴影里约 6.8 M
          sph.copy(geo.boundingSphere).applyMatrix4(mats[i]);
          if (vis(sph.center.x, sph.center.y, sph.center.z, sph.radius)) return true;
          culled++;
          return false;
        });
        if (out.length) m.set(key, out);
      }
      if (culled) console.log(`[rockery] 镜头 ${shot.id} 近景精模：画面外（含影子、倒影、运镜余量）${culled} 块不换精模`);
      sels.set(shot.id, m);
      return m;
    };
    const build = (shot) => {
      const t0 = performance.now();
      const g = new THREE.Group();
      g.name = name + '-close-' + shot.id;
      const tier = tierOf(engine.quality.name);
      let n = 0, tris = 0;
      for (const [key, idx] of this._closeSel(shot)) {
        const [set, v] = key.split('|');
        const mats = this.items.get(key);
        const geo = variantHi(set, tier, +v);
        const mesh = new THREE.InstancedMesh(geo, stoneMatNear(set), idx.length);
        mesh.name = `${name}-${set}-${v}:close${shot.id}`;
        idx.forEach((i, k) => mesh.setMatrixAt(k, mats[i]));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.userData.instCull = false;
        g.add(mesh);
        n += idx.length; tris += idx.length * geo.index.count / 3;
      }
      engine.add(g, { castShadow: true, receiveShadow: true });
      group.add(g);
      engine.ensurePatched?.();
      console.log(`[rockery] 镜头 ${shot.id} 近景精模：${n} 块，${(tris / 1e6).toFixed(2)} M 三角形，${Math.round(performance.now() - t0)} ms`);
      return g;
    };
    engine.onShot((shot) => {
      const on = !!(shot && shot.close);
      if (on && !groups.has(shot.id)) groups.set(shot.id, build(shot));
      for (const [id, g] of groups) g.visible = on && id === shot.id;
      const sel = on ? this._closeSel(shot) : null;
      for (const S of statics) {
        const hide = sel ? sel.get(S.key) : null;
        const tag = hide ? shot.id : null;
        if ((S.tag ?? null) === tag) continue;
        // 先全部恢复，再把当前镜头要换的置零
        if (S.hidden) for (const i of S.hidden) S.mesh.setMatrixAt(i, S.mats[i]);
        if (hide) for (const i of hide) S.mesh.setMatrixAt(i, ZERO);
        S.hidden = hide; S.tag = tag;
        S.mesh.instanceMatrix.needsUpdate = true;
      }
    });
  }
}
