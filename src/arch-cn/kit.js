// 中式木构库：Kit = 一座建筑（或一批构件）的按材质分桶的几何收集器。
// 所有生成器把三角形写进 kit.mb(材质键)，最后 kit.finalize() 生成 THREE.Group（每种材质一个 Mesh）。
// 材质全部全局共享（相同键 → 同一个材质实例），因此多座建筑可用 mergeByMaterial() 合并成极少的 draw call。
import * as THREE from 'three';
import { MeshBuilder } from './geom.js';
import { lacquerMaterial } from '../materials/lacquer.js';
import { tileMaterial } from '../materials/glazed.js';
import { paintedMaterial } from '../materials/painted.js';
import { brickMaterial } from '../materials/brick.js';
import { marbleMaterial } from '../materials/marble.js';
import { goldMaterial, bronzeMaterial } from '../materials/metal.js';
import { cached } from '../core/materials.js';
import { needsClose, registerEntry, registerMesh, registerTileMesh, bindClose } from './close.js';

/**
 * 不投影的材质键（第 4 轮，压阴影三角形）：彩画（梁枋、斗拱、槅扇、挂落——都在屋檐的阴影里）、天花暗面、地面铺装。
 * 网格设 userData.castShadow = false（engine.add 会尊重它）。需要恢复时：Kit / mergeByMaterial 的 o.castAll = true。
 */
export const NO_CAST = /^(painted|dark|paving|path|pebble)(~c)?$/;
/** 第 7 轮：近景精模（Kit close）里换成 '~c' 精模材质的键（lacquer 地仗龟裂 / 木纹 / 柱根磨损，painted 精模图集） */
export const CLOSE_KEYS = /^(red|green|dark|black|wood|blue|white|yellow|painted|painted:cast|gold)$/;
/**
 * 材质键：
 *   red green dark black wood blue white yellow  木作油饰（lacquer.js；white 第 3 轮、yellow 暖黄第 5 轮新增）
 *   painted                           彩画图集（painted.js；不投影）；painted:cast 同材质、投影（山花板）
 *   tile                              屋面瓦（由 kit.tiles 决定釉色，见 glazed.js tileSpec）
 *   tile:<field>:<edge>               指定釉色的瓦（同一 kit 里混用多种瓦时）
 *   marble bluestone                  汉白玉 / 青白石（marble.js）
 *   brick redwall whitewall tiger paving path pebble   砖石（brick.js）
 *   gold                              鎏金（metal.js）
 *   bronze                            青铜（风铎等，metal.js）
 */
export function materialFor(key) {
  // 第 7 轮：'~c' 后缀 = 近景精模材质（只用于近景镜头里的精模建筑，见 close.js）
  if (key.endsWith('~c')) {
    const k0 = key.slice(0, -2);
    const [k1] = k0.split(':');
    switch (k1) {
      case 'red': case 'green': case 'dark': case 'black': case 'wood': case 'blue': case 'white': case 'yellow': return lacquerMaterial({ color: k1, close: true });
      case 'painted': return paintedMaterial({ close: true });
      // 第 8 轮：屋面近景版（苔斑、雨痕、瓦垄积尘）；坐凳面（木纹 + 漆面磨损）；汉白玉同原材质（浮雕靠 aux.w 7.4/7.5）
      case 'tile': { const [, a, b] = k0.split(':'); return tileMaterial({ field: a || 'grey', edge: b || a || 'grey', close: true }); }
      case 'seat': { const [, a] = k0.split(':'); return lacquerMaterial({ color: a || 'red', close: true, seat: true }); }
      case 'gold': return cached('cn:gold7c', () => goldMaterial({ wear: 0.45, color: new THREE.Color(0.86, 0.5, 0.12), dark: new THREE.Color(0.2, 0.1, 0.03), roughness: 0.4 }));
      default: return materialFor(k0);
    }
  }
  const [k, a, b] = key.split(':');
  switch (k) {
    case 'red': case 'green': case 'dark': case 'black': case 'wood': case 'blue': case 'white': case 'yellow': return lacquerMaterial({ color: k });
    case 'painted': return paintedMaterial();
    case 'tile': return tileMaterial({ field: a || 'grey', edge: b || a || 'grey' });
    case 'seat': return lacquerMaterial({ color: a || 'red' });   // 第 8 轮：坐凳面（只在精模里出现，远景同漆色）
    case 'marble': return cached('cn:marble', () => marbleMaterial({ variant: 'polished', tint: 0xf4f1ea, overrides: { weather: 0.35, lichen: 0.1, streaks: 0.45, rough: 0.5, polish: 0.35, veins: 0.45, chips: 0.05, warmth: 0.15 } }));
    case 'bluestone': return cached('cn:bluestone', () => marbleMaterial({ variant: 'weathered', tint: 0xa8b0b2, seed: 3, overrides: { weather: 0.6, lichen: 0.45, streaks: 0.6, rough: 0.7, polish: 0.05, veins: 0.15, chips: 0.5, warmth: 0.0 } }));
    case 'brick': return brickMaterial({ variant: 'grey' });
    case 'redwall': return brickMaterial({ variant: 'red' });
    case 'whitewall': return brickMaterial({ variant: 'white' });
    case 'tiger': return brickMaterial({ variant: 'tiger' });
    case 'paving': return brickMaterial({ variant: 'paving' });
    case 'path': return brickMaterial({ variant: 'path' });
    case 'pebble': return brickMaterial({ variant: 'pebble' });
    // 第 6 轮：鎏金更饱和、略粗糙（原 metal.js 默认色在天光反射下读成淡棕黄，花栏、宝顶偏淡）
    case 'gold': return cached('cn:gold6', () => goldMaterial({ wear: 0.25, color: new THREE.Color(0.86, 0.5, 0.12), dark: new THREE.Color(0.24, 0.12, 0.03), roughness: 0.36 }));
    case 'bronze': return cached('cn:bronze', () => bronzeMaterial({}));
    default: return lacquerMaterial({ color: 'red' });
  }
}

export class Kit {
  /**
   * @param {string} name
   * @param {object} [o] { tiles: 'grey'|'yellow'|'green'|'yellow_green_edge'|{field,edge} }
   */
  constructor(name, o = {}) {
    this.name = name;
    this.tileKey = o.tileKey || 'tile:grey:grey';
    this.close = !!o.close;   // 第 7 轮：近景精模——木作油饰 / 彩画 / 鎏金换 '~c' 精模材质
    this.builders = new Map();
    this.info = {};
  }
  /** 取（或创建）某材质键的 MeshBuilder；'tile' 自动映射到本建筑的釉色键 */
  mb(key) {
    let k = key === 'tile' ? this.tileKey : key;
    if (this.close && (CLOSE_KEYS.test(k) || (/^(tile|seat):/.test(k) && !k.endsWith('~c')))) k += '~c';
    let b = this.builders.get(k);
    if (!b) { b = new MeshBuilder(); this.builders.set(k, b); }
    return b;
  }
  get triangles() { let n = 0; for (const b of this.builders.values()) n += b.triangles; return n; }
  /** 在同一变换下写入多个键：kit.each(['red','painted'], mb => mb.push()...) */
  pushAll() { for (const b of this.builders.values()) b.push(); }
  /** 把另一个 kit 的全部几何并入（按当前各 builder 的变换） */
  absorb(other, matrix) {
    for (const [k, src] of other.builders) {
      const dst = this.mb(k);
      dst.push(); if (matrix) dst.apply(matrix); dst.merge(src); dst.pop();
    }
  }
  /** 生成 THREE.Group：每个材质一个 Mesh */
  finalize(o = {}) {
    const g = new THREE.Group();
    g.name = this.name;
    let tris = 0;
    const keys = [...this.builders.keys()].sort();
    for (const k of keys) {
      const b = this.builders.get(k);
      if (b.empty) continue;
      const mesh = new THREE.Mesh(b.geometry(), materialFor(k));
      mesh.name = `${this.name}:${k}`;
      mesh.userData.matKey = k;
      mesh.castShadow = true; mesh.receiveShadow = true;
      if (!o.castAll && NO_CAST.test(k)) { mesh.castShadow = false; mesh.userData.castShadow = false; }
      g.add(mesh);
      tris += b.triangles;
    }
    g.userData.triangles = tris;
    if (o.position) g.position.set(...o.position);
    if (o.rotY) g.rotation.y = o.rotY;
    return g;
  }
}

/**
 * 把若干对象（buildHall 等返回的 Group，已设好 position/rotation/scale，可嵌套）按材质合并为一个 Group。
 * 一个院落几十座建筑 → 十来个 draw call。原对象不再需要（几何被复制烘焙）。
 * 只合并带 userData.matKey 的 Mesh（本库产物）；其余对象（例如别人挂上的灯笼）原样移入结果 Group。
 * @param {THREE.Object3D[]} objects
 * @param {object} [o] { name, relativeTo: Object3D（默认世界坐标）, castAll: true 时彩画/铺装也投影 }
 */
export function mergeByMaterial(objects, o = {}) {
  const out = new THREE.Group();
  out.name = o.name || 'arch-cn-merged';
  const buckets = new Map();
  const others = [];
  const inv = new THREE.Matrix4();
  if (o.relativeTo) { o.relativeTo.updateMatrixWorld(true); inv.copy(o.relativeTo.matrixWorld).invert(); }
  if (o.engine) bindClose(o.engine);
  // 第 7 轮：近景精模（close.js）——离近景机位近的建筑另造一份精模（隐藏），并记下原模型在合并网格里的索引区间
  const closeOf = new Map(), closeNodes = [], done = new Set();
  if (o.close !== false) for (const obj of objects) {
    obj.updateMatrixWorld(true);
    obj.traverse((g) => {
      if (!g.userData?.closeRebuild) return;
      for (let p = g.parent; p; p = p.parent) if (done.has(p)) return;
      done.add(g);
      const box = new THREE.Box3().setFromObject(g);
      if (!g.userData.closeRequested && !needsClose(box)) return;
      const node = g.userData.closeRebuild();
      const e = registerEntry(box, node);
      g.traverse((m) => { if (m.isMesh && !m.isInstancedMesh && m.userData.matKey && !closeOf.has(m)) closeOf.set(m, e); });
      closeNodes.push([g, node]);
    });
  }
  for (const obj of objects) {
    obj.updateMatrixWorld(true);
    obj.traverse((m) => {
      if (m.isMesh && !m.isInstancedMesh && m.userData.matKey) {
        if (!buckets.has(m.userData.matKey)) buckets.set(m.userData.matKey, []);
        buckets.get(m.userData.matKey).push(m);
      } else if (m !== obj && m.parent && !m.parent.userData?.matKeyGroup && (m.isMesh || m.isInstancedMesh || m.isPoints || m.isLine)) {
        others.push(m);
      }
    });
  }
  let tris = 0;
  for (const [k, meshes] of [...buckets].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    let nv = 0, ni = 0;
    for (const m of meshes) { nv += m.geometry.attributes.position.count; ni += m.geometry.index.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), A = new Float32Array(nv * 4);
    const I = new Uint32Array(ni);
    let ov = 0, oi = 0;
    const mat = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
    const groundAux = materialFor(k).userData.auxZGround;
    const ranges = [];
    for (const m of meshes) {
      const oi0 = oi;
      mat.multiplyMatrices(inv, m.matrixWorld);
      nm.getNormalMatrix(mat);
      const flip = mat.determinant() < 0;
      const g = m.geometry;
      const gp = g.attributes.position.array, gn = g.attributes.normal.array, gu = g.attributes.uv.array, ga = g.attributes.aux.array, gi = g.index.array;
      const n = g.attributes.position.count;
      const ty = mat.elements[13];
      for (let i = 0; i < n; i++) {
        v.set(gp[i * 3], gp[i * 3 + 1], gp[i * 3 + 2]).applyMatrix4(mat);
        P[(ov + i) * 3] = v.x; P[(ov + i) * 3 + 1] = v.y; P[(ov + i) * 3 + 2] = v.z;
        v.set(gn[i * 3], gn[i * 3 + 1], gn[i * 3 + 2]).applyMatrix3(nm).normalize();
        N[(ov + i) * 3] = v.x; N[(ov + i) * 3 + 1] = v.y; N[(ov + i) * 3 + 2] = v.z;
        U[(ov + i) * 2] = gu[i * 2]; U[(ov + i) * 2 + 1] = gu[i * 2 + 1];
        A[(ov + i) * 4] = ga[i * 4]; A[(ov + i) * 4 + 1] = ga[i * 4 + 1]; A[(ov + i) * 4 + 2] = ga[i * 4 + 2] + (groundAux ? ty : 0); A[(ov + i) * 4 + 3] = ga[i * 4 + 3];
      }
      for (let i = 0; i < gi.length; i += 3) {
        I[oi++] = gi[i] + ov;
        if (flip) { I[oi++] = gi[i + 2] + ov; I[oi++] = gi[i + 1] + ov; } else { I[oi++] = gi[i + 1] + ov; I[oi++] = gi[i + 2] + ov; }
      }
      ov += n;
      const e = closeOf.get(m);
      if (e) { const last = ranges[ranges.length - 1]; if (last && last.e === e && last.i1 === oi0) last.i1 = oi; else ranges.push({ e, i0: oi0, i1: oi }); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    geo.setAttribute('aux', new THREE.BufferAttribute(A, 4));
    geo.setIndex(new THREE.BufferAttribute(I, 1));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, materialFor(k));
    mesh.name = `${out.name}:${k}`;
    mesh.userData.matKey = k;
    mesh.castShadow = true; mesh.receiveShadow = true;
    if (!o.castAll && NO_CAST.test(k)) { mesh.castShadow = false; mesh.userData.castShadow = false; }
    if (ranges.length) { mesh.userData.closeRanges = ranges; mesh.userData.baseIndex = geo.index; registerMesh(mesh); }
    if (o.close !== false && k.startsWith('tile:')) registerTileMesh(mesh, materialFor(k + '~c'));   // 第 8 轮：近景镜头换屋面近景材质
    out.add(mesh);
    tris += ni / 3;
  }
  // 精模节点：与原建筑同位（相对 out），默认隐藏，不计入 out.userData.triangles
  for (const [g, node] of closeNodes) {
    const w = new THREE.Matrix4().multiplyMatrices(inv, g.matrixWorld);
    w.decompose(node.position, node.quaternion, node.scale);
    node.name = (g.name || 'arch') + ':close';
    out.add(node);
  }
  for (const m of others) { m.updateMatrixWorld(true); const w = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld); m.removeFromParent(); w.decompose(m.position, m.quaternion, m.scale); out.add(m); }
  out.userData.triangles = tris;
  return out;
}
