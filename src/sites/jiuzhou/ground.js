// 九州景区的院落地面与小品（arch-cn 材质族）：海墁方砖、条石甬路（中心条石 + 两侧条砖 + 牙子石）、
// 散水、树池、卵石花街、影壁（须弥座 + 砖心盒子 + 瓦帽）、旗杆夹杆石、栏杆（红色镂空木栏杆、望柱石栏）、
// 驳岸石池壁。几何全部写进一个 arch-cn Kit（局部 = 景区坐标，+Z 为景区正面），最后由 Site 放置并按材质合并。
// 铺地图案：brick.js 的 paving/path 变体在 aux.w = 1 时按 uv（米，景区局部坐标）对齐，所以任意朝向的院子砖缝都正。
// 归属：jiuzhou。
import * as THREE from 'three';
import * as ARCH from '../../arch-cn/index.js';
import { box, cylinder, lathe, extrudeXY, beamBetween } from '../../arch-cn/geom.js';

const PI = Math.PI;
const AUX_PAVE = (dirt = 0) => [dirt, 0.2, 0.1, 1];
const AUX_STONE = [0.06, 0.7, 0.3, 0];
const beamBetweenY = (mb, a, b, w, h, aux) => beamBetween(mb, a, b, w, h, { aux });

/** 四边形，按期望朝向 want 自动选择绕序 */
function quadN(mb, a, b, c, d, want, aux = AUX_STONE) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] >= 0) mb.quad(a, b, c, d, null, aux); else mb.quad(d, c, b, a, null, aux);
}

export class Ground {
  /** @param {{name:string, engine:any, det:number}} S 景区（Site） */
  constructor(S) {
    this.S = S;
    this.kit = new ARCH.Kit('jzg:' + S.name);
    this.rng = S.engine.rng('jzg:' + S.name);
    this.det = S.det;
  }
  r() { return this.rng.next(); }
  /**
   * r6 补：做旧。执行 fn 期间写入材质键 key 的新顶点，aux.x（凹陷度 / 积尘）统一加 add（上限 0.9）。
   * 汉白玉、青白石、条砖着色器都按 aux.x 压暗并偏灰，不需要新材质。
   */
  aged(key, add, fn) {
    const b = this.kit.mb(key), n0 = b.count;
    fn();
    const A = b.A.a;
    for (let i = n0; i < b.count; i++) A[i * 4] = Math.min(0.9, A[i * 4] + add);
  }
  /** 在局部 (x, y, z) 处、旋转 a（弧度，绕 Y）下写入：fn(mb 取用函数) */
  at(x, y, z, a, fn) {
    const m = new THREE.Matrix4().makeRotationY(a).setPosition(x, y, z);
    const used = new Set();
    const mb = (k) => { const b = this.kit.mb(k); if (!used.has(k)) { used.add(k); b.push(); b.apply(m); } return b; };
    fn(mb);
    for (const k of used) this.kit.mb(k).pop();
  }

  // ------------------------------------------------------------------ 海墁
  /**
   * 海墁铺地：矩形 (x, z, hx, hz)，顶面 y；kind: 'paving' 方砖 | 'path' 条砖 | 'pebble' 卵石。
   * 网格 ~3 m，顶点 aux.x 在靠边处加深（墙根积尘），并有随机斑驳；四边牙子石 + 向下的裙边吸收地形起伏。
   */
  court(x, z, hx, hz, { y = 0.05, kind = 'paving', curb = true, skirt = 0.45, dirt = 0.22, rot = 0, cell = 3, wear = null, dirtMax = 0.5 } = {}) {
    this.at(x, 0, z, rot, (mb) => {
      const p = mb(kind);
      // r6：cell 可调细（顶点 aux 斑驳的尺度）；wear(lx, lz) 返回额外积尘量（局部坐标，相对院子中心）
      const nx = Math.max(1, Math.round((2 * hx) / cell)), nz = Math.max(1, Math.round((2 * hz) / cell));
      const base = p.count;
      const blot = [];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) blot.push(this.r());
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const lx = -hx + (2 * hx * i) / nx, lz = -hz + (2 * hz * j) / nz;
        const de = Math.min(hx - Math.abs(lx), hz - Math.abs(lz));
        let d = dirt * (1 - Math.min(1, de / 2.2)) + 0.08 * blot[j * (nx + 1) + i] * (dirt > 0 ? 1 : 0);
        if (wear) d = Math.min(dirtMax, d + wear(lx, lz, blot[j * (nx + 1) + i])); // r6 补：dirtMax 可调（临水月台）
        // uv：景区局部米制（旋转后仍沿院子方向）
        const c = Math.cos(rot), s = Math.sin(rot);
        p.v(lx, y, lz, 0, 1, 0, x + lx * c + lz * s, z - lx * s + lz * c, AUX_PAVE(d));
      }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const a = base + j * (nx + 1) + i, b = a + 1, c2 = a + nx + 2, d2 = a + nx + 1;
        p.q(a, d2, c2, b);
      }
      const st = mb('bluestone');
      if (curb) {
        const t = 0.14;
        box(st, [-hx - t, y - 0.12, hz], [hx + t, y + 0.03, hz + t], { aux: AUX_STONE });
        box(st, [-hx - t, y - 0.12, -hz - t], [hx + t, y + 0.03, -hz], { aux: AUX_STONE });
        box(st, [hx, y - 0.12, -hz], [hx + t, y + 0.03, hz], { aux: AUX_STONE, faces: { front: false, back: false } });
        box(st, [-hx - t, y - 0.12, -hz], [-hx, y + 0.03, hz], { aux: AUX_STONE, faces: { front: false, back: false } });
      }
      if (skirt > 0) {
        const e = curb ? 0.14 : 0;
        box(mb('brick'), [-hx - e, y - skirt, -hz - e], [hx + e, y - 0.12, hz + e], { faces: { top: false, bottom: false }, aux: [0.3, 0.2, 0.2, 0] });
      }
    });
  }

  // ------------------------------------------------------------------ 甬路
  /**
   * 甬路：中心一路条石（逐块实体，长短不一、微有高差），两侧条砖"牙子"带，外缘青石牙子。
   * 局部线段 (x0,z0)→(x1,z1)，总宽 w，顶面 y。
   */
  path(x0, z0, x1, z1, { w = 3.2, y = 0.09, center = 0.55, edge = true, slab = 'bluestone' } = {}) {
    const L = Math.hypot(x1 - x0, z1 - z0);
    if (L < 0.5) return;
    const a = Math.atan2(x1 - x0, z1 - z0); // 局部 +z → 线段方向
    const wc = Math.max(0.8, w * center);
    this.at(x0, 0, z0, a, (mb) => {
      const st = mb(slab);
      // 中心条石：横向一块或两块（宽路），沿路长 0.9–1.6 m
      const cols = wc > 2.2 ? 2 : 1;
      let zz = 0;
      while (zz < L - 0.05) {
        const len = Math.min(L - zz, 0.9 + this.r() * 0.7);
        for (let c = 0; c < cols; c++) {
          const xa = -wc / 2 + (c * wc) / cols + 0.008, xb = -wc / 2 + ((c + 1) * wc) / cols - 0.008;
          const dy = (this.r() - 0.5) * 0.012;
          box(st, [xa, y - 0.14, zz + 0.008], [xb, y + dy, zz + len - 0.008], { aux: [0.04 + this.r() * 0.08, 0.85, 0.25, 0], faces: { bottom: false } });
        }
        zz += len;
      }
      // 两侧条砖带（uv：u 沿路，v 横向 → 砖长沿路）
      const ws = (w - wc) / 2 - (edge ? 0.14 : 0);
      if (ws > 0.1) for (const sx of [-1, 1]) {
        const xa = sx < 0 ? -wc / 2 - ws : wc / 2, xb = xa + ws;
        const p = mb('path');
        const yy = y - 0.025;
        p.quad([xa, yy, L], [xb, yy, L], [xb, yy, 0], [xa, yy, 0], [[L, xa], [L, xb], [0, xb], [0, xa]], AUX_PAVE(0.12));
      }
      if (edge) for (const sx of [-1, 1]) {
        const xo = sx * (w / 2 - 0.07);
        box(mb('bluestone'), [xo - 0.07, y - 0.2, 0], [xo + 0.07, y - 0.005, L], { aux: AUX_STONE });
      }
      // 路基侧面（吸收高差）
      box(mb('brick'), [-w / 2, y - 0.5, 0], [w / 2, y - 0.2, L], { faces: { top: false, bottom: false, front: false, back: false }, aux: [0.3, 0.2, 0.2, 0] });
    });
  }

  /** 卵石花街小径（砖牙子镶边），局部线段 */
  pebble(x0, z0, x1, z1, { w = 1.6, y = 0.07 } = {}) {
    const L = Math.hypot(x1 - x0, z1 - z0);
    if (L < 0.5) return;
    const a = Math.atan2(x1 - x0, z1 - z0);
    this.at(x0, 0, z0, a, (mb) => {
      const p = mb('pebble');
      p.quad([-w / 2, y, L], [w / 2, y, L], [w / 2, y, 0], [-w / 2, y, 0], [[L, -w / 2], [L, w / 2], [0, w / 2], [0, -w / 2]], [0.05, 0.2, 0.1, 1]);
      // 砖牙子 + 每隔 1.2 m 的横向砖条（花街图案框）
      const b = mb('brick');
      for (const sx of [-1, 1]) box(b, [sx * w / 2 - 0.06, y - 0.15, 0], [sx * w / 2 + 0.06, y + 0.015, L], { aux: [0.05, 0.5, 0.2, 0] });
      const n = Math.floor(L / 1.2);
      for (let i = 1; i <= n; i++) { const zc = (i * L) / (n + 1); box(b, [-w / 2, y - 0.02, zc - 0.05], [w / 2, y + 0.012, zc + 0.05], { aux: [0.05, 0.5, 0.2, 0], faces: { bottom: false } }); }
      box(mb('brick'), [-w / 2 - 0.06, y - 0.45, 0], [w / 2 + 0.06, y - 0.15, L], { faces: { top: false, bottom: false, front: false, back: false } });
    });
  }

  // ------------------------------------------------------------------ 散水
  /** 建筑台基四周的散水：条砖斜铺带，外缘青石牙子。矩形中心 (x,z)，半宽 hx、半深 hz（台基外缘），旋转 rot */
  apron(x, z, hx, hz, { w = 0.75, y = 0.06, rot = 0 } = {}) {
    this.at(x, 0, z, rot, (mb) => {
      const p = mb('path');
      const X = hx + w, Z = hz + w;
      const yi = y + 0.02, yo = y; // 向外泛水
      const aux = AUX_PAVE(0.18);
      // 四条带（梯形），uv：u 沿边，v 横向
      p.quad([-X, yo, Z], [X, yo, Z], [hx, yi, hz], [-hx, yi, hz], [[-X, 0], [X, 0], [hx, w], [-hx, w]], aux);
      p.quad([X, yo, -Z], [-X, yo, -Z], [-hx, yi, -hz], [hx, yi, -hz], [[X, 0], [-X, 0], [-hx, w], [hx, w]], aux);
      p.quad([X, yo, Z], [X, yo, -Z], [hx, yi, -hz], [hx, yi, hz], [[Z, 0], [-Z, 0], [-hz, w], [hz, w]], aux);
      p.quad([-X, yo, -Z], [-X, yo, Z], [-hx, yi, hz], [-hx, yi, -hz], [[-Z, 0], [Z, 0], [hz, w], [-hz, w]], aux);
      const st = mb('bluestone');
      const t = 0.12;
      box(st, [-X - t, y - 0.15, Z], [X + t, y + 0.01, Z + t], { aux: AUX_STONE });
      box(st, [-X - t, y - 0.15, -Z - t], [X + t, y + 0.01, -Z], { aux: AUX_STONE });
      box(st, [X, y - 0.15, -Z], [X + t, y + 0.01, Z], { aux: AUX_STONE, faces: { front: false, back: false } });
      box(st, [-X - t, y - 0.15, -Z], [-X, y + 0.01, Z], { aux: AUX_STONE, faces: { front: false, back: false } });
    });
  }

  // ------------------------------------------------------------------ 树池
  /** 方形树池（青石池沿 + 土面）；返回土面中心高度。soil 用 pebble 粗卵石面（细看像碎石土） */
  treePit(x, z, { s = 1.8, y = 0.06, rot = 0, round = false } = {}) {
    this.at(x, 0, z, rot, (mb) => {
      const st = mb('bluestone');
      const t = 0.2, h = 0.22;
      if (round) {
        const n = Math.max(12, Math.round(20 * this.det));
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * 2 * PI, a1 = ((i + 1) / n) * 2 * PI;
          const ri = s / 2, ro = s / 2 + t;
          const P = (a, r, yy) => [Math.cos(a) * r, yy, Math.sin(a) * r];
          st.quad(P(a0, ri, y + h), P(a1, ri, y + h), P(a1, ro, y + h), P(a0, ro, y + h), null, AUX_STONE);
          st.quad(P(a1, ro, y - 0.1), P(a0, ro, y - 0.1), P(a0, ro, y + h), P(a1, ro, y + h), null, AUX_STONE);
          st.quad(P(a0, ri, y - 0.1), P(a1, ri, y - 0.1), P(a1, ri, y + h), P(a0, ri, y + h), null, AUX_STONE);
        }
      } else {
        const a = s / 2;
        box(st, [-a - t, y - 0.1, a], [a + t, y + h, a + t], { aux: AUX_STONE });
        box(st, [-a - t, y - 0.1, -a - t], [a + t, y + h, -a], { aux: AUX_STONE });
        box(st, [a, y - 0.1, -a], [a + t, y + h, a], { aux: AUX_STONE, faces: { front: false, back: false } });
        box(st, [-a - t, y - 0.1, -a], [-a, y + h, a], { aux: AUX_STONE, faces: { front: false, back: false } });
      }
      const p = mb('pebble');
      const a = s / 2;
      p.quad([-a, y + 0.06, a], [a, y + 0.06, a], [a, y + 0.06, -a], [-a, y + 0.06, -a], [[x - a, z + a], [x + a, z + a], [x + a, z - a], [x - a, z - a]], [0.6, 0.1, 0.1, 1]);
    });
    return y + 0.06;
  }

  // ------------------------------------------------------------------ 影壁
  /**
   * 一字影壁：须弥座（青白石）+ 青砖壁身（砖砌柱子、枋子框）+ 中心菱形盒子与四岔角（青石雕）+ 灰筒瓦墙帽。
   * 局部 (x, z)，rot 为壁面朝向（0 = 正面朝 +Z），宽 w，高 h（到帽檐）。
   * 墙帽用 ARCH.buildWall 的一段（同款瓦帽与脊），返回该 Group，调用方放入 groups。
   */
  screen(x, z, rot, { w = 9, h = 4.2, t = 0.9, style = 'grey', cap = null } = {}) {
    const S = this.S;
    const baseH = 1.0;
    this.at(x, 0, z, rot, (mb) => {
      const st = mb('bluestone');
      // 须弥座：圭角、下枭、束腰、上枭、上枋
      const L = [[0, 0.18, 0.18], [0.18, 0.32, 0.1], [0.32, 0.62, 0.0], [0.62, 0.76, 0.1], [0.76, baseH, 0.16]];
      for (const [y0, y1, e] of L) box(st, [-w / 2 - e - 0.1, y0, -t / 2 - e - 0.1], [w / 2 + e + 0.1, y1, t / 2 + e + 0.1], { aux: [0.08, 0.8, 0.3, 0] });
      // 束腰上的"椀花结带"浅雕块
      for (let i = -3; i <= 3; i++) for (const sz of [-1, 1]) box(st, [i * w / 7.5 - 0.18, 0.38, sz * (t / 2 + 0.1) - 0.02], [i * w / 7.5 + 0.18, 0.56, sz * (t / 2 + 0.1) + 0.02], { aux: [0.2, 0.6, 0.3, 0] });
      // 壁身两面：砖砌"柱子"与"枋子"框（突出 3 cm），中心菱形盒子 + 岔角
      const bk = mb('brick');
      const yT = h - 0.55;
      for (const sz of [-1, 1]) {
        const zf = sz * (t / 2 + 0.03);
        const z0 = Math.min(sz * t / 2, zf), z1 = Math.max(sz * t / 2, zf);
        for (const sx of [-1, 1]) box(bk, [sx * w / 2 - (sx > 0 ? 0.45 : 0), baseH, z0], [sx * w / 2 + (sx < 0 ? 0.45 : 0), yT, z1], { aux: [0.05, 0.6, 0.3, 0] });
        box(bk, [-w / 2, yT - 0.4, z0], [w / 2, yT, z1], { aux: [0.05, 0.6, 0.3, 0] });
        box(bk, [-w / 2, baseH, z0], [w / 2, baseH + 0.18, z1], { aux: [0.05, 0.6, 0.3, 0] });
        // 心：菱形盒子
        const cy = (baseH + 0.18 + yT - 0.4) / 2, R = Math.min((yT - 0.4 - baseH - 0.18) * 0.36, w * 0.14);
        const zc = sz * (t / 2 + 0.035);
        st.push(); st.translate(0, cy, zc); if (sz < 0) st.rotateY(PI);
        const dia = [[0, -R], [R, 0], [0, R], [-R, 0]];
        const hole = [[0, -R * 0.78], [-R * 0.78, 0], [0, R * 0.78], [R * 0.78, 0]];
        extrudeXY(st, dia, [hole], -0.03, 0.03, { aux: [0.15, 0.6, 0.3, 0] });
        // 盒子中心团花：圆盘 + 八瓣
        st.push(); st.rotateX(PI / 2);
        cylinder(st, R * 0.32, R * 0.3, -0.05, 0.0, 16, { capBottom: true, aux: [0.2, 0.6, 0.3, 0] });
        st.pop();
        for (let k = 0; k < 8; k++) { const a = (k / 8) * 2 * PI; box(st, [Math.cos(a) * R * 0.45 - 0.07, Math.sin(a) * R * 0.45 - 0.07, 0], [Math.cos(a) * R * 0.45 + 0.07, Math.sin(a) * R * 0.45 + 0.07, 0.035], { aux: [0.2, 0.6, 0.3, 0] }); }
        // 四岔角
        const xi = w / 2 - 0.45, yb = baseH + 0.18, yt = yT - 0.4, cL = Math.min(1.1, (yt - yb) * 0.35);
        for (const [cx, cy2, dx, dy] of [[-xi, yt, 1, -1], [xi, yt, -1, -1], [-xi, yb, 1, 1], [xi, yb, -1, 1]]) {
          const tri = [[0, 0], [dx * cL, 0], [0, dy * cL]];
          st.push(); st.translate(sz < 0 ? -cx : cx, cy2 - cy, 0);
          extrudeXY(st, tri.map(([u, v]) => [sz < 0 ? -u : u, v]), [], 0, 0.025, { aux: [0.15, 0.6, 0.3, 0] });
          st.pop();
        }
        st.pop();
      }
    });
    // 壁身 + 瓦帽：一段墙（下碱、壁心砖、墙帽）
    const c = Math.cos(rot), s = Math.sin(rot);
    const pa = [x - (w / 2) * c, baseH, z + (w / 2) * s], pb = [x + (w / 2) * c, baseH, z - (w / 2) * s];
    const wall = ARCH.buildWall([pa, pb], { style, height: h - baseH, thickness: t, capTiles: cap, detail: this.det, rng: S.rngFor('screen' + x + z) });
    wall.name = 'screen';
    return wall;
  }

  // ------------------------------------------------------------------ 旗杆
  /** 旗杆：一对夹杆石（青白石，带铁箍纹）夹住朱红木杆，杆顶宝珠与斗。高 H。 */
  flagpole(x, z, { H = 14, rot = 0 } = {}) {
    this.at(x, 0, z, rot, (mb) => {
      const st = mb('bluestone');
      // 台座
      box(st, [-1.1, 0, -1.1], [1.1, 0.35, 1.1], { aux: AUX_STONE });
      box(st, [-0.85, 0.35, -0.85], [0.85, 0.5, 0.85], { aux: AUX_STONE });
      // 夹杆石两块
      for (const sx of [-1, 1]) {
        box(st, [sx * 0.2 - (sx > 0 ? 0 : 0.42), 0.5, -0.38], [sx * 0.2 + (sx > 0 ? 0.42 : 0), 2.4, 0.38], { aux: [0.1, 0.8, 0.3, 0] });
        // 顶部抹圆
        st.push(); st.translate(sx * 0.41, 2.4, 0); st.rotateX(PI / 2);
        cylinder(st, 0.21, 0.21, -0.38, 0.38, 8, { aux: [0.1, 0.8, 0.3, 0] });
        st.pop();
      }
      const pole = mb('red');
      cylinder(pole, 0.2, 0.12, 0.5, H, 12, { aux: [0, 0.3, 0, 0] });
      // 铁箍
      const dk = mb('black');
      for (const yy of [1.0, 1.6, 2.2, 3.2, 5.0]) cylinder(dk, 0.215, 0.215, yy, yy + 0.08, 12, { aux: [0, 0.3, 0, 0] });
      // 斗（方斗）与宝珠
      box(pole, [-0.45, H * 0.72, -0.45], [0.45, H * 0.72 + 0.5, 0.45], { aux: [0, 0.3, 0, 0] });
      const g = mb('gold');
      g.push(); g.translate(0, H, 0);
      lathe(g, [[0.001, 0], [0.18, 0.05], [0.22, 0.2], [0.15, 0.38], [0.04, 0.5], [0.001, 0.6]], 10, {});
      g.pop();
    });
  }

  // ------------------------------------------------------------------ 栏杆
  /**
   * 红色镂空木栏杆（寻杖 + 方格棂条 + 望柱 + 地栿），沿局部折线 pts [[x,y,z]...]（y = 底面）。
   * color: 'red'|'green'；用于金水河两岸、码头、曲桥（arch-cn 若提供同款可替换）。
   */
  woodRail(pts, { color = 'red', lattice = null, pattern = 'fret', H = 0.95, sp = 1.6 } = {}) {
    const mb = this.kit.mb(color);
    const dk = this.kit.mb(lattice || color);
    for (let k = 0; k < pts.length - 1; k++) {
      const A = pts[k], B = pts[k + 1];
      const dx = B[0] - A[0], dz = B[2] - A[2];
      const L = Math.hypot(dx, dz);
      if (L < 0.2) continue;
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(-dz, dx)).setPosition(A[0], A[1], A[2]);
      const slope = (B[1] - A[1]) / L;
      const sh = new THREE.Matrix4().set(1, 0, 0, 0, slope, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
      mb.push(); mb.apply(m); mb.apply(sh);
      if (dk !== mb) { dk.push(); dk.apply(m); dk.apply(sh); }
      const n = Math.max(1, Math.round(L / sp));
      for (let i = 0; i <= n; i++) {
        if (i === 0 && k > 0) continue;
        const xx = (i / n) * L;
        box(mb, [xx - 0.065, 0, -0.065], [xx + 0.065, H + 0.12, 0.065], { aux: [0, 0.5, 0, 0] });
        box(mb, [xx - 0.08, H + 0.12, -0.08], [xx + 0.08, H + 0.2, 0.08], { aux: [0, 0.5, 0, 0] });
      }
      box(mb, [0, 0, -0.05], [L, 0.1, 0.05], { aux: [0.1, 0.5, 0, 0] });            // 地栿
      box(mb, [0, H - 0.08, -0.045], [L, H, 0.045], { aux: [0, 0.5, 0, 0] });       // 寻杖
      if (pattern !== 'slats') box(mb, [0, H * 0.62, -0.035], [L, H * 0.62 + 0.06, 0.035], { aux: [0, 0.5, 0, 0] }); // 中枋
      // 镂空棂格：上段"卍"字 / 下段竖棂（细木条，真实镂空）
      for (let i = 0; i < n; i++) {
        const xa = (i / n) * L + 0.07, xb = ((i + 1) / n) * L - 0.07;
        const W = xb - xa;
        if (W < 0.2) continue;
        if (pattern === 'slats') {
          // 竖棂栏杆（金水河）：通高细棂，无中枋以上回纹
          const nb = Math.max(3, Math.round(W / 0.2));
          for (let q = 1; q < nb; q++) { const xv = xa + (q * W) / nb; box(dk, [xv - 0.02, 0.1, -0.022], [xv + 0.02, H - 0.08, 0.022], { aux: [0, 0.3, 0, 0] }); }
          continue;
        }
        const nb = Math.max(3, Math.round(W / 0.16));
        for (let q = 1; q < nb; q++) { const xv = xa + (q * W) / nb; box(dk, [xv - 0.017, 0.1, -0.02], [xv + 0.017, H * 0.62, 0.02], { aux: [0, 0.3, 0, 0] }); }
        // 上段：回纹格（两道横 + 交错短竖）
        const y0 = H * 0.62 + 0.06, y1 = H - 0.08, ym = (y0 + y1) / 2;
        box(dk, [xa, ym - 0.016, -0.02], [xb, ym + 0.016, 0.02], { aux: [0, 0.3, 0, 0] });
        const nq = Math.max(2, Math.round(W / 0.3));
        for (let q = 1; q < nq; q++) {
          const xv = xa + (q * W) / nq;
          const up = q % 2 === 0;
          box(dk, [xv - 0.016, up ? ym : y0, -0.02], [xv + 0.016, up ? y1 : ym, 0.02], { aux: [0, 0.3, 0, 0] });
        }
      }
      mb.pop(); if (dk !== mb) dk.pop();
    }
  }

  /**
   * 石砌驳岸 / 池壁：沿局部折线 pts [[x,z]...]，压面石（顶 yTop，宽 w，略外挑）+ 下部条石墙到 yBot。
   * 每段一个实体，段间以压面石搭接；侧面按条石分缝（bluestone 世界空间纹理 + 竖缝小凹槽不做几何）。
   */
  bank(pts, { yTop = 0.08, yBot = -2, w = 0.55, cope = 0.12 } = {}) {
    const st = this.kit.mb('bluestone');
    for (let k = 0; k < pts.length - 1; k++) {
      const A = pts[k], B = pts[k + 1];
      const dx = B[0] - A[0], dz = B[1] - A[1];
      const L = Math.hypot(dx, dz);
      if (L < 0.05) continue;
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(-dz, dx)).setPosition(A[0], 0, A[1]);
      st.push(); st.apply(m);
      const e = w * 0.5;
      // 压面石（分块）
      const n = Math.max(1, Math.round(L / 1.2));
      for (let i = 0; i < n; i++) box(st, [(i / n) * L - (i === 0 ? e * 0.3 : 0) + 0.006, yTop - cope, -e - 0.06], [((i + 1) / n) * L + (i === n - 1 ? e * 0.3 : 0) - 0.006, yTop, e + 0.06], { aux: [0.05, 0.85, 0.35, 0] });
      // 墙身
      box(st, [-e * 0.3, yBot, -e], [L + e * 0.3, yTop - cope, e], { aux: [0.15, 0.5, 0.7, 0], faces: { top: false, bottom: false } });
      st.pop();
    }
  }

  /**
   * 石板平桥（御河桥）：沿局部 z 从 z0 到 z1，中心 x，宽 w；桥面微拱（camber），条石桥面 + 两侧仰天石，
   * 桥墩（分水尖）落到水下 yBot。两端桥面与地坪 y0 平接。
   */
  slabBridge(x, z0, z1, { w = 8, y0 = 0.08, camber = 0.35, yBot = -2.2, piers = 2, deck = 'bluestone', rail = false } = {}) {
    const st = this.kit.mb(deck);
    const mm = this.kit.mb('marble');
    const L = z1 - z0;
    const yA = (z) => y0 + camber * (1 - ((2 * (z - z0)) / L - 1) ** 2);
    const n = Math.max(6, Math.round(L / 0.9));
    for (let i = 0; i < n; i++) {
      const za = z0 + (i / n) * L, zb = z0 + ((i + 1) / n) * L;
      const ya = yA(za), yb = yA(zb);
      // 桥面条石（横铺），上表面按坡度（两端高差小，用盒子 + 顶面倾斜四边形）
      st.quad([x - w / 2 + 0.3, ya, za + 0.006], [x - w / 2 + 0.3, yb, zb - 0.006], [x + w / 2 - 0.3, yb, zb - 0.006], [x + w / 2 - 0.3, ya, za + 0.006], null, [0.05, 0.85, 0.3, 0]);
      // 仰天石（两侧压边，略高）
      for (const sx of [-1, 1]) {
        const xa = sx < 0 ? x - w / 2 : x + w / 2 - 0.3, xb = xa + 0.3;
        mm.quad([xa, ya + 0.12, za], [xa, yb + 0.12, zb], [xb, yb + 0.12, zb], [xb, ya + 0.12, za], null, [0.05, 0.9, 0.3, 0]);
        const xo = sx < 0 ? xa : xb;
        mm.quad(sx < 0 ? [xo, ya - 0.45, za] : [xo, ya - 0.45, zb], sx < 0 ? [xo, ya - 0.45, zb] : [xo, ya - 0.45, za], sx < 0 ? [xo, yb + 0.12, zb] : [xo, ya + 0.12, za], sx < 0 ? [xo, ya + 0.12, za] : [xo, yb + 0.12, zb], null, [0.1, 0.8, 0.5, 0]);
        const xi = sx < 0 ? xb : xa;
        mm.quad(sx < 0 ? [xi, ya, zb] : [xi, ya, za], sx < 0 ? [xi, ya, za] : [xi, ya, zb], sx < 0 ? [xi, ya + 0.12, za] : [xi, yb + 0.12, zb], sx < 0 ? [xi, yb + 0.12, zb] : [xi, ya + 0.12, za], null, [0.1, 0.8, 0.5, 0]);
      }
    }
    // 桥面下的厚度（侧面已由仰天石外立面覆盖到 -0.45）与底面
    st.quad([x - w / 2, y0 - 0.45, z0], [x + w / 2, y0 - 0.45, z0], [x + w / 2, y0 - 0.45, z1], [x - w / 2, y0 - 0.45, z1], null, [0.3, 0.3, 0.5, 0]);
    // 桥墩（两端带分水尖，沿水流方向 x）
    for (let k = 1; k <= piers; k++) {
      const zc = z0 + (k / (piers + 1)) * L;
      const prof = [[-w / 2 - 0.6, 0], [-w / 2, -0.35], [w / 2, -0.35], [w / 2 + 0.6, 0], [w / 2, 0.35], [-w / 2, 0.35]];
      st.push(); st.translate(0, 0, zc); st.rotateX(-PI / 2);
      extrudeXY(st, prof.map(([u, v]) => [x + u, v]), [], yBot, y0 - 0.45, { aux: [0.2, 0.5, 0.8, 0] });
      st.pop();
    }
    if (rail) {
      // 汉白玉望柱栏板（随桥面拱度），两端抱鼓石由栏杆自带
      const nR = 6;
      for (const sx of [-1, 1]) {
        const pts = [];
        for (let i = 0; i <= nR; i++) { const z = z0 + 0.35 + ((L - 0.7) * i) / nR; pts.push([x + sx * (w / 2 - 0.17), yA(z) + 0.12, z]); }
        ARCH.balustrade(this.kit, pts, { matKey: 'marble', detail: this.det, height: 0.95, postSp: 1.6, drum: true, endPosts: true });
      }
      return;
    }
    // 桥头抱鼓石（仰天石两端）
    for (const [zz, dir] of [[z0, -1], [z1, 1]]) for (const sx of [-1, 1]) this.drumStone(mm, x + sx * (w / 2 - 0.15), y0 + 0.12, zz, dir);
  }

  /** 抱鼓石：须弥座式底座 + 立鼓（圆鼓，两面鼓钉圈）+ 鼓顶卷云。dir = 鼓面朝向（局部 ±z，朝桥外） */
  drumStone(mm, x, y, z, dir = 1) {
    const aux = [0.1, 0.8, 0.3, 0];
    // 底座
    box(mm, [x - 0.15, y, z - 0.55], [x + 0.15, y + 0.12, z + 0.55], { aux });
    box(mm, [x - 0.12, y + 0.12, z - 0.5], [x + 0.12, y + 0.38, z + 0.5], { aux });
    // 立鼓：轴沿 x，鼓心偏向桥外
    const zc = z + dir * 0.12, yc = y + 0.38 + 0.3;
    mm.push(); mm.translate(x, yc, zc); mm.rotateZ(PI / 2);
    cylinder(mm, 0.3, 0.3, -0.13, 0.13, 18, { capTop: true, capBottom: true, aux });
    // 鼓边一圈凸棱
    cylinder(mm, 0.32, 0.32, -0.1, -0.07, 18, { aux }); cylinder(mm, 0.32, 0.32, 0.07, 0.1, 18, { aux });
    mm.pop();
    // 鼓后托座（小鼓 + 卷云块）
    box(mm, [x - 0.11, y + 0.38, z - dir * 0.45 - 0.05], [x + 0.11, y + 0.62, z - dir * 0.05], { aux });
    mm.push(); mm.translate(x, y + 0.66, z - dir * 0.3); mm.rotateZ(PI / 2);
    cylinder(mm, 0.14, 0.14, -0.1, 0.1, 12, { capTop: true, capBottom: true, aux });
    mm.pop();
  }

  /**
   * r5 木栏杆桥头收头：栏杆末端一根加粗的朱红望柱（方柱 + 须弥小座 + 金莲头），其外顺桥向一块青石抱鼓石。
   * 局部 (x, z) = 栏杆端点，y = 桥面；rot 同 gd.at（局部 -z = 朝岸方向）。抱鼓石占栏杆端点外 0–1.1 m。
   */
  railEnd(x, y, z, rot, { H = 1.22, det = this.det } = {}) {
    this.at(x, y, z, rot, (mb) => {
      const rd = mb('red'), au = mb('gold');
      const w = 0.17;
      box(rd, [-w / 2 - 0.03, 0, -w / 2 - 0.03], [w / 2 + 0.03, 0.12, w / 2 + 0.03], { aux: [0.2, 0.6, 0, 0], faces: { bottom: false } });
      box(rd, [-w / 2, 0.12, -w / 2], [w / 2, H, w / 2], { aux: [0.05, 0.7, 0, 0], faces: { bottom: false } });
      if (det > 0.3) {
        au.push(); au.translate(0, H, 0);
        lathe(au, [[w * 0.62, 0], [w * 0.66, 0.03], [w * 0.42, 0.06], [w * 0.6, 0.12], [w * 0.52, 0.18], [w * 0.28, 0.24], [0.002, 0.27]], det > 0.7 ? 8 : 4, { aux: [0.1, 0.7, 0, 0], phase: PI / 4 });
        au.pop();
      }
      // 抱鼓石：drumStone 的长度沿局部 z，dir = -1 → 鼓面朝岸，尾部抵住望柱
      this.drumStone(mb('bluestone'), 0, 0, -0.6, -1);
    });
  }

  /** 石栏杆（望柱栏板，arch-cn balustrade），局部折线 [[x,y,z]...] */
  stoneRail(pts, { height = 0.95, mat = 'marble', drum = false, age = 0 } = {}) {
    const run = () => ARCH.balustrade(this.kit, pts, { matKey: mat, detail: this.det, height, postSp: 1.5, drum, endPosts: true });
    if (age > 0) this.aged(mat, age, run); else run();
  }

  /**
   * 青石踏跺：局部 (x, z) 为踏跺上沿中心，沿 rot 方向（rot = 0 时朝局部 -z）逐级下降；
   * 顶面高 top，最下一级落到 bottom（可在水下），宽 w；两侧垂带石（斜面）。
   */
  steps(x, z, rot, { w = 3, top = 0.6, bottom = 0, run = 0.32 } = {}) {
    const h = top - bottom;
    const n = Math.max(1, Math.round(h / 0.15));
    const rise = h / n;
    this.at(x, 0, z, rot, (mb) => {
      const st = mb('bluestone');
      for (let i = 0; i < n; i++) {
        const yt = top - i * rise;
        box(st, [-w / 2, bottom - 0.3, -(i + 1) * run], [w / 2, yt, -i * run + (i === 0 ? 0 : 0.02)], { aux: [0.06, 0.85, 0.3, 0], faces: { bottom: false } });
      }
      // 垂带：两侧斜置条石
      const L = n * run;
      for (const sx of [-1, 1]) {
        const x0 = sx > 0 ? w / 2 : -w / 2 - 0.36, x1 = x0 + 0.36;
        const yA = top + 0.04, yB = bottom + rise + 0.04;
        const yb0 = bottom - 0.3;
        quadN(st, [x0, yA, 0], [x1, yA, 0], [x1, yB, -L], [x0, yB, -L], [0, 1, 0]);
        quadN(st, [x1, yb0, 0], [x1, yA, 0], [x1, yB, -L], [x1, yb0, -L], [1, 0, 0]);
        quadN(st, [x0, yb0, 0], [x0, yA, 0], [x0, yB, -L], [x0, yb0, -L], [-1, 0, 0]);
        quadN(st, [x0, yb0, -L], [x1, yb0, -L], [x1, yB, -L], [x0, yB, -L], [0, 0, -1]);
        quadN(st, [x0, yb0, 0], [x1, yb0, 0], [x1, yA, 0], [x0, yA, 0], [0, 0, 1]);
      }
    });
  }

  /** 实心石台（亭台、月台、花台）：局部矩形 (x, z, hx, hz)，从 y0 砌到 y1，顶面压面石外挑 */
  plinth(x, z, hx, hz, { y0 = -1.5, y1 = 0.3, rot = 0, cope = 0.12, key = 'bluestone', cav = 0 } = {}) {
    // cav：额外凹陷度（水边石台的湿痕、积尘；r6 补）
    this.at(x, 0, z, rot, (mb) => {
      const st = mb(key);
      box(st, [-hx, y0, -hz], [hx, y1 - cope, hz], { aux: [0.15 + cav * 1.3, 0.6, 0.7, 0], faces: { bottom: false, top: false } });
      box(st, [-hx - 0.06, y1 - cope, -hz - 0.06], [hx + 0.06, y1, hz + 0.06], { aux: [0.05 + cav, 0.85, 0.3, 0] });
    });
  }

  // ------------------------------------------------------------------ 水上木构（ref3 上下天光：楼前平台、曲桥、桥亭台）
  /**
   * 折线两侧的斜接偏移线（局部 xz）：返回 [A, B]，A 在行进方向左侧（+n），B 在右侧（-n）。
   * 斜接长度限制在 2.5 倍，避免锐角处尖刺。
   */
  offsetLines(pts, hw) {
    const n = pts.length;
    const dir = [];
    for (let i = 0; i < n - 1; i++) { const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1]; const l = Math.hypot(dx, dz) || 1; dir.push([dx / l, dz / l]); }
    const A = [], B = [];
    for (let i = 0; i < n; i++) {
      const d0 = dir[Math.max(0, i - 1)], d1 = dir[Math.min(n - 2, i)];
      const n0 = [-d0[1], d0[0]], n1 = [-d1[1], d1[0]];
      let mx = n0[0] + n1[0], mz = n0[1] + n1[1]; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
      const k = Math.min(2.5, 1 / Math.max(0.4, mx * n1[0] + mz * n1[1]));
      A.push([pts[i][0] + mx * hw * k, pts[i][1] + mz * hw * k]);
      B.push([pts[i][0] - mx * hw * k, pts[i][1] - mz * hw * k]);
    }
    return [A, B];
  }
  /** 水中木柱：柱础（青石，略高出水面）+ 朱红圆柱，柱头到 yTop */
  stiltPost(x, z, yTop, yW, r = 0.11) {
    const seg = this.det >= 0.9 ? 8 : 6;
    const rd = this.kit.mb('red'), st = this.kit.mb('bluestone');
    rd.push(); rd.translate(x, 0, z); cylinder(rd, r, r * 0.92, yW + 0.12, yTop, seg, { aux: [0.25, 0.5, 0, 0] }); rd.pop();
    st.push(); st.translate(x, 0, z); cylinder(st, r * 1.7, r * 1.5, yW - 0.9, yW + 0.14, seg, { capTop: true, aux: [0.35, 0.4, 0.8, 0] }); st.pop();
  }
  /**
   * 水上曲桥（ref3）：沿局部折线 pts [[x,z]…]，桥面 deckY（青石板，斜接转角），两侧白色檐板（滴水板），
   * 每隔 postSp 一对朱红木柱入水（柱头横枋托桥面），两侧镂空彩色花栏杆（rail = woodRailing 参数，false 不做）。
   */
  stiltBridge(pts, { w = 2.6, deckY = 0, yW = -1.2, postSp = 2.9, rail = {}, fascia = 0.42 } = {}) {
    const st = this.kit.mb('bluestone'), mm = this.kit.mb('marble'), rd = this.kit.mb('red');
    const [A, B] = this.offsetLines(pts, w / 2);
    const [Ao, Bo] = this.offsetLines(pts, w / 2 + 0.04);
    const [Ai, Bi] = this.offsetLines(pts, w / 2 - 0.32);
    const [Ar, Br] = this.offsetLines(pts, w / 2 - 0.1);
    const aux = [0.05, 0.85, 0.3, 0];
    for (let i = 0; i < pts.length - 1; i++) {
      // 桥面石板：分块（每块约 1.6 m）
      const L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      const nS = Math.max(1, Math.round(L / 1.6));
      for (let k = 0; k < nS; k++) {
        const t0 = k / nS, t1 = (k + 1) / nS;
        const P = (S, t) => [S[i][0] + (S[i + 1][0] - S[i][0]) * t, deckY, S[i][1] + (S[i + 1][1] - S[i][1]) * t];
        const a = P(A, t0), b = P(A, t1), c = P(B, t1), d = P(B, t0);
        quadN(st, a, b, c, d, [0, 1, 0], [0.04 + 0.05 * this.r(), 0.85, 0.3, 0]);
      }
      // 白色檐板（两侧，略外挑；上沿高出桥面 3 cm 作牙子）
      for (const S of [Ao, Bo]) beamBetweenY(mm, [S[i][0], deckY + 0.03 - fascia / 2, S[i][1]], [S[i + 1][0], deckY + 0.03 - fascia / 2, S[i + 1][1]], 0.1, fascia, aux);
      // 桥面底板（自下可见）
      quadN(st, [A[i][0], deckY - fascia + 0.03, A[i][1]], [A[i + 1][0], deckY - fascia + 0.03, A[i + 1][1]], [B[i + 1][0], deckY - fascia + 0.03, B[i + 1][1]], [B[i][0], deckY - fascia + 0.03, B[i][1]], [0, -1, 0], [0.3, 0.4, 0.6, 0]);
      // 木柱 + 柱头横枋
      const nP = Math.max(1, Math.round(L / postSp));
      for (let k = 0; k <= nP; k++) {
        if (k === 0 && i > 0) continue;
        const t = k / nP;
        const pa = [Ai[i][0] + (Ai[i + 1][0] - Ai[i][0]) * t, Ai[i][1] + (Ai[i + 1][1] - Ai[i][1]) * t];
        const pb = [Bi[i][0] + (Bi[i + 1][0] - Bi[i][0]) * t, Bi[i][1] + (Bi[i + 1][1] - Bi[i][1]) * t];
        const yTop = deckY - fascia + 0.03;
        this.stiltPost(pa[0], pa[1], yTop, yW); this.stiltPost(pb[0], pb[1], yTop, yW);
        beamBetweenY(rd, [pa[0], yTop - 0.11, pa[1]], [pb[0], yTop - 0.11, pb[1]], 0.16, 0.22, [0.2, 0.5, 0, 0]);
        // 近水面一道穿插枋（ref3 桥下的横撑）
        beamBetweenY(rd, [pa[0], yW + 0.55, pa[1]], [pb[0], yW + 0.55, pb[1]], 0.1, 0.12, [0.3, 0.5, 0, 0]);
      }
    }
    if (rail) for (const S of [Ar, Br]) this.railing(S.map(([x, z]) => [x, deckY + 0.03, z]), rail);
  }
  /**
   * 木踏梯（ref3 楼前下水梯）：局部 (x, z) 为梯顶前沿，向 +z 逐级下降到水边小码头（青石台，顶 yW + 0.22）。
   * 踏板木色、两侧朱红斜梁 + 镂空木栏杆。
   */
  woodStair(x, z, { w = 3.0, top = 0, yW = -1.2, rail = {} } = {}) {
    const yL = yW + 0.22;
    const n = Math.max(2, Math.round((top - yL) / 0.17)), rise = (top - yL) / n, run = 0.3;
    const wd = this.kit.mb('wood'), rd = this.kit.mb('red');
    for (let i = 0; i < n; i++) {
      const yt = top - (i + 1) * rise;
      box(wd, [x - w / 2 + 0.12, yt - 0.06, z + i * run], [x + w / 2 - 0.12, yt, z + (i + 1) * run + 0.04], { aux: [0.3, 0.6, 0.2, 0] });
    }
    const L = n * run;
    for (const sx of [-1, 1]) beamBetweenY(rd, [x + sx * (w / 2 - 0.06), top - 0.18, z], [x + sx * (w / 2 - 0.06), yL - 0.02, z + L], 0.12, 0.3, [0.2, 0.5, 0, 0]);
    // 水边小码头。r6 补：原青石台是镜头 3 下缘最亮的一块（director：楼前码头石台降亮）；改成与木梯、木平台一体的
    // 木构小码头：旧木板面（积灰深）+ 四根入水朱红木柱 + 白檐板改为深色木檐
    {
      const hx = w / 2 + 0.4, zc = z + L + 0.8, hz = 0.8;
      box(wd, [x - hx, yL - 0.14, zc - hz], [x + hx, yL, zc + hz], { aux: [0.5, 0.5, 0.2, 0] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(rd, [x + sx * (hx - 0.25) - 0.09, yW - 1.2, zc + sz * (hz - 0.2) - 0.09], [x + sx * (hx - 0.25) + 0.09, yL - 0.14, zc + sz * (hz - 0.2) + 0.09], { aux: [0.35, 0.4, 0, 0], faces: { top: false, bottom: false } });
    }
    if (rail) for (const sx of [-1, 1]) this.railing([[x + sx * (w / 2 - 0.06), top, z - 0.02], [x + sx * (w / 2 - 0.06), yL, z + L]], { height: 0.8, postSp: 1.0, ...rail });
  }
  /** 水上方台（楼前平台、桥亭台）：局部矩形，桥面 deckY；四边白色檐板，柱网 postSp 入水 */
  stiltDeck(x, z, hx, hz, { deckY = 0, yW = -1.2, postSp = 2.6, fascia = 0.42, skipPost = null, floor = 'paving' } = {}) {
    const st = this.kit.mb('bluestone'), mm = this.kit.mb('marble'), rd = this.kit.mb('red');
    if (floor === 'wood') {
      // r6：木地板（上下天光楼前挑台；director r6：原方砖台面是一片浅灰亮面，读成"码头"）。
      // 板沿 x 铺，板宽 0.28 m、板长 2.4–4.6 m 错缝；逐板 aux.x（缝隙积灰）随机，板与板之间读出深浅条纹。
      // 只出顶面四边形（每板 2 个三角形），板缝下垫一层深色底面
      // r6 补：aux.x 底值 0.14 → 0.3（lacquer 按凹陷度往灰褐混色），木色由偏暖橙收向旧木棕灰
      const wd = this.kit.mb('wood'), dk = this.kit.mb('dark');
      const pw = 0.28, rows = Math.max(1, Math.round((2 * hz) / pw)), w = (2 * hz) / rows;
      for (let j = 0; j < rows; j++) {
        const z0 = z - hz + j * w + 0.006, z1 = z - hz + (j + 1) * w - 0.006;
        let xa = x - hx - this.r() * 2.0;
        while (xa < x + hx) {
          const xb = Math.min(x + hx, xa + 2.4 + this.r() * 2.2);
          const a0 = Math.max(x - hx, xa) + 0.006;
          if (xb - a0 > 0.1) quadN(wd, [a0, deckY, z0], [xb - 0.006, deckY, z0], [xb - 0.006, deckY, z1], [a0, deckY, z1], [0, 1, 0], [0.3 + 0.3 * this.r() * this.r(), 0.15, 0, 0]);
          xa = xb;
        }
      }
      quadN(dk, [x - hx, deckY - 0.04, z - hz], [x + hx, deckY - 0.04, z - hz], [x + hx, deckY - 0.04, z + hz], [x - hx, deckY - 0.04, z + hz], [0, 1, 0], [0.5, 0, 0, 0]);
    } else {
      // 面：方砖（paving 按局部米制 uv 对齐）
      this.court(x, z, hx, hz, { y: deckY, kind: 'paving', curb: false, skirt: 0, dirt: 0.06 });
    }
    const aux = [0.05, 0.85, 0.3, 0];
    const c = [[x - hx - 0.04, z - hz - 0.04], [x + hx + 0.04, z - hz - 0.04], [x + hx + 0.04, z + hz + 0.04], [x - hx - 0.04, z + hz + 0.04]];
    for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; beamBetweenY(mm, [a[0], deckY + 0.03 - fascia / 2, a[1]], [b[0], deckY + 0.03 - fascia / 2, b[1]], 0.1, fascia, aux); }
    quadN(st, [x - hx, deckY - fascia + 0.03, z - hz], [x + hx, deckY - fascia + 0.03, z - hz], [x + hx, deckY - fascia + 0.03, z + hz], [x - hx, deckY - fascia + 0.03, z + hz], [0, -1, 0], [0.3, 0.4, 0.6, 0]);
    const nx = Math.max(1, Math.round((2 * hx - 0.6) / postSp)), nz = Math.max(1, Math.round((2 * hz - 0.6) / postSp));
    const yTop = deckY - fascia + 0.03;
    for (let i = 0; i <= nx; i++) {
      const px = x - hx + 0.3 + ((2 * hx - 0.6) * i) / nx;
      for (let j = 0; j <= nz; j++) {
        const pz = z - hz + 0.3 + ((2 * hz - 0.6) * j) / nz;
        if (skipPost && skipPost(px, pz)) continue;
        this.stiltPost(px, pz, yTop, yW, 0.13);
      }
      // 横枋（沿 z）
      beamBetweenY(rd, [px, yTop - 0.11, z - hz + 0.3], [px, yTop - 0.11, z + hz - 0.3], 0.16, 0.22, [0.2, 0.5, 0, 0]);
    }
  }

  /** arch-cn 木栏杆（镂空彩色棂格）沿局部折线 */
  railing(pts, o = {}) {
    ARCH.woodRailing(this.kit, pts, { height: 0.95, postSp: 1.5, pattern: 'wan', style: 'xunzhang', frame: 'red', lattice: 'green', detail: this.det, lod: this.lod, ...o });
  }

  /** 生成 Group（景区局部 → 世界：位置/旋转由调用方给） */
  finalize(position, rotY) {
    return this.kit.finalize({ position, rotY });
  }
}
