// 中式木构库：近景精模档（第 7 轮，director §9 人眼高度近景镜头 12 起）。
//
// 思路：建筑照常按调用方给的 detail / lod 生成（镜头 1–11 用的就是这一份，像素、三角形都不变）；
// 生成器同时记下"怎样再造一份精模"（closeRebuild 闭包，随机数按原序列重放，所以柱高、举架、门扇
// 与原模型完全一致）。合并时（mergeByMaterial 知道每座建筑的世界位置）只给离某个近景机位（CLOSE_SHOTS）
// 足够近、且在其视锥内的建筑真正造出精模，作为隐藏子网格挂在合并结果里，并记下原模型在合并网格里的
// 索引区间。每次换镜头（engine.onShot）/ 成片锁档（engine.onLodLock）时：当前是近景镜头且机位靠近
// 某座建筑 → 显示其精模、把原模型那段索引从合并网格里剔掉（换一份索引缓冲，三角形不重复）；否则复原。
//
// 精模（close: true）的内容见各生成器里 `close` 分支：斗拱卷杀与斗欹、圆檐椽 + 方飞椽 + 望板、
// 瓦当滴水浮雕、雀替雕花、柱子地仗龟裂与柱根磨损、坐凳与楣子木纹、彩画沥粉凸起与旧色等。
// 精模用的材质键带后缀 '~c'（kit.js materialFor），与原材质分开，不影响其他建筑。
import * as THREE from 'three';
import { RNG } from '../core/rng.js';
import { CLOSE_SHOTS } from '../world/shots.js';

/** 建筑包围盒离近景机位小于此距离（米）且在视锥内 → 生成精模 */
export const CLOSE_BUILD_R = 50;
/** 近景镜头里，机位离建筑包围盒小于此距离才切到精模 */
export const CLOSE_SHOW_R = 55;
/** 成片锁档（无 close 标记的运镜）时的切换距离 */
export const CLOSE_FILM_R = 35;

// 不参与的近景镜头：16（画舫望蓬岛）由 fuhai/closeup.js 自己按索引区间换码头精模，两套机制若作用在
// 同一批合并网格上会互相覆盖索引缓冲；该镜头的建筑在 40 m 以外，木构精模收益也小。
const SKIP_SHOTS = new Set([16]);
// 近景机位与视锥（16:9，水平半角另加 12° 余量，防止画面边缘的建筑漏掉）
const CAMS = CLOSE_SHOTS.filter((s) => !SKIP_SHOTS.has(s.id)).map((s) => {
  const cam = new THREE.PerspectiveCamera(s.fov || 45, 16 / 9, 0.3, CLOSE_BUILD_R * 2);
  cam.position.set(...s.pos); cam.up.set(0, 1, 0);
  cam.lookAt(new THREE.Vector3(...s.target));
  cam.updateMatrixWorld(true);
  const wide = cam.clone(); wide.fov = Math.min(170, (s.fov || 45) + 24); wide.aspect = 16 / 9 * 1.15; wide.updateProjectionMatrix();
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(wide.projectionMatrix, wide.matrixWorldInverse));
  return { id: s.id, pos: new THREE.Vector3(...s.pos), fr };
});

/** 世界包围盒是否需要近景精模（离某个近景机位 < R 且在其视锥内，或贴着机位 < 8 m） */
export function needsClose(box) {
  if (!box || box.isEmpty()) return false;
  for (const c of CAMS) {
    const d = box.distanceToPoint(c.pos);
    if (d > CLOSE_BUILD_R) continue;
    if (d < 8 || c.fr.intersectsBox(box)) return true;
  }
  return false;
}

// ------------------------------------------------------------------ 随机数录制 / 重放
/** 包一层 RNG：取值与原 rng 完全相同（原 rng 照常前进），同时记下序列 */
export function recordRng(src) {
  const r = new RNG(1);
  r.log = [];
  r.next = () => { const v = src.random(); r.log.push(v); return v; };
  return r;
}
/** 按录下的序列重放；用完后退回到固定种子的序列（精模分支不取随机数，正常不会用完） */
export function replayRng(log) {
  const r = new RNG(0x5eed7);
  const fb = r.next;
  let i = 0;
  r.next = () => (i < log.length ? log[i++] : fb());
  return r;
}

/**
 * 生成器入口的包装：base 照常生成（随机数录制），并在 userData 上挂 closeRebuild()。
 * build(o) 必须是生成器本体；o.close === true 时为精模；o.kit 指定（并入别人的 kit）时不做精模。
 */
export function withClose(build, o, asRng, label) {
  if (o.close !== undefined || o.kit || o.lod === 'far' && o.closeFar === false) return build(o);
  const rec = recordRng(asRng(o.rng ?? o.seed, label));
  const g = build({ ...o, rng: rec, close: false });
  const log = rec.log;
  g.userData.closeRebuild = () => build({ ...o, rng: replayRng(log), close: true, lod: 'near', detail: Math.max(o.detail ?? 1, 0.95) });
  return g;
}

// ------------------------------------------------------------------ 运行时切换
const ENTRIES = [];          // { box: Box3(世界), node: 精模 Group, active }
const MESHES = new Set();    // 带 closeRanges 的合并网格
const SINGLES = [];          // 未合并的建筑：{ group, node, box }
let bound = null;

/** 合并时登记一座需要精模的建筑；返回条目（mergeByMaterial 往里填索引区间） */
export function registerEntry(box, node) {
  const e = { box: box.clone(), node, active: false, id: ENTRIES.length };
  node.visible = false;
  node.userData.closeTier = true;
  ENTRIES.push(e);
  return e;
}
export function registerMesh(mesh) { MESHES.add(mesh); }

// 第 8 轮：屋面近景材质（glazed.js close：苔斑、雨痕、瓦垄积尘）。合并网格里的瓦面不必等建筑进精模档：
// 近景镜头里，离机位 TILE_R 以内的瓦面合并网格整体换成近景材质（三角形不变；细节按像素足迹自行淡出），
// 其他镜头（含 1–11）一律用原材质。
const TILES = [];            // { mesh, orig, close }
const TILE_R = 220;
const _sph = new THREE.Sphere();
export function registerTileMesh(mesh, closeMat) { TILES.push({ mesh, orig: mesh.material, close: closeMat }); }
function setTiles(on, cam) {
  for (const t of TILES) {
    let use = false;
    if (on && t.mesh.geometry.boundingSphere) {
      _sph.copy(t.mesh.geometry.boundingSphere).applyMatrix4(t.mesh.matrixWorld);
      use = _sph.center.distanceTo(cam) - _sph.radius < TILE_R;
    }
    if (use && !t.close.userData.__cgPatched) bound?.patchMaterial?.(t.close);
    t.mesh.material = use ? t.close : t.orig;
  }
}

/**
 * 未合并（直接 engine.add）的 arch-cn Group：需要精模时把精模挂成它的隐藏子节点，切换时隐藏原网格。
 * @returns {boolean} 是否生成了精模
 */
export function closeLod(engine, group) {
  bindClose(engine);
  if (!group?.userData?.closeRebuild || group.userData.closeNode) return false;
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  if (!needsClose(box)) return false;
  const node = group.userData.closeRebuild();
  node.visible = false; node.userData.closeTier = true;
  group.add(node);
  group.userData.closeNode = node;
  SINGLES.push({ group, node, box, active: false });
  return true;
}

function setActive(isOn) {
  for (const e of ENTRIES) { const a = isOn(e.box); e.active = a; e.node.visible = a; }
  for (const s of SINGLES) {
    const a = isOn(s.box);
    s.node.visible = a;
    for (const c of s.group.children) if (c !== s.node) c.visible = !a;
  }
  for (const m of MESHES) {
    const R = m.userData.closeRanges;
    const act = R.filter((r) => r.e.active);
    const key = act.map((r) => r.e.id).join(',');
    if (key === (m.userData.closeKey || '')) continue;
    m.userData.closeKey = key;
    if (!key) { m.geometry.setIndex(m.userData.baseIndex); continue; }
    const cache = (m.userData.closeIdx ||= new Map());
    let idx = cache.get(key);
    if (!idx) {
      const base = m.userData.baseIndex.array;
      let n = base.length;
      for (const r of act) n -= r.i1 - r.i0;
      const out = new Uint32Array(n);
      const cut = act.map((r) => [r.i0, r.i1]).sort((a, b) => a[0] - b[0]);
      let o = 0, p = 0;
      for (const [a, b] of cut) { out.set(base.subarray(p, a), o); o += a - p; p = b; }
      out.set(base.subarray(p), o);
      idx = new THREE.BufferAttribute(out, 1);
      cache.set(key, idx);
    }
    m.geometry.setIndex(idx);
  }
}

/** 绑定到引擎（幂等）：换镜头 / 成片锁档时切换精模 */
export function bindClose(engine) {
  if (!engine || bound === engine || typeof engine.onShot !== 'function') return;
  bound = engine;
  engine.onShot((shot) => {
    const cam = engine.camera.position;
    const on = !!shot?.close && !SKIP_SHOTS.has(shot.id);
    setActive((box) => on && box.distanceToPoint(cam) < CLOSE_SHOW_R);
    setTiles(!!shot?.close, cam);
    if (on) {
      let n = 0, tris = 0;
      for (const e of [...ENTRIES, ...SINGLES]) if (e.node.visible) { n++; e.node.traverse((m) => { if (m.isMesh && m.geometry.index) tris += m.geometry.index.count / 3; }); }
      console.log(`[arch-cn] 镜头 ${shot.id} 近景精模：${n}/${ENTRIES.length + SINGLES.length} 座建筑，${(tris / 1e6).toFixed(2)} M 三角形`);
    }
  });
  engine.onLodLock?.((lc) => {
    const close = !!engine.shot?.close;
    const R = close ? CLOSE_SHOW_R : CLOSE_FILM_R;
    setActive((box) => box.distanceToPoint(lc.position) < R);
    setTiles(close, lc.position);
  });
}

/** 统计（调试 / 报告用） */
export function closeStats() {
  let tris = 0;
  for (const e of ENTRIES) e.node.traverse((m) => { if (m.isMesh) tris += m.geometry.index ? m.geometry.index.count / 3 : 0; });
  for (const s of SINGLES) s.node.traverse((m) => { if (m.isMesh) tris += m.geometry.index ? m.geometry.index.count / 3 : 0; });
  return { entries: ENTRIES.length + SINGLES.length, tris, active: [...ENTRIES, ...SINGLES].filter(e => e.node.visible).length };
}
