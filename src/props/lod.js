// 实例化 + 按镜头的屏幕尺寸选 LOD。
//   const set = new InstSet('lantern', [
//     { parts: [{ geo, key: 'granite' }, ...], px: 60 },   // 投影高度 ≥ 60 px 用这一级
//     { parts: [...], px: 6 },                             // ≥ 6 px
//   ]);                                                    // 更小：不画
//   set.add(matrix4, size)   // size = 物体高度（米），用于估算屏幕像素
//   set.attach(engine, group)   // 建好 InstancedMesh，并注册到 engine.onShot
// 每次 applyShot（以及交互模式下相机移动超过 2 m）时重新分配实例到各级。
//
// 第 7 轮：近景精模级（set.setClose(parts, { px, R })）。只有相机在某个 CLOSE_SHOTS 机位 CAM_R 米内、
// 实例离相机 < R 且投影 ≥ px 时才用；镜头 1–11 的机位离近景机位都在百米以上，走原来的分级，像素与三角形不变。
// set.add(m, size, mClose)：mClose 是近景级专用的摆放（如镜头 16 小舟斜伸入画），其余级仍用 m。
import * as THREE from 'three';
import { matFor } from './mats.js';
import { CLOSE_SHOTS } from '../world/shots.js';

const CAM_R = 20;
let FORCE = false;
/** 测试场景用：不论机位，一律按距离启用近景级（props test 的 close=1） */
export function setForceClose(v) { FORCE = !!v; }
/** 相机附近的近景机位（没有则 null） */
export function nearClose(cp) {
  if (FORCE) return true;
  for (const s of CLOSE_SHOTS) if (Math.hypot(s.pos[0] - cp.x, s.pos[1] - cp.y, s.pos[2] - cp.z) < CAM_R) return s;
  return null;
}
/** 点 (x, z) 离最近近景机位的水平距离 */
export function closeShotDist(x, z) {
  let d = Infinity;
  for (const s of CLOSE_SHOTS) d = Math.min(d, Math.hypot(s.pos[0] - x, s.pos[2] - z));
  return d;
}

const ALL = [];
let hooked = false;
const _p = new THREE.Vector3();

export class InstSet {
  constructor(name, levels, { cast = true, receive = true, cull = 0 } = {}) {
    this.name = name;
    this.levels = levels;
    this.items = [];
    this.cast = cast; this.receive = receive;
    this.cull = cull; // 额外的最小像素（低于则不画）
    this.meshes = [];
  }
  add(m, size = 1, mClose = null) {
    const e = m.elements;
    this.items.push({ m: m.clone(), mc: mClose ? mClose.clone() : null, size, x: e[12], y: e[13], z: e[14] });
    return this;
  }
  /** 近景精模级：parts 同 levels[i].parts；px 最小投影像素，R 实例离相机的最大距离（米） */
  setClose(parts, { px = 120, R = 30, cast } = {}) { this.closeL = { parts, px, R, cast }; return this; }
  /** 是否有实例落在某个近景机位 R 米内（决定要不要生成精模几何） */
  nearCloseShot(R = 30) { return FORCE || this.items.some((it) => closeShotDist(it.x, it.z) < R); }
  get count() { return this.items.length; }
  attach(engine, parent) {
    if (!this.items.length) return this;
    const N = this.items.length;
    for (let li = 0; li < this.levels.length; li++) {
      const L = this.levels[li];
      L.meshes = L.parts.map(({ geo, key, mat, depth }) => {
        const im = new THREE.InstancedMesh(geo, mat || matFor(key), N);
        if (depth) im.customDepthMaterial = depth;
        im.name = `props-${this.name}-l${li}-${key}`;
        im.count = 0;
        im.castShadow = L.cast ?? this.cast; im.receiveShadow = this.receive;
        im.userData.castShadow = im.castShadow; im.userData.receiveShadow = im.receiveShadow;
        im.frustumCulled = false;
        parent.add(im);
        this.meshes.push(im);
        return im;
      });
    }
    if (this.closeL) {
      const L = this.closeL;
      L.meshes = L.parts.map(({ geo, key, mat, depth }) => {
        const im = new THREE.InstancedMesh(geo, mat || matFor(key), N);
        if (depth) im.customDepthMaterial = depth;
        im.name = `props-${this.name}-close-${key}`;
        im.count = 0; im.visible = false;
        im.castShadow = L.cast ?? this.cast; im.receiveShadow = this.receive;
        im.userData.castShadow = im.castShadow; im.userData.receiveShadow = im.receiveShadow;
        im.frustumCulled = false;
        parent.add(im);
        this.meshes.push(im);
        return im;
      });
    }
    ALL.push(this);
    if (!hooked) {
      hooked = true;
      engine.onShot(() => updateAll(engine.camera, engine.height));
      // 成片锁定 LOD：按选档机位重新分级（近景段能拿到精模）
      engine.onLodLock?.((lc) => updateAll(lc, engine.height));
      // 交互模式：相机移动后重新分级（离线渲染时每帧位置不变，不会触发）
      let last = new THREE.Vector3(1e9, 0, 0);
      engine.onUpdate(() => {
        if (engine.camera.position.distanceToSquared(last) > 4) { last.copy(engine.camera.position); updateAll(engine.camera, engine.height); }
      });
    }
    this.update(engine.camera, engine.height);
    return this;
  }
  /** 按投影像素高度分配实例到各级 */
  update(cam, H) {
    const k = H / (2 * Math.tan((cam.fov * Math.PI) / 360));
    const cp = cam.position;
    const counts = this.levels.map(() => 0);
    const CL = this.closeL && nearClose(cp) ? this.closeL : null;
    let cc = 0;
    for (const it of this.items) {
      const d = Math.max(0.5, Math.hypot(it.x - cp.x, it.y - cp.y, it.z - cp.z));
      const px = (it.size / d) * k;
      if (CL && d < CL.R && px >= CL.px) {
        const c = cc++;
        for (const im of CL.meshes) im.setMatrixAt(c, it.mc || it.m);
        continue;
      }
      let li = -1;
      for (let i = 0; i < this.levels.length; i++) if (px >= this.levels[i].px) { li = i; break; }
      if (li < 0 || px < this.cull) continue;
      const L = this.levels[li];
      const c = counts[li]++;
      for (const im of L.meshes) im.setMatrixAt(c, it.m);
    }
    this.levels.forEach((L, i) => {
      for (const im of L.meshes) {
        im.count = counts[i];
        im.instanceMatrix.needsUpdate = true;
        im.visible = counts[i] > 0;
      }
    });
    if (this.closeL?.meshes) for (const im of this.closeL.meshes) { im.count = cc; im.instanceMatrix.needsUpdate = true; im.visible = cc > 0; }
    this.lastCounts = counts;
    this.closeCount = cc;
  }
  /** 当前镜头下绘制的三角形数 */
  tris() {
    let t = 0;
    for (const L of this.closeL ? [...this.levels, this.closeL] : this.levels) for (const im of L.meshes || []) t += (im.geometry.index ? im.geometry.index.count / 3 : im.geometry.attributes.position.count / 3) * im.count;
    return t;
  }
}

export function updateAll(cam, H) { for (const s of ALL) s.update(cam, H); }
export function allSets() { return ALL; }
export function resetSets() { ALL.length = 0; }
void _p;
