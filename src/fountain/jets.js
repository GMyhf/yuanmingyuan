// 喷泉水柱：弹道求解 + 透明水柱网格（受光、天空反射、沿流向平移的条纹与破碎）。
// 水花、水雾、落水白沫在 spray.js（实例化软粒子），池面涟漪在 pool.js。
//
//   const J = solveJet(slot, pools);       // slot = { pos, dir, height, kind:'vertical'|'arc'|'spray'|'tier', pool }
//   const mesh = buildStreams(jets, engine);
//
// 每股水流的网格是一根细管（8 边），顶点带 jet 属性：x = 飞行时间 τ，y = 总飞行时间 T，z = 种子，w = 类型
// （0 实心水柱，1 下落水幕/外鞘，2 细喷丝）；jet2：x = 沿程 0..1，y = 绕管角 0..1，z = 管半径。
// 着色器以 (角度, τ − t) 采样条纹噪声，所以条纹随水流平移；τ/T 越大越破碎、越白（夹气）。
import * as THREE from 'three';
import { proceduralMaterial } from '../core/materials.js';
import { heightAt, sdPolygon } from '../world/heightfield.js';

export const G = 9.81;
/** 统计：落点在池外、被转向池心的抛物线水流股数（fountains.js 打印） */
export let J_FLIPPED = 0;

const vnorm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** 落点高度：所属水池的水位 → 落点所在水池 → 地形 */
function landingLevel(slot, pools, x, z) {
  if (slot.pool) { const p = pools.find((q) => q.name === slot.pool); if (p) return p.level; }
  for (const p of pools) if (p.outline && sdPolygon(x, z, p.outline) < 0) return p.level;
  try { return heightAt(x, z); } catch { return 0; }
}

/**
 * 求解一股喷泉的弹道。返回 { kind, p0, v0, T, land, level, apexT, r0, height, seed, subs }
 * subs：'spray' 喷头分出的若干细喷丝（各自的 v0、T）
 */
export function solveJet(slot, pools = [], seed = 0) {
  const kind = slot.kind || 'vertical';
  const p0 = slot.pos.slice();
  const h = Math.max(0.15, slot.height ?? 2);
  let dir = vnorm(slot.dir || [0, 1, 0]);
  if (kind === 'vertical' || kind === 'tier') dir = vnorm([dir[0] * 0.05, 1, dir[2] * 0.05]);
  // 出水速度：slot.speed 优先；否则按"顶点高出喷口 height"反算（仰角太小时限制，免得射得过远）
  let speed;
  if (slot.speed) speed = slot.speed;
  else if (dir[1] > 0.12) speed = Math.min(Math.sqrt(2 * G * h) / dir[1], Math.sqrt(2 * G * h) * 2.2);
  else speed = Math.sqrt(2 * G * Math.max(h, 0.4));
  speed = Math.min(speed, 26);
  let v0 = [dir[0] * speed, dir[1] * speed, dir[2] * speed];
  const flight = (v, lvl) => { // y(t) = p0y + vy t − g t²/2 = lvl
    const a = 0.5 * G, b = -v[1], c = lvl - p0[1];
    const disc = b * b - 4 * a * c;
    return disc < 0 ? Math.max(0.2, v[1] / G) : (-b + Math.sqrt(disc)) / (2 * a);
  };
  // 两次迭代：先按喷口下方求水位，再按落点所在水池修正
  let level = landingLevel(slot, pools, p0[0], p0[2]);
  if (level > p0[1] - 0.02) level = p0[1] - 0.05;
  let T = flight(v0, level);
  let land = [p0[0] + v0[0] * T, level, p0[2] + v0[2] * T];
  if (!slot.pool) {
    const l2 = landingLevel(slot, pools, land[0], land[2]);
    if (l2 < p0[1] - 0.02) { level = l2; T = flight(v0, level); land = [p0[0] + v0[0] * T, level, p0[2] + v0[2] * T]; }
  }
  // 抛物线水流必须落进自己的水池：按给定速度会射出池外时（如方塔高处的角喷、仰角小的长射），
  // 逐步降低出水速度，取仍落在池内（离池壁 ≥ 0.3 m）的最大速度。
  const pool = slot.pool ? pools.find((q) => q.name === slot.pool) : null;
  if (kind === 'arc' && pool?.outline && !slot.hit) {
    const inside = (T1, v) => sdPolygon(p0[0] + v[0] * T1, p0[2] + v[2] * T1, pool.outline) < -0.3;
    if (!inside(T, v0)) {
      for (let f = 0.95; f >= 0.2; f -= 0.05) {
        const v = [v0[0] * f, v0[1] * f, v0[2] * f], T1 = flight(v, level);
        if (inside(T1, v)) { v0 = v; T = T1; land = [p0[0] + v[0] * T1, level, p0[2] + v[2] * T1]; break; }
      }
    }
    // r6：降速也落不进池（水平方向朝着池外，如海晏堂池前沿两股斜喷：slot 的 dir 没有随建筑朝向转过来），
    // 把水平分量转向池心，按原仰角与速度重解；仍落不进池时同样逐步降速
    if (!inside(T, v0)) {
      let cx = 0, cz = 0;
      for (const q of pool.outline) { cx += q[0]; cz += q[1]; }
      cx /= pool.outline.length; cz /= pool.outline.length;
      const hd = Math.hypot(cx - p0[0], cz - p0[2]), hv = Math.hypot(v0[0], v0[2]);
      if (hd > 0.05 && hv > 0.01) {
        for (let f = 1; f >= 0.2; f -= 0.05) {
          const v = [(cx - p0[0]) / hd * hv * f, v0[1] * f, (cz - p0[2]) / hd * hv * f], T1 = flight(v, level);
          if (inside(T1, v)) { v0 = v; T = T1; land = [p0[0] + v[0] * T1, level, p0[2] + v[2] * T1]; dir = vnorm(v); J_FLIPPED++; break; }
        }
      }
    }
  }
  // 射中目标（猎犬射向鹿身、跌水落入下一级水槽）：水流在目标处截止，在那里溅开。
  // 离喷口超过 8 m 的 hit 视为无效（坐标系不对），忽略。
  let hit = false;
  if (slot.hit && Math.hypot(slot.hit[0] - p0[0], slot.hit[1] - p0[1], slot.hit[2] - p0[2]) < 8) {
    const dx = slot.hit[0] - p0[0], dz = slot.hit[2] - p0[2], hd = Math.hypot(dx, dz);
    // 按竖直运动求落到 hit 高度的时刻（下降段）；水平射程对不上时（如跌水：水口出水很慢，按原速度会
    // 越过下一级水槽一路落到池里），改水平初速使水流恰好在那一刻到达 hit——真正落进下一级水槽。
    const a2 = 0.5 * G, b2 = -v0[1], c2 = slot.hit[1] - p0[1];
    const disc = b2 * b2 - 4 * a2 * c2;
    if (slot.hitFoam === false) {
      // 射向铜像（猎犬射鹿）：速度已瞄准，按水平距离截断
      const hv = Math.hypot(v0[0], v0[2]);
      if (hv > 0.05) { const th = (hd - (slot.hitR ?? 0.1)) / hv; if (th > 0.05 && th < T) { T = th; land = posAt(p0, v0, T); hit = true; } }
    } else if (disc >= 0 && hd > 0.02) {
      const tY = (-b2 + Math.sqrt(disc)) / (2 * a2);
      if (tY > 0.05) {
        const hv = Math.hypot(v0[0], v0[2]), reach = hv * tY;
        if (Math.abs(reach - hd) > 0.15 * hd + 0.05) { const k = hd / tY; v0 = [dx / hd * k, v0[1], dz / hd * k]; }
        const vAt = Math.hypot(v0[0], v0[1] - G * tY, v0[2]);
        const th = Math.max(0.05, tY - (slot.hitR ?? 0.1) / Math.max(vAt, 0.1));
        T = th; land = posAt(p0, v0, T); hit = true;
      }
    }
  }
  const apexT = Math.max(0, v0[1] / G);
  // 喷口半径随水头增大（大水法高喷 ~3 cm，兽首口中细流 ~1 cm）
  // （tier 的 radius 指盘沿半径，不是喷口半径）
  const r0 = (kind !== 'tier' ? slot.radius : null) ?? Math.min(0.035, 0.008 + 0.0035 * Math.sqrt(h) * (kind === 'vertical' ? 2.2 : 1.4));
  const J = { kind, p0, v0, T, land, level, apexT, r0, height: h, seed, dir, hit, hitFoam: hit && slot.hitFoam !== false, foamB: hit && slot.hitFoam !== false ? 0.55 : 0, outline: pool?.outline || null };
  if (kind === 'spray') {
    // 莲蓬式喷头：一圈细喷丝向外散开
    J.subs = [];
    const n = 9;
    const up = dir, a = Math.abs(up[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = vnorm([up[1] * a[2] - up[2] * a[1], up[2] * a[0] - up[0] * a[2], up[0] * a[1] - up[1] * a[0]]);
    const w = [up[1] * u[2] - up[2] * u[1], up[2] * u[0] - up[0] * u[2], up[0] * u[1] - up[1] * u[0]];
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + seed, spread = i === 0 ? 0 : 0.32;
      const d = vnorm([up[0] + (u[0] * Math.cos(ang) + w[0] * Math.sin(ang)) * spread, up[1] + (u[1] * Math.cos(ang) + w[1] * Math.sin(ang)) * spread, up[2] + (u[2] * Math.cos(ang) + w[2] * Math.sin(ang)) * spread]);
      const sp = speed * (i === 0 ? 1 : 0.86);
      const v = [d[0] * sp, d[1] * sp, d[2] * sp];
      J.subs.push({ v0: v, T: flight(v, level) });
    }
  }
  if (kind === 'tier') {
    // 叠落：喷口在花瓶/水盘中央，水柱落回盘中，再从盘沿四周漫溢成一圈水帘落入池中
    J.rim = slot.rim ?? slot.radius ?? Math.min(1.2, Math.max(0.35, h * 0.22));
    J.lipY = slot.lip ?? p0[1] - 0.12;
    J.bowlT = flight(v0, J.lipY);
    J.overV = 0.35 + 0.08 * Math.sqrt(h);                         // 漫溢水帘的水平初速
    J.fallT = Math.sqrt(2 * Math.max(0.05, J.lipY - level) / G);
  }
  return J;
}

export const posAt = (p0, v, t) => [p0[0] + v[0] * t, p0[1] + v[1] * t - 0.5 * G * t * t, p0[2] + v[2] * t];

// ------------------------------------------------------------------ 管网格
/** R：绕管的边数（细丝 / 远处用 4~6 边） */
function tubeAlong(out, J, v0, t0, t1, rA, rB, type, n, seedOff = 0, offFn = null, R = 8) {
  const base = out.pos.length / 3;
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const s = i / n, t = t0 + (t1 - t0) * s;
    let c = posAt(J.p0, v0, t);
    if (offFn) c = offFn(c, t, s);
    const vel = [v0[0], v0[1] - G * t, v0[2]];
    let T = vnorm(vel);
    if (offFn && prev) T = vnorm([c[0] - prev[0], c[1] - prev[1], c[2] - prev[2]]);
    prev = c;
    const a = Math.abs(T[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
    const U = vnorm([T[1] * a[2] - T[2] * a[1], T[2] * a[0] - T[0] * a[2], T[0] * a[1] - T[1] * a[0]]);
    const W = [T[1] * U[2] - T[2] * U[1], T[2] * U[0] - T[0] * U[2], T[0] * U[1] - T[1] * U[0]];
    const r = rA + (rB - rA) * s;
    for (let k = 0; k <= R; k++) {
      const ang = (k / R) * Math.PI * 2;
      const nx = U[0] * Math.cos(ang) + W[0] * Math.sin(ang), ny = U[1] * Math.cos(ang) + W[1] * Math.sin(ang), nz = U[2] * Math.cos(ang) + W[2] * Math.sin(ang);
      out.pos.push(c[0] + nx * r, c[1] + ny * r, c[2] + nz * r);
      out.nor.push(nx, ny, nz);
      out.jet.push(t, J.T, J.seed + seedOff, type);
      out.jet2.push(s, k / R, r, J.foamB || 0);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < R; k++) {
    const a = base + i * (R + 1) + k, b = a + R + 1;
    out.idx.push(a, a + 1, b, a + 1, b + 1, b); // 逆时针朝外
  }
}

/** 盘沿漫溢的一圈水帘（钟形面）：r(t) = rim + v·t，y(t) = lip − g t²/2 */
function veilBell(out, J, nA = 48, nT = 10) {
  const base = out.pos.length / 3;
  const T = J.fallT;
  for (let i = 0; i <= nT; i++) {
    const s = i / nT, t = T * s;
    const r = J.rim + J.overV * t, y = J.lipY - 0.5 * G * t * t;
    // 切向（向下向外）用于法线：n = (vy, -vr) 旋转到水平向外
    const vr = J.overV, vy = -G * t, l = Math.hypot(vr, vy);
    const nh = -vy / l, ny = vr / l;
    for (let k = 0; k <= nA; k++) {
      const a = (k / nA) * Math.PI * 2;
      const cx = Math.cos(a), cz = Math.sin(a);
      out.pos.push(J.p0[0] + cx * r, y, J.p0[2] + cz * r);
      out.nor.push(cx * nh, ny, cz * nh);
      out.jet.push(t, T, J.seed + 0.5, 3);
      out.jet2.push(s, k / nA, 0.02, 0);
    }
  }
  for (let i = 0; i < nT; i++) for (let k = 0; k < nA; k++) {
    const a = base + i * (nA + 1) + k, b = a + nA + 1;
    out.idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
}

/** 确定性的小随机（按种子） */
const hsh = (x) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/**
 * 竖直高喷顶部的"水冠"翻花：水柱冲到顶点后失速，向四周翻卷、外溢、下坠——
 * 一圈向外翻出再下垂的粗短水瓣（类型 4：白、团块状、边缘破碎），瓣数随水头增加。
 * 每瓣是一段抛物线管：起点在顶点下方一点、贴着水柱，初速水平向外 + 少许上扬。
 */
function crown(out, J, top, nPet, lodK) {
  const h = J.height;
  const cs = Math.min(1, Math.max(0, (h - 1.2) / 3.3));   // 水冠强度：矮喷几乎没有，4.5 m 以上满
  const vh0 = (0.08 + 0.19 * cs) * Math.sqrt(G * h);     // 外翻水平初速（4.5 m 高喷 ≈ 1.8 m/s；r6：矮喷收窄，不撑成伞）
  const drop = (0.1 + 0.06 * cs) * h;                    // 水瓣下垂的高度（之后交给外鞘与水滴）
  for (let i = 0; i < nPet; i++) {
    const a = (i / nPet) * Math.PI * 2 + J.seed * 1.7 + (hsh(J.seed + i) - 0.5) * 0.5;
    const vh = vh0 * (0.6 + 0.6 * hsh(J.seed * 3.1 + i * 1.3));
    const vy = (0.25 + 0.55 * hsh(J.seed * 5.7 + i)) * Math.sqrt(h) * 0.35;
    const p0 = [top[0] + Math.cos(a) * J.r0 * 2, top[1] - 0.015 * h - 0.02 * h * hsh(i * 7.7 + J.seed), top[2] + Math.sin(a) * J.r0 * 2];
    const v = [Math.cos(a) * vh, vy, Math.sin(a) * vh];
    // 下垂 drop 所需时间：p0y + vy t − g t²/2 = p0y − drop
    const tEnd = (vy + Math.sqrt(vy * vy + 2 * G * drop * (0.7 + 0.6 * hsh(i * 3.3 + J.seed)))) / G;
    const rA = J.r0 * (0.9 + 0.6 * cs + (0.5 + 0.5 * cs) * hsh(i + J.seed * 9.1)), rB = J.r0 * (0.6 + 0.3 * cs);
    const n = lodK > 0.7 ? 7 : 5;
    tubeAlong(out, { ...J, p0, T: tEnd }, v, 0, tEnd, rA, rB, 4, n, 0.13 * i, null, lodK > 0.7 ? 5 : 4);
  }
}

/**
 * 所有水柱合并为一个网格（一次 draw call）。
 * lodOf(J)：该股水的细分系数（1 = 近景全细分，< 1 远景减段；缺省全按近景）
 */
export function buildStreams(jets, engine, lodOf = null) {
  const out = { pos: [], nor: [], jet: [], jet2: [], idx: [] };
  const hi = engine.quality.detail >= 1;
  for (const J of jets) {
    const k = lodOf ? lodOf(J) : 1;
    const segs = (len) => Math.max(6, Math.min(64, Math.round(len * 6 * (hi ? 1.5 : 1) * k)));
    const R = k > 0.7 ? (J.r0 >= 0.02 ? 8 : 6) : k > 0.35 ? 5 : 4;
    const sp = Math.hypot(...J.v0);
    if (J.kind === 'vertical') {
      // 上升实心水柱（到顶前 4% 结束，顶部由水冠与水花粒子接管）
      const tTop = J.apexT * 0.96;
      tubeAlong(out, J, J.v0, 0, tTop, J.r0, J.r0 * 1.7, 0, segs(J.height), 0, null, R);
      // 水冠：顶部向四周翻卷下垂的水瓣
      const top = posAt(J.p0, J.v0, J.apexT);
      // 远景（k < 0.5）不做水瓣几何，只靠水冠水滴粒子
      if (J.height > 1.4 && k > 0.5) crown(out, J, top, Math.round(Math.min(20, 5 + J.height * 2.6) * (k > 0.7 ? 1 : 0.5)), k);
      // 回落的外鞘：自顶部向下张开的水幕（稀疏、条纹状）
      const fallR = 0.08 + J.height * 0.1;           // 回落的水像伞一样张开
      const lip = J.height - 0.02;
      const vA = [J.v0[0], 0, J.v0[2]];
      const dropT = Math.sqrt(2 * Math.max(0.1, lip + J.p0[1] - J.level) / G);
      const fake = { ...J, p0: [J.p0[0], J.p0[1] + lip, J.p0[2]] };
      tubeAlong(out, fake, vA, 0.02, dropT * 0.98, J.r0 * 3, fallR, 1, Math.max(5, Math.round(segs(J.height) * 0.6)), 0.37, null, Math.min(R, 6));
    } else if (J.kind === 'tier') {
      // 中央涌泉（落回盘中）+ 回落外鞘 + 盘沿漫溢的水帘
      tubeAlong(out, J, J.v0, 0, J.apexT * 0.94, J.r0 * 1.3, J.r0 * 2.0, 0, segs(J.height), 0, null, R);
      const lip = J.height - 0.02;
      const fake = { ...J, p0: [J.p0[0], J.p0[1] + lip, J.p0[2]] };
      const dropT = Math.sqrt(2 * Math.max(0.1, lip + J.p0[1] - J.lipY) / G);
      tubeAlong(out, fake, [0, 0, 0], 0.02, dropT * 0.97, J.r0 * 3, 0.04 + J.height * 0.05, 1, segs(J.height), 0.37, null, R);
      veilBell(out, J, Math.max(24, Math.round(J.rim * 60 * Math.max(0.5, k))), 10);
    } else if (J.kind === 'spray') {
      for (let i = 0; i < J.subs.length; i++) {
        const S = J.subs[i];
        tubeAlong(out, { ...J, T: S.T }, S.v0, 0, S.T * 0.97, J.r0 * 0.45, J.r0 * 0.9, 2, segs(sp * S.T * 0.5), i * 0.21, null, Math.min(R, 6));
      }
    } else {
      // 抛物线水流：主股（近喷口清亮成束，后段串珠、破碎）
      const n = segs(sp * J.T * 0.5);
      tubeAlong(out, J, J.v0, 0, J.T * 0.985, J.r0, J.r0 * 2.4, 0, n, 0, null, R);
      // 细丝：后半程从主股剥离出的 2~3 缕细水丝（类型 5），沿横向逐渐散开——水柱有体积，不是一根白绳
      if (k > 0.7 && J.r0 >= 0.009 && sp * J.T > 0.8 && !J.hit) {
        const vel = vnorm(J.v0), a = Math.abs(vel[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        const U = vnorm([vel[1] * a[2] - vel[2] * a[1], vel[2] * a[0] - vel[0] * a[2], vel[0] * a[1] - vel[1] * a[0]]);
        const W = [vel[1] * U[2] - vel[2] * U[1], vel[2] * U[0] - vel[0] * U[2], vel[0] * U[1] - vel[1] * U[0]];
        const nF = J.r0 >= 0.02 ? 3 : 2;
        const t0 = J.T * (0.25 + 0.1 * hsh(J.seed));
        for (let f = 0; f < nF; f++) {
          const ang = (f / nF) * Math.PI * 2 + J.seed * 2.3;
          const spread = J.r0 * (5 + 4 * hsh(J.seed + f * 1.9)) + 0.012 * sp * J.T;
          const du = Math.cos(ang), dw = Math.sin(ang);
          const off = (c, t, s) => { const e = s * s * spread; return [c[0] + (U[0] * du + W[0] * dw) * e, c[1] + (U[1] * du + W[1] * dw) * e, c[2] + (U[2] * du + W[2] * dw) * e]; };
          tubeAlong(out, J, J.v0, t0, J.T * (0.9 + 0.08 * hsh(f + J.seed)), J.r0 * 0.38, J.r0 * 0.5, 5, Math.max(5, Math.round(n * 0.45)), 0.71 * (f + 1), off, 3);
        }
      }
    }
  }
  if (!out.pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3));
  geo.setAttribute('jet', new THREE.Float32BufferAttribute(out.jet, 4));
  geo.setAttribute('jet2', new THREE.Float32BufferAttribute(out.jet2, 4));
  geo.setIndex(out.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(out.idx, 1) : new THREE.Uint16BufferAttribute(out.idx, 1));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, streamMaterial(engine));
  mesh.name = 'fountainStreams';
  mesh.renderOrder = 6;
  mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.userData.castShadow = false;
  return mesh;
}

let STREAM_U = null;
/**
 * 水柱材质：受光 MeshStandard（天空反射 + 太阳高光 + 级联阴影 + 大气），预乘 alpha 混合：
 *   颜色 = 漫射（只有夹气的白水才有）× 覆盖率 + 镜面反射 × 覆盖率；alpha = 挡住背景的比例。
 * 清水几乎不挡背景（折射后的背景仍透过来），只叠加天空反射与太阳闪光——所以逆光、侧光下水柱是
 * "亮的、透明的"，不会像普通透明材质那样把背景压暗成一道灰线。远处细于一像素时覆盖率按比例降低。
 */
export function streamMaterial(engine) {
  STREAM_U ||= { uTime: { value: 0 }, uPixK: { value: 0.001 } };
  const mat = proceduralMaterial({
    name: 'fountainStream',
    uniforms: STREAM_U,
    params: { color: 0xffffff, roughness: 0.06, metalness: 0, transparent: true, depthWrite: false, side: THREE.FrontSide },
    vertexHead: /* glsl */`attribute vec4 jet; attribute vec4 jet2; varying vec4 vJet; varying vec4 vJet2; varying float vWK; varying float vPixN; uniform float uPixK;`,
    // 远处细于约 0.9 像素的水柱：管径放宽到 0.9 像素，覆盖率按比例降低（能量守恒，远看不会断成虚线）
    vertexPre: /* glsl */`vJet = jet; vJet2 = jet2;
      float pix = distance(cameraPosition, (modelMatrix * vec4(transformed, 1.0)).xyz) * uPixK;
      float rr = max(jet2.z, 1e-4), rEff = max(rr, pix * 0.9);
      transformed += normal * (rEff - rr);
      vWK = rr / rEff;
      vPixN = rr / max(pix, 1e-6);        // 管半径占几个像素（近景显出水柱内部的纵纹与透明）
      if ((jet.w > 0.5 && jet.w < 1.5) || (jet.w > 3.5 && jet.w < 4.5)) {
        float wob = sin(jet2.y * 37.7 + jet.z * 9.0 + jet.x * 7.0) * 0.5 + sin(jet2.y * 81.0 - jet.x * 13.0 + jet.z) * 0.3;
        float amp = jet.w > 3.5 ? 0.7 : 0.45;
        transformed += normal * rr * wob * amp * (jet.w > 3.5 ? 0.6 + 0.4 * jet2.x : jet2.x);
      }`,
    head: /* glsl */`
      uniform float uTime;
      varying vec4 vJet; varying vec4 vJet2; varying float vWK; varying float vPixN;
      float fsCov = 1.0; float fsFoam = 0.0;`,
    color: /* glsl */`
      float tau = vJet.x, Ttot = max(vJet.y, 0.05), seed = vJet.z, type = vJet.w;
      float s = vJet2.x, ang = vJet2.y;
      float age = tau / Ttot;
      // 沿流向平移的条纹（τ − t：随水流运动），绕管一周有 4~8 条纵纹
      vec2 q = vec2(ang * 7.0 + seed * 13.0, (tau - uTime) * 9.0);
      float st = cgVnoise2(q) * 0.65 + cgVnoise2(q * vec2(2.3, 3.1) + 5.0) * 0.35;
      float ndv = abs(dot(cgN, cgV));
      // 细水柱的轮廓要软（像一股绳，不像玻璃管）
      float soft = smoothstep(0.0, 0.35, ndv);
      // 近景（管径占好几个像素）：水柱是透明的——中间透过背景，只有纵向的细纹和两侧的反光
      float nearK = smoothstep(1.5, 5.0, vPixN);
      // 串珠（瑞利—普拉托失稳）：水流后段沿程断成一串水珠，随水流移动；远看是虚线状的水珠，不是一根白绳
      float bead = cgVnoise2(vec2(seed * 5.3 + ang * 0.7, (tau - uTime) * 34.0)) * 0.7 + cgVnoise2(vec2(seed * 2.1, (tau - uTime) * 71.0)) * 0.3;
      float cov, foam;
      if (type < 0.5) {
        // 实心水柱：近喷口是一股清亮的整水（覆盖满、几乎不挡背景），愈远愈破碎、愈白（夹气）
        float brk = smoothstep(0.3, 0.95, age);
        float holes = smoothstep(0.25 + 0.6 * brk, 0.4 + 0.55 * brk, st + 0.25 * cgVnoise2(q * 4.0 + 9.0));
        cov = mix(0.85, holes, brk) * (0.55 + 0.45 * soft) * (0.75 + 0.25 * st);
        cov *= mix(1.0, smoothstep(0.18, 0.55, bead), smoothstep(0.35, 0.8, age) * 0.85);
        // 近看：纵向细纹（水流表面的条痕）+ 中间更透
        float fil = cgVnoise2(vec2(ang * 23.0 + seed * 3.0, (tau - uTime) * 4.0));
        cov *= mix(1.0, (0.35 + 0.65 * smoothstep(0.35, 0.75, fil)) * (0.55 + 0.45 * (1.0 - soft * 0.7)), nearK);
        foam = clamp(0.06 + 0.8 * brk + 0.3 * (st - 0.5), 0.0, 1.0);
        // r6：细喷口（兽首口中 1–2 cm）的水流离口不远就开始夹气发白——清水段很短，
        // 否则在汉白玉背景前从口到半程完全看不见，读不出"水从口中吐出"
        foam = max(foam, 0.22 * (1.0 - smoothstep(0.012, 0.03, vJet2.z)) * smoothstep(0.0, 0.12, age));
        // 跌水（短落差、水口出流）：一路夹气翻白，像一股股白练落进下一级水槽
        foam = mix(foam, 0.55 + 0.4 * st, vJet2.w);
        cov = mix(cov, (0.45 + 0.55 * smoothstep(0.3, 0.6, st)) * (0.6 + 0.4 * soft), vJet2.w);
      } else if (type < 1.5) {
        // 回落的外鞘：稀疏的纵向水丝（夹气，白）
        float streak = smoothstep(0.55, 0.85, cgVnoise2(vec2(ang * 23.0 + seed * 7.0, (tau - uTime) * 3.0)));
        cov = streak * 0.4 * (1.0 - smoothstep(0.75, 1.0, s)) * smoothstep(0.0, 0.1, s) * soft;
        foam = 0.9;
      } else if (type < 2.5) {
        float brk = smoothstep(0.2, 0.8, age);
        cov = mix(1.0, smoothstep(0.4, 0.7, st), brk) * soft;
        foam = 0.3 + 0.55 * brk;
      } else if (type < 3.5) {
        // 漫溢水帘：上缘是连续的清亮水膜，往下分成一缕缕水丝，底部破碎
        float strands = cgVnoise2(vec2(ang * 140.0 + seed * 7.0, (tau - uTime) * 2.5));
        float strands2 = cgVnoise2(vec2(ang * 330.0 + seed * 3.0, (tau - uTime) * 5.0 + 3.0));
        float cut = mix(0.1, 0.6, smoothstep(0.1, 0.9, s));
        cov = smoothstep(cut, cut + 0.2, strands * 0.7 + strands2 * 0.3) * (1.0 - smoothstep(0.85, 1.0, s));
        cov = max(cov, 1.0 - smoothstep(0.0, 0.2, s));
        foam = 0.2 + 0.6 * s;
      } else if (type < 4.5) {
        // 水冠水瓣：翻滚的白水团，沿瓣破成块、末端散开
        float l1 = cgVnoise2(vec2(ang * 4.0 + seed * 11.0, (tau - uTime) * 16.0));
        float l2 = cgVnoise2(vec2(ang * 11.0 + seed * 3.0, (tau - uTime) * 37.0) + 7.0);
        float lump = l1 * 0.6 + l2 * 0.4;
        float l3 = cgVnoise2(vec2(ang * 3.0 + seed * 7.0, (tau - uTime) * 70.0) + 3.0);
        cov = smoothstep(0.3 + 0.4 * s, 0.52 + 0.35 * s, lump) * (1.0 - smoothstep(0.5, 1.0, s)) * (0.5 + 0.5 * soft) * 0.6;
        cov *= mix(1.0, smoothstep(0.25, 0.6, l3), smoothstep(0.25, 0.7, s));   // 后段碎成水块
        foam = 0.45 + 0.25 * l2;
      } else {
        // 剥离的细丝：一串串细水珠，愈往后愈稀
        cov = smoothstep(0.3 + 0.25 * s, 0.6 + 0.2 * s, bead) * smoothstep(0.0, 0.15, s) * (1.0 - smoothstep(0.75, 1.0, s)) * soft * 0.8;
        foam = 0.55 + 0.3 * s;
      }
      fsCov = clamp(cov * vWK, 0.0, 1.0); fsFoam = foam;
      // 预乘：夹气的白水有漫射，清水几乎没有（只靠反射与透过的背景）
      diffuseColor.rgb = vec3(0.82, 0.85, 0.87) * (0.03 + 0.97 * foam) * fsCov;
      // 挡住背景的比例：清水约 8%（折射暗边），白水约 80%
      // r6：清水的轮廓处折射偏转最大、透过的是别处（多为更暗的池水 / 阴影），按掠射角加一圈暗边——
      // 近看是一根"玻璃棒"：两侧细暗边 + 中间的高光，而不是只剩高光的一缕白线
      float rim = (1.0 - ndv) * (1.0 - foam) * nearK;
      diffuseColor.a = fsCov * (mix(0.08, 0.8, foam) + 0.3 * rim * rim);
      if (fsCov < 0.004) discard;`,
    roughness: /* glsl */`roughnessFactor = mix(0.04, 0.3, fsFoam);`,
  });
  // 天空反射：IBL 在全局被压到 uEnvScale，水面要看到真实天空亮度
  mat.envMapIntensity = 1 / Math.max(0.05, engine.registry.skyEnvScale ?? 0.21);
  // 预乘 alpha 混合：src·1 + dst·(1 − a)；镜面反射按覆盖率缩放；大气内散射也按覆盖率缩放
  mat.blending = THREE.CustomBlending;
  mat.blendEquation = THREE.AddEquation;
  mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = function (shader, r) {
    prev.call(this, shader, r);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        gl_FragColor = vec4(totalDiffuse + totalSpecular * fsCov + totalEmissiveRadiance, diffuseColor.a);`)
      .replace('#include <fog_fragment>', `#include <fog_fragment>
        #ifdef USE_FOG
          gl_FragColor.rgb -= atmoApply(vec3(0.0), vAtmoWorldPos) * (1.0 - fsCov);
        #endif`);
  };
  return mat;
}
export function setStreamTime(t) { if (STREAM_U) STREAM_U.uTime.value = t; }
/** 每个镜头更新"一个像素对应的世界尺寸 / 距离"（细线的最小宽度） */
export function setPixelScale(k) { if (STREAM_U) STREAM_U.uPixK.value = k; }
