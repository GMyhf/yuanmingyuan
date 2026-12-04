// 西洋楼建筑容器（改写自 athenaion src/arch/build.js，MIT）：按材质收集合并几何（MeshBuilder）、
// 实例化构件（柱、宝瓶、造型树…）、AO 遮挡体，最后生成放置在世界中的 THREE.Group。
// 材质键：
//   marble 汉白玉立面 | carved 汉白玉雕饰（缝隙更脏）| stone 青白石（台基/铺地/勒脚）| rock 池中叠石（灰湖石，r5）
//   roofG 绿琉璃筒瓦 | roofY 黄琉璃（剪边/脊）| roofS 鱼鳞琉璃瓦（蓝绿）| roofB 孔雀蓝琉璃
//   inlay 五彩琉璃砖 | window 玻璃窗 | door 门扇 | dark 洞口内部 | brick 青砖 | stucco 粉墙
//   bronze 铜 | gilt 鎏金 | topiary 修剪绿篱 | vine 紫藤（r6）| lawn 草坪 | flower 花坛 | weed 石缝小草（r7 近景版）
import * as THREE from 'three';
import { MeshBuilder } from './geom.js';
import { AOVolume } from './ao.js';
import { SHADOW_CULL } from '../core/shadowcull.js';
import { decimateCell } from '../core/decimate.js';
import { marbleMaterial } from '../materials/marble.js';
import { taihuMaterial } from '../materials/stone.js';
import { bronzeMaterial, goldMaterial } from '../materials/metal.js';
import {
  glazedRoofMaterial, glazedInlayMaterial, windowMaterial, doorMaterial, darkMaterial, brickMaterial,
  stuccoMaterial, topiaryMaterial, lawnMaterial, flowerbedMaterial, vineMaterial, weedMaterial,
} from './materials.js';

const SHARED = {}; // 无 AO 的材质在所有建筑间共享（减少着色器程序与状态切换）

function makeMaterial(k, ao, seed) {
  switch (k) {
    case 'marble': return marbleMaterial({ variant: 'hanbaiyu', ao, seed });
    case 'carved': return marbleMaterial({ variant: 'hanbaiyuCarved', ao, seed: seed + 1 });
    case 'stone': return marbleMaterial({ variant: 'qingbaishi', ao, seed: seed + 2 });
    // r5：池中叠石（灰湖石）；r6 补：改用全园共用的 stone.js 太湖石材质（与 rockery 的峰石、点石同一套着色：
    // 弹子窝、孔洞暗、青苔与地衣），镜头 9 鹿下叠石不再是自成一派的光滑灰团（landscape r5 建议）。
    // 西洋楼池中叠石在白石池里，比园林叠石略亮一档（tint 1.25 → 反照率约 0.17–0.2）
    case 'rock': return taihuMaterial({ tint: new THREE.Color(1.25, 1.25, 1.25), moss: 0.45 });
    case 'bronze': return bronzeMaterial({ ao });
    case 'gilt': return goldMaterial({ ao });
    default: break;
  }
  if (SHARED[k]) return SHARED[k];
  let m;
  switch (k) {
    case 'roofG': m = glazedRoofMaterial({ color: [0.06, 0.20, 0.09] }); break;
    case 'roofY': m = glazedRoofMaterial({ color: [0.52, 0.34, 0.05] }); break;
    case 'roofS': m = glazedRoofMaterial({ color: [0.04, 0.17, 0.15], pattern: 'scale', pitch: 0.34 }); break;
    case 'roofB': m = glazedRoofMaterial({ color: [0.02, 0.12, 0.20] }); break;
    case 'inlay': m = glazedInlayMaterial(); break;
    case 'window': m = windowMaterial(); break;
    case 'door': m = doorMaterial(); break;
    case 'dark': m = darkMaterial(); break;
    case 'brick': m = brickMaterial(); break;
    case 'stucco': m = stuccoMaterial(); break;
    case 'topiary': m = topiaryMaterial({ tone: 0.3 }); break;
    case 'topiary2': m = topiaryMaterial({ tone: 0.8 }); break;
    case 'vine': m = vineMaterial(); break; // r6：紫藤藤冠与藤串
    case 'weed': m = weedMaterial(); break; // r7：石缝小草（只在近景版）
    case 'lawn': m = lawnMaterial(); break;
    case 'flower': m = flowerbedMaterial(); break;
    default: m = marbleMaterial({ variant: 'hanbaiyu' });
  }
  SHARED[k] = m;
  return m;
}

/**
 * r6：第 0 级阴影级联用顶点聚类低模（海晏堂等大合并网格）。
 * core/shadowcull.js 的 farProxy 只在第 1 级起换低模，第 0 级一直画原模：镜头 8 里"海晏堂:marble"
 * 1.39 M 三角形在主通道和第 0 级各画一遍。第 0 级纹素约 0.11 m（4096 图、450 m 盒子），线脚、涡卷、
 * 宝瓶的细分远小于纹素，投出的深度图几乎一样。这里按该级纹素 × texels 的格距聚类（≤ 半个纹素：聚类误差
 * 小于 normalBias 0.06 m，不会在受光立面上产生自阴影痤疮），只在阴影通道第 0 级换上，别处一律原模。
 * 做法：给这个网格实例覆盖 intersectsFrustum（先调原型上 shadowcull 打过补丁的版本，剔除与远级联低模
 * 照常），通过后若正处在第 0 级就把 geometry 换成低模；之后任何一次调用（下一级级联、主通道、倒影）
 * 开头都先换回原模。主通道视锥测试一定先于取几何，所以主通道永远画原模。
 */
export function cascade0Proxy(mesh, texels = 0.5) {
  const g0 = mesh.geometry, proto = Object.getPrototypeOf(mesh).intersectsFrustum;
  let g1 = null;
  mesh.intersectsFrustum = function (frustum) {
    if (this.geometry !== g0 && !this.__shGeo0) this.geometry = g0;
    const r = proto.call(this, frustum);
    const S = SHADOW_CULL;
    if (r && S.active && S.enabled && S.cascade === 0 && S.texel > 0 && !this.__shGeo0) {
      g1 = decimateCell(g0, S.texel * texels);
      if (g1 !== g0) { if (g0.boundingSphere) g1.boundingSphere = g0.boundingSphere; this.geometry = g1; }
    }
    return r;
  };
  mesh.userData.cascade0Proxy = true;
}

export const MAT_KEYS = ['marble', 'carved', 'stone', 'roofG', 'roofY', 'roofS', 'roofB', 'inlay', 'window', 'door', 'dark', 'rock', 'brick', 'stucco', 'bronze', 'gilt', 'topiary', 'topiary2', 'vine', 'lawn', 'flower', 'weed'];

export class XB {
  /** @param {string} name  @param {object} [o] { detail 0..1, seed } */
  constructor(name, o = {}) {
    this.name = name;
    this.detail = o.detail ?? 1;
    this.seed = o.seed ?? 0;
    this.mbs = {};
    this.inst = new Map();
    this.occ = [];
    this.xf = new THREE.Matrix4();
    this.xfStack = [];
  }
  /** 某材质的 MeshBuilder（按需创建；继承 XB 当前的变换栈） */
  m(k) {
    let mb = this.mbs[k];
    if (!mb) {
      mb = this.mbs[k] = new MeshBuilder();
      mb.stack = this.xfStack.map((x) => [x.clone(), [0, 0, 0, 0]]);
      mb.m.copy(this.xf); mb._upd();
    }
    return mb;
  }
  // ---- 作用于全部材质构建器与实例的变换栈（用于把整个立面/构件放到某个朝向上）
  push() { for (const mb of Object.values(this.mbs)) mb.push(); this.xfStack.push(this.xf.clone()); return this; }
  pop() { for (const mb of Object.values(this.mbs)) mb.pop(); this.xf = this.xfStack.pop(); return this; }
  translate(x, y, z) { for (const mb of Object.values(this.mbs)) mb.translate(x, y, z); this.xf.multiply(new THREE.Matrix4().makeTranslation(x, y, z)); return this; }
  rotateY(a) { for (const mb of Object.values(this.mbs)) mb.rotateY(a); this.xf.multiply(new THREE.Matrix4().makeRotationY(a)); return this; }
  scale(x, y = x, z = x) { for (const mb of Object.values(this.mbs)) mb.scale(x, y, z); this.xf.multiply(new THREE.Matrix4().makeScale(x, y, z)); return this; }
  get marble() { return this.m('marble'); }
  get carved() { return this.m('carved'); }
  get stone() { return this.m('stone'); }
  /** 实例：同 key 的实例合成一个 InstancedMesh */
  addInstance(key, geometry, matrix, matKey = 'marble') {
    let e = this.inst.get(key);
    if (!e) { e = { geometry, matKey, matrices: [] }; this.inst.set(key, e); }
    e.matrices.push(this.xfStack.length ? this.xf.clone().multiply(matrix) : matrix.clone());
  }
  /** AO 遮挡体（局部坐标；不随 push/translate 变换，调用者给出建筑局部坐标） */
  occBox(min, max) { this.occ.push(['box', min, max]); }
  occCyl(cx, cz, r, y0, y1) { this.occ.push(['cyl', cx, cz, r, y0, y1]); }

  /**
   * @param {object} o { position:[x,y,z], rotY, ao (默认 false), aoCell }
   */
  finalize(o = {}) {
    const t0 = performance.now();
    const pos = new THREE.Vector3(...(o.position || [0, 0, 0]));
    const rotY = o.rotY || 0;
    const group = new THREE.Group();
    group.name = this.name;
    group.position.copy(pos);
    group.rotation.y = rotY;
    let ao = null;
    if (o.ao && this.occ.length) {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const mb of Object.values(this.mbs)) {
        const a = mb.P.array;
        for (let i = 0; i < a.length; i += 3) for (let c = 0; c < 3; c++) { const v = a[i + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
      }
      const cell = o.aoCell ?? 0.8;
      ao = new AOVolume({ min: [lo[0] - 2, lo[1] - 1, lo[2] - 2], max: [hi[0] + 2, hi[1] + 2, hi[2] + 2], cell });
      for (const op of this.occ) {
        if (op[0] === 'box') ao.addBox(op[1], op[2]);
        else ao.addCylinder(op[1], op[2], op[3], op[4], op[5]);
      }
      ao.setPlacement(pos, rotY);
      ao.compute({ rays: o.aoRays ?? 24, maxDist: o.aoDist ?? 10, nearCells: 3 });
    }
    this.ao = ao;
    const cache = {};
    const getMat = (k) => (cache[k] ||= makeMaterial(k, ao, this.seed));
    let tris = 0;
    for (const [k, mb] of Object.entries(this.mbs)) {
      if (mb.empty) continue;
      const mesh = new THREE.Mesh(mb.geometry(), getMat(k));
      mesh.name = `${this.name}:${k}`;
      mesh.castShadow = k !== 'lawn' && k !== 'flower';
      mesh.receiveShadow = true;
      // r6：大合并网格（≥ c0MinTris，默认 30 万）第 0 级阴影换低模，见 cascade0Proxy
      if (mesh.castShadow && mb.triangles >= (o.c0MinTris ?? 3e5)) cascade0Proxy(mesh, o.c0Texels ?? 0.5);
      group.add(mesh);
      tris += mb.triangles;
    }
    for (const [key, e] of this.inst) {
      const im = new THREE.InstancedMesh(e.geometry, getMat(e.matKey), e.matrices.length);
      e.matrices.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.name = `${this.name}:${key}`;
      im.castShadow = true; im.receiveShadow = true;
      group.add(im);
      tris += (e.geometry.index ? e.geometry.index.count / 3 : e.geometry.attributes.position.count / 3) * e.matrices.length;
    }
    group.updateMatrixWorld(true);
    this.group = group;
    this.triangles = tris;
    this.buildMs = Math.round(performance.now() - t0);
    return group;
  }
  /** 局部坐标 → 世界坐标（finalize 之后） */
  toWorld(p) { return new THREE.Vector3(...p).applyMatrix4(this.group.matrixWorld).toArray(); }
}
