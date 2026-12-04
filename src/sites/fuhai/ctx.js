// 场地上下文：建筑放置（局部→世界）、占地登记、挂点、地表高度登记（surfaceAt）。
import { hall, gallery } from './hall.js';
import { balustrade } from './masonry.js';
import { pointInPoly } from './masonry.js';
import { heightAt } from '../../world/heightfield.js';
import { boxC } from './geom.js';
import { SHOTS, CLOSE_SHOTS } from '../../world/shots.js';

/**
 * 近景版 detail 系数（第 5 轮）：按到定稿机位的最近距离 d（m）——d ≤ 150 为 1，之后每 100 m 降 0.2，
 * 下限 0.65（保持 ≥ 0.6：arch-cn 在 0.6 / 0.55 以下才把石栏杆、木栏杆换成中景简化版）。
 * URL 参数 fhDetD=0 关闭（近景测试视角用）。
 */
export function detailByDistance(engine, p) {
  if (engine.params?.get?.('fhDetD') === '0') return 1;
  // 第 7 轮：近景镜头（CLOSE_SHOTS，人眼高度）CLOSE_DET_R 以内的建筑一律满档。只取近处：近景机位看得清的只有前景、
  // 中景这一圈；放宽到 150 m 会把镜头 4、5 也看得到的建筑整片抬档，镜头 1–11 的像素和三角形就变了。
  // 镜头 16 码头前的宫门、两侧配房离机位 22–33 m，按定稿机位本来就是 0.99–1，这里实际上不改变它们。
  for (const s of CLOSE_SHOTS) if (Math.hypot(s.pos[0] - p[0], s.pos[1] - (p[1] ?? 0), s.pos[2] - p[2]) < CLOSE_DET_R) return 1;
  let d = Infinity;
  for (const s of SHOTS) d = Math.min(d, Math.hypot(s.pos[0] - p[0], s.pos[1] - (p[1] ?? 0), s.pos[2] - p[2]));
  return Math.max(0.65, Math.min(1, 1 - (d - 150) / 500));
}
const CLOSE_DET_R = 30;

export class Site {
  /**
   * @param engine
   * @param kit     Kit
   * @param origin  [x, z] 世界坐标原点；rot 绕 Y 的旋转（局部 +z → 世界方向）
   */
  constructor(engine, kit, origin, rot = 0, name = '') {
    this.engine = engine; this.kit = kit; this.o = origin; this.rot = rot; this.name = name;
    this.c = Math.cos(rot); this.s = Math.sin(rot);
    this.seg = engine.quality.detail >= 1 ? 1.6 : 1.1;
    this.surfaces = []; // { poly(world), y, fn?(x, z) 抬高量 }
    this.arch = engine.registry.fuhaiArch || null; // arch-cn 适配模块（./arch.js），null = 用临时生成器
    this.groups = [];   // arch-cn 建筑 Group（放置后，最终按材质合并）：近景版（有远景版时只在近处显示）
    this.farGroups = []; // 远景版（lod 'far'、detail 减半；第 3 轮：鸟瞰等远机位切换，省三角形）
    this.lod = 'near';
    this.marble = true; // 台明用汉白玉
    this.count = 0;
  }
  archCtx() {
    return { rng: this.engine.rng(`${this.name}-${this.count++}`), detail: this.engine.quality.detail * (this.lod === 'far' ? 0.6 : 1), lod: this.lod, marble: this.marble };
  }
  /**
   * 放一个 arch-cn 构件并登记：make(ctx) 返回未放置的 Group。近景版登记占地与挂点；
   * 本场地为近景 LOD 且开启远景版（registry.fuhaiFarLOD）时，再生成一份远景版（不登记），合并时分开。
   * 返回近景版 Group。
   */
  archAdd(make, pos, heading, ctx = this.archCtx(), at = null) {
    const A = this.arch;
    const d0 = ctx.detail;
    // 第 5 轮：近景版按到各定稿机位的最近距离降 detail（瓦垄截面、沿坡分段、脊兽精度），主通道与阴影一起省；
    // 4K 下 250 m 处 1 px ≈ 0.08 m，筒瓦截面段数看不出。远景版仍按原 detail 减半。
    if (ctx.lod === 'near' && this.engine.registry.fuhaiFarLOD) {
      const p = at || (Math.abs(pos[0]) + Math.abs(pos[2]) > 1 ? pos : null);
      if (p) ctx = { ...ctx, detail: d0 * detailByDistance(this.engine, p) };
    }
    const g = make(ctx);
    A.ARCH.placeOnSite(this.engine, g, pos, heading);
    this.groups.push(g);
    if (ctx.lod === 'near' && this.engine.registry.fuhaiFarLOD) {
      const f = make({ ...ctx, rng: this.engine.rng(`${this.name}-far-${this.count++}`), lod: 'far', detail: d0 * 0.5 });
      A.ARCH.placeOnSite(this.engine, f, pos, heading, { footprint: false, slots: false });
      this.farGroups.push(f);
      g.userData.fhTwin = f; // 第 4 轮：按空间格子合并时近 / 远两版落在同一格
    } else g.userData.fhBoth = true;
    return g;
  }
  /** 局部 (x, z) → 世界 [X, Z] */
  w(x, z) { return [this.o[0] + x * this.c + z * this.s, this.o[1] - x * this.s + z * this.c]; }
  wp(pts) { return pts.map(([x, z]) => this.w(x, z)); }
  /** 局部朝向（罗盘角，180 = 局部 +z）→ 世界 rotY */
  rotOf(headingLocal = 180) { return Math.PI - (headingLocal * Math.PI) / 180 + this.rot; }
  slot(kind, x, y, z, o = {}) {
    const S = this.engine.slots;
    const [X, Z] = this.w(x, z);
    (S[kind] ||= []).push({ pos: [X, y, Z], tag: o.tag ?? kind, site: this.name, ...o });
  }
  /** 铺地上的孤植树：汉白玉树池（方形池沿）+ 挂点（ref5 中台院内树木皆有白石树池） */
  courtTree(x, y, z, species, size, o = {}) {
    const r = o.pit ?? (species === 'peach' ? 1.0 : 1.3);
    const [X, Z] = this.w(x, z);
    const mb = this.kit.b('marble');
    const h = 0.32, t = 0.24, aux = [0.1, 0.5, 0.3, 0];
    mb.push(); mb.translate(X, y, Z); mb.rotateY(this.rot);
    boxC(mb, 0, h / 2, r - t / 2, 2 * r, h, t, 0.03, aux);
    boxC(mb, 0, h / 2, -r + t / 2, 2 * r, h, t, 0.03, aux);
    boxC(mb, r - t / 2, h / 2, 0, t, h, 2 * r - 2 * t, 0.03, aux);
    boxC(mb, -r + t / 2, h / 2, 0, t, h, 2 * r - 2 * t, 0.03, aux);
    mb.pop();
    this.fpRect(x, z, r, r, 0, 'fuhai-treepit');
    this.slot('specimen_tree', x, y, z, { tag: o.tag ?? species, species, size, ...(o.alt ? { alt: o.alt } : {}) });
  }
  fpRect(x, z, hw, hd, rotLocal = 0, tag = 'fuhai') {
    const [X, Z] = this.w(x, z);
    this.engine.footprints.addRect(X, Z, hw, hd, rotLocal + this.rot, tag);
  }
  fpPoly(polyLocal, tag = 'fuhai', cell = 4) {
    // 以若干小矩形近似覆盖多边形
    const P = polyLocal;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let x = x0 + cell / 2; x < x1; x += cell) for (let z = z0 + cell / 2; z < z1; z += cell) {
      if (pointInPoly(x, z, P)) this.fpRect(x, z, cell / 2, cell / 2, 0, tag);
    }
  }
  surface(polyLocal, y) { this.surfaces.push({ poly: this.wp(polyLocal), y }); }
  /** 局部坐标下的地形高度 */
  hAt(x, z) { const [X, Z] = this.w(x, z); return heightAt(X, Z); }

  /**
   * 放一座建筑。x,z 局部；y 地面（台明底）高度；heading 局部罗盘（默认 180 朝局部 +z）
   * 自动：占地、匾额挂点（明间檐下）、灯笼挂点（台阶两侧）
   */
  hall(x, y, z, heading, spec) {
    if (this.arch && !spec.temp) return this.archHall(x, y, z, heading, spec);
    const rotY = this.rotOf(heading);
    const [X, Z] = this.w(x, z);
    this.kit.pushAll(X, y, Z, rotY);
    const res = hall(this.kit, { seg: this.seg, ...spec });
    this.kit.popAll();
    const pe = spec.plinthOut ?? 1.2;
    const oh = spec.overhang ?? 1.5;
    this.engine.footprints.addRect(X, Z, spec.w / 2 + pe + oh * 0.5, spec.d / 2 + pe + oh * 0.5, rotY, 'fuhai-building');
    const plinth = spec.plinth ?? 0.6;
    const colH = spec.colH ?? Math.min(4.6, Math.max(2.8, (spec.w / spec.bays) * 0.85));
    const fwd = [Math.sin(rotY), Math.cos(rotY)];
    const side = [Math.cos(rotY), -Math.sin(rotY)];
    if (spec.plaque !== false && spec.bays >= 3) {
      const d = spec.d / 2 + 0.25;
      const S = this.engine.slots;
      (S.plaque ||= []).push({ pos: [X + fwd[0] * d, y + plinth + colH + 0.35, Z + fwd[1] * d], facing: (heading + this.rot * -180 / Math.PI + 360) % 360, size: Math.min(3, spec.w / spec.bays * 0.55), tag: 'plaque', site: this.name, name: spec.name || plaqueName(this.name, this.plaques = (this.plaques ?? 0) + 1) });
    }
    if (spec.lanterns) {
      const d = spec.d / 2 + pe + 2.6;
      const S = this.engine.slots;
      for (const sx of [-1, 1]) {
        const off = Math.min(spec.w * 0.3, 4.2) * sx;
        (S.lantern ||= []).push({ pos: [X + fwd[0] * d + side[0] * off, y, Z + fwd[1] * d + side[1] * off], facing: 0, size: 1.6, tag: 'lantern', kind: 'stone', site: this.name });
      }
    }
    return res;
  }
  /** 以世界坐标放建筑（其余同 hall） */
  hallWorld(X, y, Z, heading, spec) {
    const dx = X - this.o[0], dz = Z - this.o[1];
    return this.hall(dx * this.c - dz * this.s, y, dx * this.s + dz * this.c, heading, spec);
  }
  /** arch-cn 建筑：生成、放置（登记占地与挂点）、收集待合并 */
  archHall(x, y, z, heading, spec) {
    const A = this.arch;
    const [X, Z] = this.w(x, z);
    const plinthDepth = spec.plinthDepth ?? 0;
    // 深基础（坡地/岸边）：用自家虎皮石基座垫起，arch 建筑从基座顶开始
    if (plinthDepth > 0.45) {
      const hw = spec.w / 2 + 1.6, hd = spec.d / 2 + 1.6;
      const rotY = this.rotOf(heading);
      this.kit.pushAll(X, y, Z, rotY);
      hall(this.kit, { ...spec, temp: true, onlyFoundation: true, foundation: [hw, hd, plinthDepth] });
      this.kit.popAll();
    }
    const worldHeading = (heading - (this.rot * 180) / Math.PI + 720) % 360;
    let upperY = null, upperSize = null;
    const group = this.archAdd((ctx) => { const r = A.archBuilding(spec, ctx); upperY ??= r.upperY; upperSize ??= r.upperSize; return r.group; }, [X, y, Z], worldHeading);
    // 匾额挂点补字（props 按 text/name 写匾）：有名的用本名，其余按景区确定性地取题名
    // （placeOnSite 已把挂点发布到 engine.slots；这里改的是同一批对象之外的副本，所以在发布后的末尾几项上补）
    const pl = group.userData.slots?.plaque;
    if (pl && pl.length) {
      const t = spec.name || plaqueName(this.name, this.plaques = (this.plaques ?? 0) + 1);
      const arr = this.engine.slots.plaque || [];
      for (let i = arr.length - pl.length; i < arr.length; i++) if (i >= 0 && !arr[i].text) { arr[i].text = t; arr[i].name = t; arr[i].building = t; }
    }
    if (spec.lanterns) {
      // 石灯：踏跺前两侧
      const rotY = group.rotation.y, fwd = [Math.sin(rotY), Math.cos(rotY)], side = [Math.cos(rotY), -Math.sin(rotY)];
      const fp = group.userData.footprint || {};
      const d = (fp.hd ?? spec.d / 2 + 1.2) + 2.4;
      for (const sx of [-1, 1]) {
        const off = Math.min(spec.w * 0.3, 4.2) * sx;
        (this.engine.slots.lantern ||= []).push({ pos: [X + fwd[0] * d + side[0] * off, y, Z + fwd[1] * d + side[1] * off], facing: worldHeading, size: 1.6, tag: 'lantern', kind: 'stone', site: this.name });
      }
    }
    if (upperY) {
      // 平座红木栏杆（上层四周）
      const [w2, d2] = upperSize;
      const hw = w2 / 2 + 1.0, hd = d2 / 2 + 1.0;
      const rot = group.rotation.y, c = Math.cos(rot), s = Math.sin(rot);
      const P = [[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]].map(([lx, lz]) => [X + lx * c + lz * s, Z - lx * s + lz * c]);
      balustrade(this.kit, P, y + upperY, { closed: true, wood: true, h: 0.95 });
    }
    return { height: group.userData.height };
  }
  gallery(a, b, y, o = {}) {
    if (this.arch && !o.temp && (o.stories ?? 1) === 1) {
      const A = this.w(a[0], a[1]), B = this.w(b[0], b[1]);
      this.archAdd((ctx) => this.arch.archCorridor([[A[0], y, A[1]], [B[0], y, B[1]]], { d: o.d ?? 2.6, colH: o.colH ?? 2.7, tile: o.tile, trim: o.trim, plinth: o.plinth ?? 0.35 }, ctx), [0, 0, 0], 180, undefined, [(A[0] + B[0]) / 2, y, (A[1] + B[1]) / 2]);
      return {};
    }
    if (this.arch && !o.temp) {
      // 两层楼廊：按两层楼阁处理（沿 a→b 的长条建筑）
      const L2 = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(3, Math.round(L2 / 3.2)) | 1;
      // 正面取垂直于 a→b、且最接近 o.facing（默认 180 = 局部 +z）的方向
      const dir = (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI;
      const want = o.facing ?? 180;
      const cands = [(dir + 90 + 720) % 360, (dir - 90 + 720) % 360];
      const dAng = (h) => Math.abs(((h - want + 540) % 360) - 180);
      const hdg = dAng(cands[0]) <= dAng(cands[1]) ? cands[0] : cands[1];
      return this.archHall((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, hdg, { w: L2, d: o.d ?? 4, bays: n, stories: 2, roof: 'juanpeng', tile: o.tile, trim: o.trim, plinth: o.plinth ?? 0.35, colH: o.colH ?? 3.1, front: 'lattice', back: 'window', side: 'wall', steps: false, plaque: false, setback: 0.1 });
    }
    const A = this.w(a[0], a[1]), B = this.w(b[0], b[1]);
    const r = gallery(this.kit, A, B, y, { seg: this.seg, ...o });
    this.engine.footprints.addPath([A, B], (o.d ?? 2.6) / 2 + 1, 'fuhai-gallery');
    return r;
  }
}

// 福海各景区的匾额题名池（未单独命名的建筑按顺序取用；取自乾隆题咏常用词，确定性）
const PLAQUE_POOL = {
  '方壶胜境': ['锦绣乾坤', '迎薰', '凝祥', '集瑞', '天宇空明', '涵清', '紫霞', '披香', '澄景', '延禧', '翠照'],
  '方壶胜境东院': ['宜春', '养素', '绿荫', '含韵', '延爽'],
  '蓬岛瑶台': ['镜中阁', '神洲三岛', '日日平安报好音', '随安室', '自得', '清晖'],
  '北岛玉宇': ['北岛玉宇'],
  '瀛海仙山': ['瀛海仙山'],
};
const PLAQUE_ANY = ['澄怀', '映水', '清旷', '韵松', '怡情', '晴碧', '纳翠', '静观', '鉴远', '含晖', '延青', '畅观'];
function plaqueName(site, k) {
  const pool = PLAQUE_POOL[site];
  if (pool && k <= pool.length) return pool[k - 1];
  const base = (pool ? pool.length : 0);
  let h = 0; for (const ch of site) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PLAQUE_ANY[(h + k - base) % PLAQUE_ANY.length];
}

/** 多个 Site 的地表登记合并为查询函数 */
export function makeSurfaceAt(sites) {
  const all = sites.flatMap((s) => s.surfaces);
  const bb = all.map(({ poly }) => {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const [x, z] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    return [x0, z0, x1, z1];
  });
  return (x, z) => {
    let best = null;
    for (let i = 0; i < all.length; i++) {
      const b = bb[i];
      if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      if (!pointInPoly(x, z, all[i].poly)) continue;
      // 第 6 轮补做：带微地形的面（柳园、东小岛）登记 fn(x, z) 抬高量
      const y = all[i].y + (all[i].fn ? all[i].fn(x, z) : 0);
      if (best === null || y > best) best = y;
    }
    return best;
  };
}
