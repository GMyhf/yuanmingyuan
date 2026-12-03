// 道具通用构件：矩形旋转体（方形线脚）、须弥座、莲瓣、宝珠、云纹板。
import * as THREE from 'three';
import { M } from './geo.js';

/**
 * 矩形"旋转体"：沿矩形四边扫出线脚轮廓。profile = [[o, y], ...]，o = 相对 (hx, hz) 的外扩量。
 * 四边各自成条（棱角清晰），顶面封口。m 为局部→构件变换。
 */
export function rectLathe(B, profile, hx, hz, m = null, { cap = true, bottom = false } = {}) {
  const P = [], N = [], U = [], I = [];
  const sides = [
    { d: [0, 1], t: [1, 0] }, { d: [1, 0], t: [0, -1] }, { d: [0, -1], t: [-1, 0] }, { d: [-1, 0], t: [0, 1] },
  ];
  // 轮廓法线（2D：外扩方向 o 与 y）
  const pn = profile.map((p, i) => {
    const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)];
    const dy = b[1] - a[1], dox = b[0] - a[0];
    const l = Math.hypot(dy, dox) || 1;
    return [dy / l, -dox / l]; // (外, 上)
  });
  // 拐折处复制顶点：相邻段方向差大于 ~35° 视为硬边
  const segs = [];
  let cur = [profile[0]], curN = [pn[0]];
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1], b = profile[i];
    const ta = [b[0] - a[0], b[1] - a[1]];
    const c = profile[i + 1];
    cur.push(b);
    // 本段法线
    const l = Math.hypot(ta[0], ta[1]) || 1;
    const nSeg = [ta[1] / l, -ta[0] / l];
    curN[curN.length - 1] = curN.length === 1 ? nSeg : curN[curN.length - 1];
    curN.push(nSeg);
    if (c) {
      const tb = [c[0] - b[0], c[1] - b[1]];
      const lb = Math.hypot(tb[0], tb[1]) || 1;
      const cos = (ta[0] * tb[0] + ta[1] * tb[1]) / (l * lb);
      if (cos < 0.82) { segs.push({ pts: cur, ns: curN }); cur = [b]; curN = [[tb[1] / lb, -tb[0] / lb]]; }
    }
  }
  segs.push({ pts: cur, ns: curN });
  // 平滑段内法线：取相邻段法线平均
  for (const s of segs) {
    const sm = s.pts.map((p, i) => {
      const n0 = s.ns[Math.max(0, i)], n1 = s.ns[Math.min(s.ns.length - 1, i + 1)];
      const nx = (n0[0] + n1[0]) / 2, ny = (n0[1] + n1[1]) / 2, l = Math.hypot(nx, ny) || 1;
      return [nx / l, ny / l];
    });
    s.sm = sm;
  }
  for (const sd of sides) {
    const along = sd.d[0] !== 0 ? hz : hx; // 沿边半长
    for (const s of segs) {
      const base = P.length / 3;
      for (let i = 0; i < s.pts.length; i++) {
        const [o, y] = s.pts[i];
        const [no, ny] = s.sm[i];
        const ex = hx + o, ez = hz + o;
        const ha = (sd.d[0] !== 0 ? ez : ex);
        for (const k of [-1, 1]) {
          // 边中点 + 沿边
          const cx = sd.d[0] * ex + sd.t[0] * ha * k, cz = sd.d[1] * ez + sd.t[1] * ha * k;
          P.push(cx, y, cz);
          N.push(sd.d[0] * no, ny, sd.d[1] * no);
          U.push((k + 1) / 2 * along, y);
        }
      }
      for (let i = 0; i < s.pts.length - 1; i++) {
        const a = base + i * 2;
        // 外侧朝向：按 d × up 的顺序保证逆时针
        I.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
  }
  const last = profile[profile.length - 1];
  if (cap) {
    const base = P.length / 3, ex = hx + last[0], ez = hz + last[0], y = last[1];
    P.push(-ex, y, -ez, ex, y, -ez, ex, y, ez, -ex, y, ez); for (let i = 0; i < 4; i++) N.push(0, 1, 0);
    U.push(0, 0, 1, 0, 1, 1, 0, 1);
    I.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  if (bottom) {
    const f = profile[0], base = P.length / 3, ex = hx + f[0], ez = hz + f[0], y = f[1];
    P.push(-ex, y, -ez, ex, y, -ez, ex, y, ez, -ex, y, ez); for (let i = 0; i < 4; i++) N.push(0, -1, 0);
    U.push(0, 0, 1, 0, 1, 1, 0, 1);
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  fixWinding(g);
  B.add(g, m);
  return B;
}

/** 让三角形绕序与顶点法线一致（外侧逆时针） */
export function fixWinding(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, I = g.index.array;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const nx = n[a] + n[b] + n[c], ny = n[a + 1] + n[b + 1] + n[c + 1], nz = n[a + 2] + n[b + 2] + n[c + 2];
    if (fx * nx + fy * ny + fz * nz < 0) { const tmp = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = tmp; }
  }
  g.index.needsUpdate = true;
  return g;
}

/**
 * 须弥座（方形），底在 y=0，返回顶面高度。w×d 为上枋外缘尺寸，h 总高。
 * 线脚自下而上：圭角 → 下枋 → 下枭（覆莲）→ 束腰（带椀花结带浅浮雕）→ 上枭（仰莲）→ 上枋。
 */
export function xumizuo(B, w, d, h, m0 = null, { lotus = true, panels = true } = {}) {
  const hx = w / 2, hz = d / 2;
  const s = h; // 按高度归一的线脚
  const o = Math.min(w, d) * 0.06;
  const prof = [
    [0.02 * s + o * 0.3, 0], [0.02 * s + o * 0.3, 0.1 * s],           // 圭角
    [-0.005 * s, 0.1 * s], [-0.005 * s, 0.11 * s], [0.0, 0.115 * s], [0.0, 0.25 * s], // 下枋
    [-0.01 * s, 0.26 * s], [-0.06 * s, 0.33 * s], [-0.1 * s, 0.36 * s],              // 下枭
    [-0.12 * s, 0.37 * s], [-0.12 * s, 0.6 * s],                                    // 束腰
    [-0.1 * s, 0.61 * s], [-0.06 * s, 0.65 * s], [-0.01 * s, 0.72 * s], [0, 0.74 * s], // 上枭
    [0.0, 0.75 * s], [0.0, 0.985 * s], [-0.008 * s, 1.0 * s],                        // 上枋
  ];
  rectLathe(B, prof, hx, hz, m0);
  const mm = (x, y, z, ry = 0, sc = 1, rx = 0, rz = 0) => (m0 ? m0.clone().multiply(M(x, y, z, ry, sc, rx, rz)) : M(x, y, z, ry, sc, rx, rz));
  // 四个立面：法线 (nx, nz)、面到中心距离 off、沿面半长 ext、沿面切向 (tx, tz)
  const faces = [[0, 1, hz, hx], [0, -1, hz, hx], [1, 0, hx, hz], [-1, 0, hx, hz]].map(([nx, nz, off, ext]) => ({ nx, nz, off, ext, tx: nz, tz: -nx, ry: Math.atan2(nx, nz) }));
  // 束腰浅浮雕：每面中央一个椀花结带（花结 + 两侧飘带），长面再加两个；转角马蹄柱
  if (panels) {
    const yC = 0.485 * s, ph = 0.16 * s, inset = 0.12 * s;
    for (const f of faces) {
      const L = f.ext - inset;
      const n = L > 0.9 ? 3 : 1;
      const d = f.off - inset + 0.004 * s;
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : (i - 1) * L * 0.62;
        const px = f.nx * d + f.tx * t, pz = f.nz * d + f.tz * t;
        const sc = Math.min(1, L * 1.2);
        B.sphere(1, mm(px, yC, pz, f.ry, [0.06 * s * sc, ph * 0.38, 0.022 * s]), { ws: 10, hs: 6 });
        for (const k of [-1, 1]) {
          const q = 0.12 * s * sc;
          B.sphere(1, mm(px + f.tx * k * q, yC - ph * 0.08, pz + f.tz * k * q, f.ry, [0.09 * s * sc, ph * 0.1, 0.012 * s], 0, k * 0.25), { ws: 8, hs: 4 });
        }
      }
      // 转角马蹄柱（束腰两端的竖条）
      for (const k of [-1, 1]) {
        const t = k * (f.ext - inset - 0.02 * s);
        B.box(0.05 * s, 0.22 * s, 0.012 * s, mm(f.nx * d + f.tx * t, yC, f.nz * d + f.tz * t, f.ry));
      }
    }
  }
  // 莲瓣：上枭仰莲、下枭覆莲——沿四边密排、相互叠压的扁椭球，随枭面倾斜
  if (lotus) {
    for (const [tilt, y0] of [[-0.55, 0.675 * s], [0.55, 0.305 * s]]) {
      for (const f of faces) {
        const ext = f.ext - 0.05 * s;
        const np = Math.max(3, Math.round((ext * 2) / (0.13 * s)));
        const w = (ext * 2) / np;
        for (let i = 0; i < np; i++) {
          const t = -ext + (i + 0.5) * w;
          const d = f.off - 0.06 * s;
          B.sphere(1, mm(f.nx * d + f.tx * t, y0, f.nz * d + f.tz * t, f.ry, [w * 0.56, 0.05 * s, 0.028 * s], tilt), { ws: 8, hs: 5 });
        }
      }
    }
  }
  return h;
}

/** 圆形须弥座（旋转体，用于缸座、日晷座、香炉座） */
export function roundXumizuo(B, r, h, seg = 32, m = null) {
  const s = h;
  B.lathe([
    [0.001, 0], [r + 0.02 * s, 0], [r + 0.02 * s, 0.1 * s], [r, 0.11 * s], [r, 0.25 * s],
    [r - 0.02 * s, 0.27 * s], [r - 0.08 * s, 0.34 * s], [r - 0.12 * s, 0.37 * s], [r - 0.12 * s, 0.6 * s],
    [r - 0.08 * s, 0.63 * s], [r - 0.02 * s, 0.7 * s], [r, 0.74 * s], [r, 0.985 * s], [r - 0.01 * s, s], [0.001, s],
  ], seg, m);
  return h;
}

/** 宝珠 / 火焰珠顶 */
export function finial(B, r, m) {
  B.lathe([[0.001, 0], [r * 0.55, 0], [r * 0.4, r * 0.25], [r * 0.85, r * 0.6], [r, r * 1.0], [r * 0.85, r * 1.45], [r * 0.4, r * 1.85], [0.001, r * 2.05]], 14, m);
}

/** 正多边形攒尖小顶（灯罩、亭式香炉顶）：n 边、底半径 r、高 h，翼角微翘 */
export function miniRoof(B, n, r, h, m, { flare = 0.12, thick = 0.06 } = {}) {
  const prof = [];
  const K = 7;
  for (let i = 0; i <= K; i++) {
    const t = i / K;
    // 凹曲屋面：r(t) 先快后慢
    const rr = r * (1 - Math.pow(t, 0.62));
    const y = h * t + (1 - t) * flare * h * Math.pow(1 - t, 3) * 0 + thick;
    prof.push([rr, y]);
  }
  // 檐口
  B.prism(n, r * 1.0, r * 1.0, thick, m, { rot: 0 });
  // 屋面：用多棱的 lathe（段数 = n，平面法线）
  const g = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(Math.max(1e-3, a), b)), n, Math.PI / n);
  B.add(g, m, { flat: true });
  // 翼角（每角一个上翘的小尖）
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.PI / n;
    const x = Math.sin(a) * r * 1.02, z = Math.cos(a) * r * 1.02;
    const mm = m.clone().multiply(M(x, thick * 0.8, z, a, [r * 0.06, r * 0.06, r * 0.22], -0.55));
    B.add(new THREE.ConeGeometry(1, 1, 5).rotateX(Math.PI / 2), mm);
  }
}
