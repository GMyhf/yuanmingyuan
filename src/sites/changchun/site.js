// 长春园 / 绮春园：景区放置辅助（局部坐标 → 世界、地坪、铺地、院墙、挂点、按镜头距离选 LOD）。
// 归属：changchun 代理。建筑一律用 src/arch-cn/（中远景 lod 'far'），本文件只负责组织与放置。
//
// 局部坐标：原点 = 景区中心，+z = 景区正面朝向（heading），+x = 正面朝向的左手侧（heading 180 时即世界 +x 东）。
// 建筑朝向用局部字母：'S' 与景区同向（正面），'N' 背向，'E' 朝局部 +x，'W' 朝局部 -x；或直接给相对角度（度）。
import * as THREE from 'three';
import * as ARCH from '../../arch-cn/index.js';
import { box } from '../../arch-cn/geom.js';
import { asRng, tileKeyOf } from '../../arch-cn/hall.js';
import { heightAt, waterSDF } from '../../world/heightfield.js';
import { headingToRotY } from '../../world/layout.js';
import { SHOTS } from '../../world/shots.js';

const FACE = { S: 0, N: 180, E: -90, W: 90 };

/** 开间半列表：n 开间（奇数），明间 w0，向外逐间收窄 */
export function bays(n, w0) {
  const k = (n + 1) / 2, out = [];
  for (let i = 0; i < k; i++) out.push(+(w0 * (1 - 0.075 * i)).toFixed(2));
  return out;
}
/** spec 里的 n（开间数）+ bw（明间宽）→ bays 半列表 */
export function norm(spec) {
  const s = { ...spec };
  if (s.n) { s.bays = bays(s.n, s.bw ?? 3.6); delete s.n; delete s.bw; }
  return s;
}
/** 半列表 → 通面阔 */
export function spanOf(half) { return half[0] + 2 * half.slice(1).reduce((a, b) => a + b, 0); }

// ------------------------------------------------------------------ 镜头距离 LOD
/** 点到各镜头的"可见距离"：只计入点在该镜头视锥（略放宽）内的镜头；都看不到时返回 Infinity */
export function viewDistance(x, z, r = 30) {
  let best = Infinity;
  for (const s of SHOTS) {
    const [px, py, pz] = s.pos, [tx, ty, tz] = s.target;
    const f = new THREE.Vector3(tx - px, ty - py, tz - pz).normalize();
    const d = new THREE.Vector3(x - px, 2 - py, z - pz);
    const dist = d.length();
    const along = d.dot(f);
    if (along < -r) continue;
    // 视锥半角：竖直 fov/2，水平按 16:9 放宽；再加上物体半径对应的角度
    const half = Math.atan(Math.tan((s.fov * Math.PI) / 360) * 1.78) + Math.atan2(r, Math.max(1, dist)) + 0.05;
    const ang = Math.acos(Math.max(-1, Math.min(1, along / Math.max(1e-6, dist))));
    if (ang > half) continue;
    best = Math.min(best, dist);
  }
  return best;
}

// ------------------------------------------------------------------ 景区
export class CSite {
  /**
   * @param engine
   * @param def { name, center:[x,z], heading, extent:[hw,hd]（取地坪的范围，局部） }
   * @param out { groups:[], kit, stats }（同一园共享，最后统一按材质合并）
   */
  constructor(engine, def, out) {
    this.engine = engine;
    this.name = def.name;
    this.cx = def.center[0]; this.cz = def.center[1];
    this.heading = def.heading ?? 180;
    this.rotY = headingToRotY(this.heading);
    this.c = Math.cos(this.rotY); this.s = Math.sin(this.rotY);
    this.out = out;
    this.kit = out.kit;
    this.n = 0;
    const ext = def.extent || [40, 40];
    this.extent = ext;
    this.groves = def.groves;
    // 地坪：范围内陆地的最高点（略抬高；铺地向下延伸埋入地形）
    // 取范围内陆地高度的 85% 分位（避开边缘土山的个别高点）
    const hs = [];
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
      const [x, z] = this.w((i / 4) * ext[0], (j / 4) * ext[1]);
      if (waterSDF(x, z) < 1) continue;
      hs.push(heightAt(x, z));
    }
    hs.sort((a, b) => a - b);
    this.y0 = (hs.length ? hs[Math.min(hs.length - 1, Math.floor(hs.length * 0.85))] : 1.2) + 0.08;
    this.view = viewDistance(this.cx, this.cz, Math.hypot(ext[0], ext[1]));
    // 中远景：600 m 内略高的细节；更远一律 far + 低细节
    const q = engine.quality.detail;
    this.lod = 'far';
    this.detail = this.view < 600 ? Math.min(q, 0.55) : this.view < 1300 ? Math.min(q, 0.4) : Math.min(q, 0.3);
    this.hidden = !Number.isFinite(this.view);
  }
  /** 局部 → 世界 [x, z] */
  w(lx, lz) { return [this.cx + lx * this.c + lz * this.s, this.cz - lx * this.s + lz * this.c]; }
  /** 局部朝向 → 世界罗盘角 */
  head(face) { const rel = typeof face === 'number' ? face : FACE[face ?? 'S']; return (((this.heading + rel) % 360) + 360) % 360; }
  rng(tag) { return `cc:${this.name}:${tag}:${this.n++}`; }
  _tri(kind, g) { const T = (this.out.stats.tri ||= {}); T[kind] = (T[kind] || 0) + (g.userData.triangles || 0); }
  get top() { return this.y0 + 0.15; }

  _place(g, lx, lz, face, o = {}) {
    const [x, z] = this.w(lx, lz);
    const y = o.y ?? this.top;
    g.name = o.name || `${this.name}`;
    // 指定代表建筑具备独立精模，切换仍由距离与相机close标记控制。
    if (o.near && this.engine.quality.detail >= .7) g.userData.closeRequested = true;
    ARCH.placeOnSite(this.engine, g, [x, y, z], this.head(face), { slots: !!o.slots });
    if (!o.slots) {
      // 非主要建筑：只发布宫灯挂点里的前两个（避免几百盏远处的灯），不发布匾额/石狮
      const S = g.userData.slots;
      if (S && S.lantern && o.lanterns !== false) {
        g.userData.slots = { lantern: S.lantern.slice(0, 2) };
        ARCH.publishSlots(this.engine, g);
      }
    } else if (o.text) {
      // 主殿匾额写名
      const arr = this.engine.slots.plaque || [];
      for (let i = arr.length - 1; i >= 0 && arr[i].tag === g.name; i--) arr[i].text = o.text;
    }
    g.userData.reconstruction = { spec: o.spec || null, heading: this.head(face), nearCandidate: !!g.userData.closeRequested };
    this.out.groups.push(g);
    this.out.stats.buildings++;
    this._tri(o.kind || g.userData.kind || 'hall', g);
    return g;
  }
  /** 殿堂：spec 直通 ARCH.buildHall；bays 可给 [n, w0] */
  hall(lx, lz, face, spec, o = {}) {
    const s = norm(spec);
    const g = ARCH.buildHall({
      roof: 'juanpeng_xieshan', tiles: 'grey', dougong: 'none', painting: 'suzhi',
      platform: { height: 0.5, material: 'bluestone', steps: 'front' },
      doors: { front: 'mixed', back: 'windows', sides: 'wall' },
      plaque: !!o.slots, ...s, rng: this.rng('hall'), detail: this.detail, lod: this.lod,
    });
    return this._place(g, lx, lz, face, { kind: 'hall', spec: s, ...o });
  }
  tower(lx, lz, face, spec, o = {}) {
    const s = norm(spec);
    const g = ARCH.buildTower({
      storeys: 2, roof: 'xieshan', tiles: 'grey', lower: 'gallery', painting: 'suzhi',
      platform: { height: 0.6, material: 'bluestone', steps: 'front' },
      plaque: !!o.slots, ...s, rng: this.rng('tower'), detail: this.detail, lod: this.lod,
    });
    return this._place(g, lx, lz, face, { kind: 'tower', spec: s, ...o });
  }
  pav(lx, lz, face, spec, o = {}) {
    const g = ARCH.buildPavilion({ shape: 'square', size: 5, tiles: 'grey', finial: 'gold', ...spec, rng: this.rng('pav'), detail: this.detail, lod: this.lod });
    return this._place(g, lx, lz, face, { kind: 'pavilion', spec, ...o, lanterns: false });
  }
  paifang(lx, lz, face, spec = {}, o = {}) {
    // 远景牌楼：ARCH.buildPaifang 不分 LOD（五踩斗拱逐朵生成，每座约 10 万三角形），这里用简化版
    const g = farPaifang({ bays: 3, width: 4.2, sideWidth: 3.2, height: 6.2, tiles: 'yellow', ...spec, rng: this.rng('pf') });
    return this._place(g, lx, lz, face, { ...o, lanterns: false });
  }
  gate(lx, lz, face, spec, o = {}) {
    const g = ARCH.buildGate({ ...spec, rng: this.rng('gate'), detail: this.detail, lod: this.lod });
    return this._place(g, lx, lz, face, { ...o, lanterns: false });
  }
  /** 墙：局部折线；openings 同 ARCH.buildWall */
  wall(pts, style = 'white', o = {}) {
    const y = o.y ?? this.y0 - 0.25;
    const P = pts.map(([lx, lz]) => { const [x, z] = this.w(lx, lz); return [x, y, z]; });
    const g = ARCH.buildWall(P, { style, height: o.height ?? (style === 'red' ? 4.2 : 3.2), detail: Math.min(this.detail, 0.4), openings: o.openings, capTiles: o.capTiles, name: `${this.name}-wall` });
    g.name = `${this.name}-wall`;
    ARCH.footprintTo(this.engine, g);
    this._tri('wall', g);
    this.out.groups.push(g);
    return g;
  }
  /** 游廊：局部折线（地坪 = 院面） */
  corridor(pts, o = {}) {
    const y = o.y ?? this.top;
    const P = pts.map(([lx, lz]) => { const [x, z] = this.w(lx, lz); return [x, y, z]; });
    const g = ARCH.buildCorridor(P, { width: 2.6, height: 2.7, bay: 3.2, tiles: 'grey', painting: 'suzhi', columnColor: 'green', seats: 'both', floorH: 0.3, ...o, rng: this.rng('cor'), detail: this.detail, lod: this.lod });
    g.name = `${this.name}-corridor`;
    ARCH.footprintTo(this.engine, g);
    this._tri('corridor', g);
    this.out.groups.push(g);
    return g;
  }
  /** 铺地院面：局部矩形 [x0,z0,x1,z1]；材质 'paving'（方砖）| 'path' | 'bluestone' | 'marble' */
  court(x0, z0, x1, z1, mat = 'paving', o = {}) {
    const top = o.top ?? this.y0 + 0.1;
    const mb = this.kit.mb(mat);
    mb.push();
    mb.apply(new THREE.Matrix4().makeTranslation(this.cx, 0, this.cz).multiply(new THREE.Matrix4().makeRotationY(this.rotY)));
    box(mb, [Math.min(x0, x1), top - (o.depth ?? 1.4), Math.min(z0, z1)], [Math.max(x0, x1), top, Math.max(z0, z1)], { aux: [0.15, 0.3, 0.2, 0], faces: { bottom: false } });
    mb.pop();
    if (o.fp !== false) {
      const [x, z] = this.w((x0 + x1) / 2, (z0 + z1) / 2);
      this.engine.footprints.addRect(x, z, Math.abs(x1 - x0) / 2, Math.abs(z1 - z0) / 2, this.rotY, 'changchun-court');
    }
  }
  /** 空地（不铺装，只登记占地让植被避开） */
  clear(x0, z0, x1, z1) {
    const [x, z] = this.w((x0 + x1) / 2, (z0 + z1) / 2);
    this.engine.footprints.addRect(x, z, Math.abs(x1 - x0) / 2, Math.abs(z1 - z0) / 2, this.rotY, 'changchun-court');
  }
  slot(kind, lx, lz, extra = {}) {
    const [x, z] = this.w(lx, lz);
    const y = extra.y ?? (kind === 'boat' ? 0 : this.top);
    (this.engine.slots[kind] ||= []).push({ pos: [x, y, z], facing: this.head(extra.face ?? 'S'), size: extra.size ?? 1, tag: extra.tag ?? kind, ...extra, face: undefined });
    this.out.stats.slots++;
  }
  tree(lx, lz, species, size) { this.slot('specimen_tree', lx, lz, { tag: species, species, size, y: undefined }); }
  urn(lx, lz, kind = 'incense', size = 1.8) { this.slot('urn', lx, lz, { kind, tag: kind, size }); }
  lantern(lx, lz) { this.slot('lantern', lx, lz, { kind: 'stone', tag: 'stone_lantern', size: 1 }); }
  rock(lx, lz, size, kind = 'peak') { this.slot('rock', lx, lz, { kind, size, tag: 'rock' }); }

  /**
   * 标准院落：后为正房，两侧厢房相向，前为门（垂花门/门殿/无），四周院墙，院内铺地与对植。
   * o: { x, z（院心）, w, d（院子外包尺寸）, main: hall spec, wings: hall spec|false, gate: 'chuihua'|'hall'|'none',
   *      wall: 'white'|'grey'|'red'|null, trees: [species…], pave: true, mainName, slots }
   */
  courtyard(o) {
    const { x, z, w, d } = o;
    const main = norm({ n: 5, bw: 3.6, depth: 8, ...(o.main || {}) });
    const mHalf = main.bays;
    const mW = spanOf(mHalf);
    const mz = z - d / 2 + main.depth / 2 + 2.2;
    // 院面：'full' 满铺方砖（宫殿、寺院）；默认 'cross' 十字甬路 + 月台，其余为草地（只登记占地，让随机植被避开）
    const gz0 = z + d / 2;
    if (o.pave === 'full') this.court(x - w / 2 + 0.6, z - d / 2 + 0.6, x + w / 2 - 0.6, z + d / 2 - 0.6, 'paving');
    else {
      this.clear(x - w / 2 + 0.6, z - d / 2 + 0.6, x + w / 2 - 0.6, z + d / 2 - 0.6);
      const fz = mz + main.depth / 2;
      this.court(x - mW * 0.32, fz - 0.5, x + mW * 0.32, fz + 3.2, 'paving', { fp: false });
      this.court(x - 1.3, fz + 3.2, x + 1.3, gz0 - 0.4, 'path', { fp: false });
      if (o.wings !== false) {
        const wzc = (fz + gz0) / 2 + 0.5;
        // Keep a single top surface at the crossing. Overlapping coplanar boxes
        // produced black intersections in the V13.34 Studio renders.
        this.court(x - w / 2 + 6, wzc - 1.1, x - 1.3, wzc + 1.1, 'path', { fp: false });
        this.court(x + 1.3, wzc - 1.1, x + w / 2 - 6, wzc + 1.1, 'path', { fp: false });
      }
    }
    if (main.tower) this.tower(x, mz, 'S', { ...main, bays: mHalf, tower: undefined }, { slots: !!o.slots, text: o.mainName, name: o.mainName || this.name });
    else this.hall(x, mz, 'S', { ...main, bays: mHalf }, { slots: !!o.slots, text: o.mainName, name: o.mainName || this.name });
    if (o.wings !== false) {
      const wg = norm({ n: 3, bw: 3.3, depth: 6, ...(o.wings || {}) });
      const wx = w / 2 - wg.depth / 2 - 1.6;
      const wzc = (mz + main.depth / 2 + z + d / 2) / 2 + 0.5;
      this.hall(x - wx, wzc, 'E', wg);
      this.hall(x + wx, wzc, 'W', wg);
    }
    const gz = z + d / 2;
    if (o.wall !== null && o.wall !== undefined) {
      const hw = w / 2, gw = o.gate === 'hall' ? 8 : 2.2;
      const pts1 = [[x - gw, gz], [x - hw, gz], [x - hw, z - d / 2], [x + hw, z - d / 2], [x + hw, gz], [x + gw, gz]];
      this.wall(pts1, o.wall, o.wallOpts);
    }
    if (o.gate === 'chuihua') this.gate(x, gz, 'S', { type: 'chuihua', width: 3.2, depth: 2.6, height: 3.0, tiles: 'grey' });
    else if (o.gate === 'hall') this.hall(x, gz, 'S', { n: 3, bw: 4.0, depth: 6, doors: { front: 'gatemid', back: 'open', sides: 'wall' }, platform: { height: 0.6, material: 'bluestone', steps: 'both' }, ...(o.gateSpec || {}) });
    // 院内对植 + 甬路
    const tr = o.trees || ['pine', 'pine'];
    const ty = (mz + main.depth / 2 + gz) / 2;
    const fz2 = mz + main.depth / 2 + 3.5;
    for (let i = 0; i < tr.length; i++) {
      const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
      // 四象限：前排靠门、后排靠正房月台两侧
      const tz = tr.length > 2 ? (row ? fz2 + 2.5 : gz0 - 4.5) : ty;
      this.tree(x + side * Math.min(w * 0.24, mW * 0.32 + 2.5), tz, tr[i], tr[i] === 'pine' ? 10 : 8.5);
    }
    return { mz, mW, gz };
  }
}

/**
 * 从岛内点 a 沿方向 dir（罗盘角）走，找第一段水面：返回 [入水点, 上岸点, 长度] 或 null
 */
export function crossing(a, bearing, maxL = 260) {
  const r = (bearing * Math.PI) / 180, dx = Math.sin(r), dz = -Math.cos(r);
  let inW = false, p0 = null;
  for (let t = 0; t < maxL; t += 1) {
    const x = a[0] + dx * t, z = a[1] + dz * t;
    const w = waterSDF(x, z) < 0;
    if (!inW && w) { inW = true; p0 = [x - dx * 3, z - dz * 3]; }
    if (inW && !w) { const p1 = [x + dx * 3, z + dz * 3]; return [p0, p1, Math.hypot(p1[0] - p0[0], p1[1] - p0[1])]; }
  }
  return null;
}

/**
 * 长桥（第 4 轮，含经堂长桥）：不再是一道平直石桥——在桥心处折一个小角（bend 米），桥心加宽平台 + 重檐方亭；
 * 南段石平桥，北段先平桥、近岛一端起三孔汉白玉拱桥（桥面拱起），远看有起伏、有转折。
 */
export function longBridge(engine, out, p0, p1, o = {}) {
  const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const dx = (p1[0] - p0[0]) / L, dz = (p1[1] - p0[1]) / L;
  const bend = o.bend ?? Math.min(9, L * 0.07);
  const m = [(p0[0] + p1[0]) / 2 - dz * bend, (p0[1] + p1[1]) / 2 + dx * bend];
  const base = { width: o.width ?? 5, detail: o.detail, deckY: 0.15 };
  bridgeBetween(engine, out, p0, m, { ...base, type: 'flat', name: (o.name || '长桥') + '南段' });
  const Lb = Math.hypot(p1[0] - m[0], p1[1] - m[1]);
  const archL = Math.min(40, Math.max(26, L * 0.28));
  const ub = [(p1[0] - m[0]) / Lb, (p1[1] - m[1]) / Lb];
  const q = [p1[0] - ub[0] * archL, p1[1] - ub[1] * archL];
  bridgeBetween(engine, out, [m[0] + ub[0] * 4, m[1] + ub[1] * 4], q, { ...base, type: 'flat', name: (o.name || '长桥') + '北段' });
  bridgeBetween(engine, out, q, p1, { ...base, type: 'arch3', width: (o.width ?? 5) * 0.9, material: 'marble', name: (o.name || '长桥') + '拱桥' });
  // 桥心平台 + 重檐方亭（朝向取两段的平均方向）
  const angA = Math.atan2(-(m[1] - p0[1]), m[0] - p0[0]), angB = Math.atan2(-(p1[1] - m[1]), p1[0] - m[0]);
  const ang = (angA + angB) / 2;
  const y = Math.max(heightAt(...p0), heightAt(...p1), 1.2), dy = y + 0.15;
  const st = out.kit.mb('bluestone');
  st.push(); st.apply(new THREE.Matrix4().makeTranslation(m[0], 0, m[1]).multiply(new THREE.Matrix4().makeRotationY(ang)));
  box(st, [-6, -2.6, -6], [6, dy, 6], { aux: [0.2, 0.5, 0.5, 0], faces: { bottom: false } });
  st.pop();
  const det = o.detail ?? 0.4;
  const pv = ARCH.buildPavilion({ shape: 'square', size: 6.2, tiers: 2, columnHeight: 3.6, tiles: o.pavTiles || { field: 'green', edge: 'yellow' }, painting: 'xuanzi', platform: { height: 0.15, material: 'bluestone', steps: 0 }, finial: 'gold', rng: 'cc-longbridge-pav', detail: det, lod: 'far' });
  pv.position.set(m[0], dy, m[1]); pv.rotation.y = ang; pv.name = (o.name || '长桥') + '亭'; pv.updateMatrixWorld(true);
  out.groups.push(pv);
  const T = (out.stats.tri ||= {}); T.pavilion = (T.pavilion || 0) + (pv.userData.triangles || 0);
  return pv;
}

/** 在世界坐标两点之间架桥：短 → 单孔拱桥，中 → 三孔拱桥，长 → 平桥（石墩） */
export function bridgeBetween(engine, out, p0, p1, o = {}) {
  const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const y = Math.max(heightAt(...p0), heightAt(...p1), 1.2);
  const det = o.detail ?? 0.4;
  let g;
  if (o.type === 'zigzag') {
    // 曲桥：局部 x 沿桥轴，折点左右摆动
    const n = Math.max(2, Math.round(L / 14));
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push([-L / 2 + (i / n) * L, i === 0 || i === n ? 0 : (i % 2 ? 1 : -1) * Math.min(5, L * 0.06)]);
    if (o.straightEnds) {
      pts.splice(1,0,[-L/2+3,0]);
      pts.splice(-1,0,[L/2-3,0]);
    }
    g = ARCH.buildBridge({ type: 'zigzag', points: pts, width: o.width ?? 2.4, deckY: -0.25, rail: o.rail ?? 'wood', railPattern: 'wan', material: 'bluestone', detail: det, lod: 'far', waterY: -y });
  } else if (L < 26) g = ARCH.buildBridge({ type: 'arch1', span: L, width: o.width ?? 4, material: o.material ?? 'marble', detail: Math.min(det, 0.3), lod: 'far', waterY: -y });
  else if (o.type === 'arch3' || (L < 46 && o.type !== 'flat')) g = ARCH.buildBridge({ type: 'arch3', span: L, width: o.width ?? 4.5, material: o.material ?? 'marble', detail: Math.min(det, 0.3), lod: 'far', waterY: -y });
  else g = ARCH.buildBridge({ type: 'flat', span: L, width: o.width ?? 4.5, deckY: o.deckY ?? 0.15, material: o.material ?? 'bluestone', detail: det, waterY: -y });
  g.position.set((p0[0] + p1[0]) / 2, y, (p0[1] + p1[1]) / 2);
  g.rotation.y = Math.atan2(-(p1[1] - p0[1]), p1[0] - p0[0]);
  g.name = o.name || 'cc-bridge';
  g.updateMatrixWorld(true);
  ARCH.footprintTo(engine, g);
  out.groups.push(g);
  out.stats.bridges++;
  const T = (out.stats.tri ||= {}); T.bridge = (T.bridge || 0) + (g.userData.triangles || 0);
  (out.stats.bridgeList ||= []).push(`${o.type || (L < 26 ? 'arch1' : L < 46 ? 'arch3' : 'flat')} ${Math.round(L)}m ${Math.round((g.userData.triangles || 0) / 1e3)}k`);
  // 亭桥：长桥正中加方亭与加宽的桥心平台
  if (o.pavilion && L > 40) {
    const mx = (p0[0] + p1[0]) / 2, mz = (p0[1] + p1[1]) / 2, ang = g.rotation.y;
    const dy = y + (o.deckY ?? 0.15);
    const st = out.kit.mb('bluestone');
    st.push(); st.apply(new THREE.Matrix4().makeTranslation(mx, 0, mz).multiply(new THREE.Matrix4().makeRotationY(ang)));
    box(st, [-5, -2.6, -5], [5, dy, 5], { aux: [0.2, 0.5, 0.5, 0], faces: { bottom: false } });
    st.pop();
    const pv = ARCH.buildPavilion({ shape: 'square', size: 5.6, tiers: 2, columnHeight: 3.4, tiles: o.pavTiles || { field: 'green', edge: 'yellow' }, painting: 'xuanzi', platform: { height: 0.15, material: 'bluestone', steps: 0 }, finial: 'gold', rng: 'cc-bridge-pav', detail: det, lod: 'far' });
    pv.position.set(mx, dy, mz); pv.rotation.y = ang; pv.name = (o.name || 'cc-bridge') + '亭'; pv.updateMatrixWorld(true);
    out.groups.push(pv);
    T.pavilion = (T.pavilion || 0) + (pv.userData.triangles || 0);
  }
  return g;
}

/**
 * 远景牌楼（三间四柱三楼）：朱红柱 + 夹杆石 + 额枋（青绿）+ 斗栱层（色带）+ 匾 + 三座庑殿顶（arch-cn buildRoof，lod far）。
 * 局部：正面 +z，原点在地面中心。约 3–5 千三角形。
 */
export function farPaifang(o = {}) {
  const rng = asRng(o.rng, 'paifang');
  const kit = new ARCH.Kit('paifang', { tileKey: tileKeyOf(o.tiles || 'yellow') });
  const bw = o.width ?? 4.2, sw = o.sideWidth ?? 3.2, H = o.height ?? 5.5, r = 0.26;
  const xs = o.bays === 1 ? [-bw / 2, bw / 2] : [-bw / 2 - sw, -bw / 2, bw / 2, bw / 2 + sw];
  for (const x of xs) {
    box(kit.mb('red'), [x - r, 0, -r], [x + r, H + 0.4, r], { aux: [0.05, 0.4, 0.3, 0] });
    box(kit.mb('bluestone'), [x - r * 1.9, 0, -r * 1.9], [x + r * 1.9, 1.6, r * 1.9], { aux: [0.1, 0.8, 0.3, 3.04] });
  }
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1];
    const main = xs.length === 2 || i === 1;
    const top = main ? H + 0.9 : H;
    box(kit.mb('green'), [a + r, top - 1.5, -0.2], [b - r, top - 1.05, 0.2], { aux: [0.1, 0.3, 0.2, 0] });
    box(kit.mb('blue'), [a + r, top - 1.05, -0.08], [b - r, top - 0.75, 0.08], { aux: [0.1, 0.3, 0.2, 0] });
    box(kit.mb('green'), [a + r, top - 0.75, -0.21], [b - r, top - 0.2, 0.21], { aux: [0.1, 0.3, 0.2, 0] });
    if (main) box(kit.mb('gold'), [-(b - a) * 0.22, top - 1.0, 0.21], [(b - a) * 0.22, top - 0.25, 0.27], { aux: [0, 0.2, 0, 0] });
    // 斗栱层：外挑的色带（远看为檐下的一道深影）
    const yD = top - 0.2;
    box(kit.mb('blue'), [a - 0.1, yD, -0.3], [b + 0.1, yD + 0.15, 0.3], { aux: [0.1, 0.3, 0.2, 0] });
    box(kit.mb('green'), [a - 0.05, yD + 0.15, -0.62], [b + 0.05, yD + 0.75, 0.62], { aux: [0.5, 0.2, 0.1, 0] });
    const ovh = 0.55, hx = (b - a) / 2 + ovh + 0.2, hz = 0.5 + 0.45 + ovh;
    const k0 = 0.45, k1 = 1.1, p = 1.6, T = 0.14;
    const prof = (d) => { const t = Math.min(1.2, Math.max(0, d / hz)); return d * (k0 + (k1 - k0) * Math.pow(t, p) / (p + 1)); };
    const yEave = yD + 0.75 + T - prof(ovh);
    const sub = new ARCH.Kit('lou', { tileKey: kit.tileKey });
    const spec = typeof o.tiles === 'object' ? o.tiles : null;
    ARCH.buildRoof(sub, { type: 'wudian', hx, hz, yEave, k0, k1, p, lift: 0.35, out: 0.3, liftLen: 1.2, tileSp: 0.18, tileR: 0.055, ridgeH: 0.45, beasts: 0, edgeW: (spec && spec.edge !== spec.field) || o.tiles === 'yellow_green_edge' ? 0.5 : 0, soffit: hz, thick: T, detail: 0.3, lod: 'far', rng });
    kit.absorb(sub, new THREE.Matrix4().makeTranslation((a + b) / 2, 0, 0));
  }
  const g = kit.finalize();
  const W = xs[xs.length - 1] - xs[0];
  g.userData.footprint = { hw: W / 2 + 1.2, hd: 2.3 };
  g.userData.kind = 'paifang';
  g.userData.height = H + 3.5;
  return g;
}

/**
 * 景区周边成团的林木（挂点 specimen_tree）：在景区外缘一圈取若干树团，每团 3–7 株，避开建筑占地与水面。
 * 让湖岛与院落外围"松柳成团、屋顶从树间露出"，不依赖随机林带的疏密。
 */
export function plantGroves(engine, S, o = {}) {
  const R = engine.rng('cc-grove-' + S.name);
  const ext = o.extent || [40, 40];
  const nc = o.clusters ?? Math.round((ext[0] + ext[1]) / 10);
  const F = engine.footprints;
  let n = 0;
  for (let c = 0; c < nc; c++) {
    const a = R.range(0, Math.PI * 2);
    const rr = R.range(0.75, 1.0) + R.range(0, (o.ring ?? 22) / Math.max(ext[0], ext[1]));
    const cxl = Math.cos(a) * ext[0] * rr, czl = Math.sin(a) * ext[1] * rr;
    const k = R.int(3, 7);
    for (let i = 0; i < k; i++) {
      const lx = cxl + R.range(-9, 9), lz = czl + R.range(-9, 9);
      const [x, z] = S.w(lx, lz);
      const w = waterSDF(x, z);
      if (w < 3.5 || !F.isFree(x, z, 3.5)) continue;
      const sp = w < 14 ? (R.chance(0.75) ? 'willow' : 'huai') : ['pine', 'pine', 'huai', 'elm', 'bai', 'wutong', 'huai', 'pine'][R.int(0, 7)];
      (engine.slots.specimen_tree ||= []).push({ pos: [x, heightAt(x, z), z], facing: 0, size: R.range(9, 13.5), tag: sp, species: sp });
      F.addCircle(x, z, 2.5, 'changchun-grove');
      n++;
    }
  }
  return n;
}
