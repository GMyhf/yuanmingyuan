// 西洋楼建筑元素：檐口线脚（沿平面路径扫掠）、栏杆（宝瓶 + 望柱 + 顶饰）、台阶、台基、
// 墙体（带窗洞）、立面开间生成器。局部坐标：y 向上，罗盘 -Z 北；平面路径按俯视顺时针给出
// （rectPath 的顺序），sweep 的 outward=+1 即朝外。
import * as THREE from 'three';
import { box, boxC, sweep, rectPath, surface, lathe, extrudeOutline, lerp, clamp, hash3 } from './geom.js';
import { balusterGeometry, finialGeometry, finial, windowSurround, pilaster, raisedPanel, rosette, shell, cScroll, cartouche, garland, sg } from './ornament.js';

const M4 = () => new THREE.Matrix4();

// ------------------------------------------------------------------ 线脚剖面 [out, up, cav, edge, sharp]
/** 完整檐部（额枋 + 檐壁 + 檐口）：H 总高，P 出挑 */
export function entablatureProfile(H, P, o = {}) {
  const back = o.back ?? -0.3;
  const pr = [[back, 0, 0.5, 0, true], [0.05 * P, 0, 0.6, 0.3, true], [0.05 * P, 0.1 * H, 0.1, 0.3, true], [0.09 * P, 0.11 * H, 0.2, 0.4, true], [0.09 * P, 0.22 * H, 0.1, 0.4, true], [0.12 * P, 0.24 * H, 0.2, 0.4, true],
    [0.12 * P, 0.3 * H, 0.2, 0.4, true], [0.02 * P, 0.32 * H, 0.5, 0, true], [0.02 * P, 0.56 * H, 0.1, 0, true]];
  // 托饰线（ovolo）
  for (let i = 0; i <= 4; i++) { const t = i / 4; pr.push([lerp(0.02, 0.28, Math.sin(t * Math.PI / 2)) * P, lerp(0.56, 0.66, t) * H, 0.3, 0.1]); }
  pr.push([0.3 * P, 0.66 * H, 0.4, 0.2, true], [0.3 * P, 0.71 * H, 0.4, 0.2, true]);
  // 檐口（corona）底面 + 立面
  pr.push([0.86 * P, 0.72 * H, 0.55, 0.2, true], [0.86 * P, 0.85 * H, 0.05, 0.5, true]);
  // 枭混（cyma recta）
  for (let i = 1; i <= 5; i++) { const t = i / 5; pr.push([lerp(0.86, 1.0, t) * P, lerp(0.85, 0.98, t) * H + Math.sin(t * Math.PI * 2) * 0.02 * H, 0.1, 0.2]); }
  pr.push([P, H, 0.1, 0.6, true], [back, H, 0.1, 0, true]);
  return pr;
}
/** 只有檐口（无额枋/檐壁） */
export function corniceProfile(H, P) {
  const pr = [[-0.3, 0, 0.5, 0, true], [0.05 * P, 0, 0.5, 0.3, true], [0.05 * P, 0.15 * H, 0.2, 0.3, true]];
  for (let i = 0; i <= 4; i++) { const t = i / 4; pr.push([lerp(0.05, 0.4, Math.sin(t * Math.PI / 2)) * P, lerp(0.15, 0.4, t) * H, 0.3, 0.1]); }
  pr.push([0.85 * P, 0.45 * H, 0.55, 0.2, true], [0.85 * P, 0.7 * H, 0.05, 0.5, true]);
  for (let i = 1; i <= 4; i++) { const t = i / 4; pr.push([lerp(0.85, 1.0, t) * P, lerp(0.7, 0.95, t) * H, 0.1, 0.2]); }
  pr.push([P, H, 0.1, 0.6, true], [-0.3, H, 0.1, 0, true]);
  return pr;
}
/** 勒脚 / 台基线脚（自下而上外凸 → 收进） */
export function plinthProfile(H, P) {
  return [[-0.3, 0, 0.6, 0, true], [P, 0, 0.6, 0.2, true], [P, 0.55 * H, 0.1, 0.4, true], [0.75 * P, 0.62 * H, 0.2, 0.3], [0.45 * P, 0.8 * H, 0.2, 0.2], [0.1 * P, 0.95 * H, 0.3, 0.2, true], [0.1 * P, H, 0.3, 0, true], [-0.3, H, 0.3, 0, true]];
}
/** 腰线（束带） */
export function bandProfile(H, P) {
  return [[-0.3, 0, 0.5, 0, true], [0.4 * P, 0, 0.5, 0.2, true], [P, 0.3 * H, 0.1, 0.4], [P, 0.75 * H, 0.1, 0.5, true], [0.6 * P, H, 0.1, 0.3, true], [-0.3, H, 0.1, 0, true]];
}

export function moulding(mb, profile, path, y, o = {}) { sweep(mb, profile, path, y, { closed: o.closed ?? true, outward: o.outward ?? 1, streak: o.streak ?? 0.3 }); }

// ------------------------------------------------------------------ 栏杆
/**
 * 宝瓶栏杆沿平面折线 path（[[x,z]...]，局部），基底高 y0（可为函数 (x,z)→y 适配楼梯），高 H。
 * o: { closed, postEvery (m), finial:'urn'|'pine'|'ball'|null, finialEvery (每 n 根望柱放一个), detail,
 *      mat, spacing, solid: true → 实心栏板（雕花镶板）代替宝瓶 }
 */
export function balustrade(B, path, y0, H, o = {}) {
  const d = o.detail ?? 1;
  const mat = o.mat || 'marble';
  const mb = B.m(mat);
  const closed = !!o.closed;
  const yAt = typeof y0 === 'function' ? y0 : () => y0;
  const pw = o.postW ?? H * 0.3;
  const railH = H * 0.14, plH = H * 0.12, rw = pw * 0.75;
  const spacing = o.spacing ?? H * 0.28;
  const bh = H - railH - plH;
  const segs = closed ? path.length : path.length - 1;
  const bal = balusterGeometry(1, d, o.balStyle || 'vase');
  const fin = o.finial ? finialGeometry(1, o.finial, d * 0.7) : null;
  let postIdx = 0;
  const post = (x, z, ang) => {
    const y = yAt(x, z);
    mb.push(); mb.translate(x, y, z); mb.rotateY(ang);
    box(mb, [-pw * 0.6, 0, -pw * 0.6], [pw * 0.6, plH, pw * 0.6], 0.01, [0.3, 0.3, 0.3, 0]);
    box(mb, [-pw / 2, plH, -pw / 2], [pw / 2, H - railH * 0.6, pw / 2], 0.01, [0.1, 0.4, 0.4, 0]);
    box(mb, [-pw * 0.62, H - railH * 0.6, -pw * 0.62], [pw * 0.62, H, pw * 0.62], pw * 0.08, [0.1, 0.5, 0.3, 0]);
    if (d > 0.4) { for (const [rx, rz, ra] of [[0, pw / 2, 0], [0, -pw / 2, Math.PI]]) { mb.push(); mb.translate(rx, plH + (H - railH - plH) * 0.5, rz); mb.rotateY(ra); rosette(mb, pw * 0.25, { detail: 0.3, petals: 6 }); mb.pop(); } }
    mb.pop();
    if (fin && postIdx % (o.finialEvery ?? 1) === 0) {
      const s = o.finialH ?? H * 0.9;
      B.addInstance(`fin:${o.finial}:${mat}`, fin, M4().makeTranslation(x, y + H, z).multiply(M4().makeRotationY(ang)).multiply(M4().makeScale(s, s, s)), mat);
    }
    postIdx++;
  };
  for (let s = 0; s < segs; s++) {
    const a = path[s], b = path[(s + 1) % path.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.05) continue;
    const ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    const nPost = Math.max(1, Math.round(L / (o.postEvery ?? 3.2)));
    for (let p = 0; p < nPost; p++) {
      const t0 = p / nPost, t1 = (p + 1) / nPost;
      const x0 = lerp(a[0], b[0], t0), z0 = lerp(a[1], b[1], t0), x1 = lerp(a[0], b[0], t1), z1 = lerp(a[1], b[1], t1);
      post(x0, z0, ang);
      if (p === nPost - 1 && !closed && s === segs - 1) post(x1, z1, ang);
      const y0a = yAt(x0, z0), y1a = yAt(x1, z1);
      const l = Math.hypot(x1 - x0, z1 - z0);
      const sl = (y1a - y0a) / l;
      // 底座 & 扶手（倾斜段用剪切矩阵）
      const shear = M4().set(1, 0, 0, 0, sl, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
      mb.push(); mb.translate(x0, y0a, z0); mb.rotateY(ang); mb.apply(shear);
      box(mb, [pw / 2, 0, -rw * 0.55], [l - pw / 2, plH, rw * 0.55], 0.01, [0.3, 0.3, 0.2, 0]);
      box(mb, [pw / 2, H - railH, -rw * 0.5], [l - pw / 2, H - railH * 0.35, rw * 0.5], 0.01, [0.2, 0.4, 0.3, 0]);
      box(mb, [pw / 2, H - railH * 0.35, -rw * 0.62], [l - pw / 2, H - railH * 0.05, rw * 0.62], rw * 0.12, [0.1, 0.5, 0.3, 0]);
      if (o.solid) {
        // 实心雕花栏板
        box(mb, [pw / 2, plH, -rw * 0.3], [l - pw / 2, H - railH, rw * 0.3], 0.01, [0.2, 0.2, 0.3, 0]);
        if (d > 0.35) for (const sd of [1, -1]) {
          mb.push(); mb.translate(l / 2, plH + bh / 2, sd * rw * 0.3); if (sd < 0) mb.rotateY(Math.PI);
          raisedPanel(mb, -(l - pw) / 2 + 0.06, -bh / 2 + 0.05, (l - pw) / 2 - 0.06, bh / 2 - 0.05, { fp: 0.03, scrolls: d > 0.6 && l > 1.2, rosette: d <= 0.6 || l <= 1.2, detail: 0.4 });
          mb.pop();
        }
      }
      mb.pop();
      if (!o.solid) {
        const nb = Math.max(1, Math.floor((l - pw) / spacing));
        for (let k = 0; k < nb; k++) {
          const t = (pw / 2 + (k + 0.5) * ((l - pw) / nb)) / l;
          const x = lerp(x0, x1, t), z = lerp(z0, z1, t), y = lerp(y0a, y1a, t);
          B.addInstance(`bal:${mat}:${o.balStyle || 'vase'}`, bal, M4().makeTranslation(x, y + plH, z).multiply(M4().makeRotationY(ang)).multiply(M4().makeScale(bh, bh, bh)), mat);
        }
      }
    }
  }
}

// ------------------------------------------------------------------ 台阶 / 台基
/**
 * 直跑台阶：起点（底）中心 (x,z)，朝 dir 方向（罗盘方位：上行方向的反方向为正面），宽 w，
 * 自 y0 升到 y1，踏步高 rise ≈ 0.15。局部：沿 -Z 上行（台阶正面朝 +Z）。
 * 实现：在当前变换下沿 -Z 生成，调用者负责 push/translate/rotate。
 */
export function stairs(mb, w, y0, y1, o = {}) {
  const rise = o.rise ?? 0.15, tread = o.tread ?? 0.34;
  const n = Math.max(1, Math.round((y1 - y0) / rise));
  const h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    box(mb, [-w / 2, y0, -(i + 1) * tread], [w / 2, y0 + (i + 1) * h, -i * tread + 0.03], 0.01, [0.1, 0.5, 0.2, 5.1]);
  }
  // 垂带（两侧斜石）
  if (o.cheeks !== false) {
    const cw = o.cheekW ?? 0.45;
    for (const s of [-1, 1]) {
      const x0 = s > 0 ? w / 2 : -w / 2 - cw, x1 = s > 0 ? w / 2 + cw : -w / 2;
      const L = n * tread;
      const outline = [[0, y0], [0, y0 + h + 0.12], [L, y1 + 0.12], [L + 0.4, y1 + 0.12], [L + 0.4, y0]];
      mb.push(); mb.translate(x1, 0, 0); mb.rotateY(-Math.PI / 2);
      // 在 (z 方向 = L 轴, y) 平面内挤出，宽 cw 沿 -x
      extrudeOutline(mb, outline.map(([a, b]) => [a, b]), cw, { aux: [0.1, 0.4, 0.2, 0], auxSide: [0.2, 0.5, 0.2, 0] });
      mb.pop();
      void x0;
    }
  }
  return n * tread;
}

/** 台基：矩形 [x0,x1]×[z0,z1]，y 从 yb 到 yt，带上下线脚与阶条石；顶面铺地（paving 标记） */
export function platform(mb, x0, z0, x1, z1, yb, yt, o = {}) {
  const P = o.proj ?? 0.12;
  box(mb, [x0, yb, z0], [x1, yt - 0.18, z1], 0.01, [0.1, 0.2, 0.3, 3.045]);
  // 顶部阶条石 + 铺地
  box(mb, [x0 - P * 0.6, yt - 0.18, z0 - P * 0.6], [x1 + P * 0.6, yt, z1 + P * 0.6], 0.03, [0.05, 0.5, 0.1, 5.09]);
  if (o.base !== false) {
    const path = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    moulding(mb, plinthProfile(Math.min(0.5, (yt - yb) * 0.3), P), path, yb, { closed: true });
  }
}

// ------------------------------------------------------------------ 墙体 + 窗洞
/** 拱形洞口上部的扇形平面填充（法线 +Z） */
function fanFill(mb, cx, ySpring, cy, R, archA, z, aux, n = 14) {
  const c = mb.v(cx, ySpring, z, 0, 0, 1, aux);
  const base = mb.count;
  for (let i = 0; i <= n; i++) { const a = archA(i / n); mb.v(cx + R * Math.cos(a), cy + R * Math.sin(a), z, 0, 0, 1, aux); }
  for (let i = 0; i < n; i++) mb.t(c, base + i + 1, base + i);
}

/**
 * 一段带洞口的墙（正面朝 +Z，墙面在 z=0，厚 T 向 -Z）：x0..x1, y0..y1。
 * holes: [{x0,x1,y0,y1, top:'rect'|'arch'|'seg', kind:'window'|'door'|'niche'|'open', depth}]
 * 洞口内：窗 → 退进 0.25 的玻璃窗；门 → 门扇；niche → 浅龛；open → 穿透（深色）。
 */
export function wallWithHoles(B, x0, x1, y0, y1, T, holes, o = {}) {
  const mat = o.mat || 'marble';
  const mb = B.m(mat);
  const aux = o.aux || [0.05, 0.1, 0.4, 3.045];
  const hs = holes.slice().sort((a, b) => a.x0 - b.x0);
  let cx = x0;
  for (const h of hs) {
    if (h.x0 > cx) box(mb, [cx, y0, -T], [h.x0, y1, 0], 0, aux);
    // 洞口下、上
    if (h.y0 > y0) box(mb, [h.x0, y0, -T], [h.x1, h.y0, 0], 0, aux);
    const w = h.x1 - h.x0;
    const top = h.top || 'rect';
    let ySpring = h.y1, R = 0, cy = h.y1, a0 = 0;
    if (top === 'arch') { R = w / 2; cy = h.y1; }
    else if (top === 'seg') { R = w * 0.75; cy = h.y1 - Math.sqrt(R * R - (w / 2) ** 2); a0 = Math.asin(w / 2 / R); }
    const archTop = top === 'arch' ? h.y1 + R : top === 'seg' ? cy + R : h.y1;
    // 弧线参数：u 0→1 从左到右越过拱顶
    const archA = (u) => (top === 'arch' ? Math.PI * (1 - u) : Math.PI / 2 + a0 - 2 * a0 * u);
    if (archTop < y1) {
      if (top === 'rect') box(mb, [h.x0, h.y1, -T], [h.x1, y1, 0], 0, aux);
      else {
        // 拱肩：矩形减去圆弧（简单多边形，挤出厚 T）
        const n = 14, cxh = h.x0 + w / 2;
        const poly = [[h.x1, ySpring], [h.x1, y1], [h.x0, y1], [h.x0, ySpring]];
        for (let i = 1; i < n; i++) { const a = archA(i / n); poly.push([cxh + R * Math.cos(a), cy + R * Math.sin(a)]); }
        mb.push(); mb.translate(0, 0, -T); extrudeOutline(mb, poly, T, { aux, auxSide: [0.35, 0.2, 0.2, 0] }); mb.pop();
        // 券底（拱腹）
        surface(mb, (u, v, out2) => {
          const a = archA(u);
          out2[0] = cxh + R * Math.cos(a); out2[1] = cy + R * Math.sin(a); out2[2] = -T * v;
        }, 12, 1, { flip: true, aux: [0.4, 0.2, 0.2, 0] });
      }
    }
    // 洞口填充
    const dep = h.depth ?? 0.28;
    const kind = h.kind || 'window';
    const fillTop = top === 'rect' ? h.y1 : archTop;
    if (kind === 'window' || kind === 'door') {
      const mk = kind === 'window' ? 'window' : 'door';
      const fm = B.m(mk);
      // 竖直平面（矩形 + 半圆头）
      if (top === 'rect') fm.quadP([h.x0, h.y0, -dep], [h.x1, h.y0, -dep], [h.x1, h.y1, -dep], [h.x0, h.y1, -dep], [0.1, 0, 0, 0]);
      else {
        fm.quadP([h.x0, h.y0, -dep], [h.x1, h.y0, -dep], [h.x1, ySpring, -dep], [h.x0, ySpring, -dep], [0.1, 0, 0, 0]);
        fanFill(fm, h.x0 + w / 2, ySpring, cy, R, archA, -dep, [0.1, 0, 0, 0]);
      }
      // 内框 / 窗台石
      box(mb, [h.x0, h.y0, -dep - 0.02], [h.x1, h.y0 + 0.06, 0.02], 0.01, [0.3, 0.3, 0.2, 0]);
    } else if (kind === 'open') {
      B.m('dark').quadP([h.x0, h.y0, -T + 0.01], [h.x1, h.y0, -T + 0.01], [h.x1, fillTop, -T + 0.01], [h.x0, fillTop, -T + 0.01]);
    } else if (kind === 'niche') {
      mb.quadP([h.x0, h.y0, -dep], [h.x1, h.y0, -dep], [h.x1, ySpring, -dep], [h.x0, ySpring, -dep], [0.55, 0, 0, 0]);
      if (top !== 'rect') {
        // 半穹（龛顶）
        surface(mb, (u, v, out2) => {
          const a = archA(u), ph = v * Math.PI / 2;
          out2[0] = h.x0 + w / 2 + R * Math.cos(a) * Math.cos(ph); out2[1] = cy + R * Math.sin(a) * Math.cos(ph) + (ySpring - cy) * 0; out2[2] = -dep * Math.sin(ph);
        }, 12, 5, { flip: true, aux: (u, v) => [0.35 + 0.3 * v, 0, 0.1, 0] });
      }
    }
    cx = h.x1;
  }
  if (cx < x1) box(mb, [cx, y0, -T], [x1, y1, 0], 0, aux);
}

/**
 * 立面生成器（正面 +Z，墙面 z=0）。
 * spec: { x0, x1, y0, T, bays:[宽...], storeys:[{ h, order, pil:{w,p,panel}, win:{w,h,sill,top,crown,apron,kind}, ent:{H,P}, inlay:bool, pilEvery }],
 *         detail, skipBays:{storey:[i...]}, door:{bay, storey, w, h} }
 * 返回 { yTop, pilXs }
 */
export function facade(B, spec) {
  const d = spec.detail ?? 1;
  const mb = B.m(spec.mat || 'marble');
  const xs = [spec.x0];
  for (const w of spec.bays) xs.push(xs[xs.length - 1] + w);
  let y = spec.y0;
  for (let s = 0; s < spec.storeys.length; s++) {
    const st = spec.storeys[s];
    const yTopWall = y + st.h;
    const holes = [];
    for (let b = 0; b < spec.bays.length; b++) {
      const cx = (xs[b] + xs[b + 1]) / 2;
      const win = (st.bayWin && st.bayWin[b]) || st.win;
      if (!win || (st.skip && st.skip.includes(b))) continue;
      const ww = win.w, wh = win.h;
      const top = win.top || 'rect';
      const yb = y + (win.sill ?? 0.6);
      const yt = yb + wh - (top === 'arch' ? ww / 2 : top === 'seg' ? ww * 0.17 : 0);
      holes.push({ x0: cx - ww / 2, x1: cx + ww / 2, y0: yb, y1: yt, top, kind: win.kind || 'window' });
      if (d > 0.15) windowSurround(mb, cx - ww / 2, yb, cx + ww / 2, yt, { top, crown: win.crown, apron: win.apron, fw: win.fw ?? ww * 0.14, fp: 0.1, detail: d });
    }
    wallWithHoles(B, spec.x0, spec.x1, y, yTopWall, spec.T ?? 0.8, holes, { mat: spec.mat });
    // 壁柱
    const pil = st.pil;
    if (pil) {
      const every = st.pilEvery ?? 1;
      for (let i = 0; i < xs.length; i += every) {
        const px = xs[i];
        const inset = i === 0 ? pil.w / 2 : i === xs.length - 1 ? -pil.w / 2 : 0;
        const doubled = pil.double && (i === 0 || i === xs.length - 1);
        pilaster(mb, px + inset, y, yTopWall, pil.w, pil.p, { order: st.order, panel: pil.panel, flutes: pil.flutes, detail: d });
        if (doubled) pilaster(mb, px + inset * 3.2, y, yTopWall, pil.w, pil.p * 0.6, { order: st.order, panel: pil.panel, detail: d * 0.7 });
      }
    }
    // 琉璃嵌饰：有窗的开间在窗两侧做竖条，无窗开间整幅（谐奇趣底层的五彩琉璃方格）
    if (st.inlay) {
      for (let b = 0; b < spec.bays.length; b++) {
        let win = (st.bayWin && st.bayWin[b]) || st.win;
        if (st.skip && st.skip.includes(b)) win = null;
        const cx = (xs[b] + xs[b + 1]) / 2;
        const edge = (pil ? pil.w / 2 : 0) + 0.16;
        const spans = [];
        if (!win) spans.push([xs[b] + edge, xs[b + 1] - edge]);
        else {
          const half = win.w / 2 + (win.fw ?? win.w * 0.14) + 0.12;
          spans.push([xs[b] + edge, cx - half], [cx + half, xs[b + 1] - edge]);
        }
        for (const [xa, xb] of spans) {
          if (xb - xa < 0.3) continue;
          const ya = y + 0.7, yb2 = yTopWall - 0.6;
          B.m('inlay').quadP([xa, ya, 0.025], [xb, ya, 0.025], [xb, yb2, 0.025], [xa, yb2, 0.025], [0, 0, 0, 0]);
          raisedPanel(mb, xa - 0.09, ya - 0.09, xb + 0.09, yb2 + 0.09, { fp: 0.06, fw: 0.09 });
        }
      }
    }
    // 檐部（每层顶）
    if (st.ent) {
      const path = [[spec.x1 + 0.0, 0], [spec.x0 - 0.0, 0]];
      // 正面一段：沿 -X 方向走，outward = 右 = +Z
      const pr = st.ent.full ? entablatureProfile(st.ent.H, st.ent.P) : bandProfile(st.ent.H, st.ent.P);
      sweep(mb, pr, [[spec.x0 - (st.ent.ext ?? 0.4), 0], [spec.x1 + (st.ent.ext ?? 0.4), 0]], yTopWall, { closed: false, outward: -1, caps: true });
      void path;
    }
    y = yTopWall + (st.ent ? st.ent.H : 0);
  }
  return { yTop: y, xs };
}

export { box, boxC, sweep, rectPath, lerp, clamp, hash3, finial, shell, cScroll, cartouche, garland, rosette, raisedPanel, pilaster, sg };
