// 石狮（清宫式蹲狮）：SDF 雕刻 + 网格化（sculpt/mesher.js），左雄右雌——
//   雄狮右前爪抚绣球，雌狮左前爪抚幼狮；头大、螺旋卷鬃、张口露齿、项圈系铃与缨穗、尾如火焰上卷。
// 名义坐标：米，锦铺（垫布）顶面 y = 0，面朝 +Z；狮身高 ≈ 1.3。须弥座另建（props/parts.js）。
//   const geo = await lionGeometry('m' | 'f', lod)   // 已带 aux（凹处 / 棱边），可直接用石材材质
import * as THREE from 'three';
import { meshSDF } from '../sculpt/mesher.js';
import { sd, smin, smax, Group, mT, mv, rotX, rotY, rotZ, mmul, vnoise3 } from '../sculpt/sdf.js';
import { loadOrBuild } from '../core/cache.js';

export const LION_VERSION = 1;

const P = (f, c, r, k, extra) => ({ f, c, r, k, ...(extra || {}) });
const E = (c, r, k = 0.03, extra) => P((x, y, z) => sd.ellipsoid(x - c[0], y - c[1], z - c[2], r[0], r[1], r[2]), c, Math.max(...r), k, extra);
const ER = (c, m, r, k = 0.03, extra) => {
  const mt = mT(m);
  return P((x, y, z) => { const q = mv(mt, x - c[0], y - c[1], z - c[2]); return sd.ellipsoid(q[0], q[1], q[2], r[0], r[1], r[2]); }, c, Math.max(...r), k, extra);
};
const Cn = (a, b, ra, rb, k = 0.03, extra) => P((x, y, z) => sd.roundCone(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], ra, rb),
  [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + Math.max(ra, rb), k, extra);
const S = (c, r, k = 0.02, extra) => P((x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r, c, r, k, extra);

/** 螺旋卷鬃：一个圆球，外端压出一圈螺旋凹槽 */
function curl(c, n, r, seed) {
  // n = 朝外法线
  const ax = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = [n[1] * ax[2] - n[2] * ax[1], n[2] * ax[0] - n[0] * ax[2], n[0] * ax[1] - n[1] * ax[0]];
  const ul = Math.hypot(...u); u = u.map((v) => v / ul);
  const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const ph = seed * 6.28;
  return P((x, y, z) => {
    const dx = x - c[0], dy = y - c[1], dz = z - c[2];
    let d = Math.hypot(dx, dy, dz) - r;
    if (d > r * 0.6) return d;
    // 螺旋槽：在局部极坐标里 θ 与半径线性相关
    const h = dx * n[0] + dy * n[1] + dz * n[2];
    const a = dx * u[0] + dy * u[1] + dz * u[2], b = dx * v[0] + dy * v[1] + dz * v[2];
    const rr = Math.hypot(a, b) / r, th = Math.atan2(b, a) + ph;
    const sp = Math.sin(th - rr * 9.0);
    const g = Math.max(0, h / r) * (0.5 + 0.5 * sp);
    return d + r * 0.16 * g * g * (rr < 0.95 ? 1 : 0) - r * 0.06 * (1 - rr);
  }, c, r, r * 0.45);
}

export function lionSdf(sex = 'm') {
  const g = new Group([], 0.05);
  const male = sex === 'm';
  // ---------------- 锦铺（垫布）：薄板，前沿下垂
  const pad = P((x, y, z) => sd.roundBox(x, y + 0.035, z + 0.02, 0.34, 0.035, 0.52, 0.02), [0, -0.035, -0.02], 0.65, 0.0);
  // ---------------- 后身：蹲坐
  g.add(E([0, 0.22, -0.28], [0.25, 0.22, 0.24], 0.08));                 // 臀
  for (const s of [-1, 1]) {
    g.add(ER([s * 0.2, 0.24, -0.16], rotX(0.25), [0.12, 0.2, 0.28], 0.07)); // 后腿大腿（盘坐）
    g.add(E([s * 0.21, 0.065, 0.05], [0.085, 0.065, 0.14], 0.05));        // 后爪
    g.add(Cn([s * 0.22, 0.17, -0.05], [s * 0.21, 0.07, 0.02], 0.08, 0.07, 0.04)); // 小腿
  }
  // ---------------- 躯干：前倾上挺
  g.add(ER([0, 0.5, -0.1], rotX(-0.4), [0.21, 0.34, 0.22], 0.08));
  g.add(E([0, 0.64, 0.1], [0.2, 0.22, 0.16], 0.07));                    // 胸
  // ---------------- 前腿与前爪
  const paw = (s, p, lift) => {
    g.add(Cn([s * 0.14, 0.66, 0.12], [s * 0.16, 0.38, 0.24 + lift * 0.02], 0.085, 0.07, 0.04));
    g.add(Cn([s * 0.16, 0.38, 0.24 + lift * 0.02], [p[0], p[1] + 0.05, p[2] - 0.04], 0.07, 0.06, 0.03));
    g.add(E(p, [0.075, 0.055, 0.1], 0.03));
    // 趾缝
    for (const t of [-1, 0, 1]) g.add({ ...Cn([p[0] + t * 0.03, p[1] + 0.02, p[2] + 0.07], [p[0] + t * 0.03, p[1] + 0.06, p[2] + 0.02], 0.008, 0.008, 0.01), sub: true });
    // 爪背卷毛（肘后）
    g.add(E([s * 0.2, 0.47, 0.17], [0.05, 0.07, 0.05], 0.03));
  };
  if (male) {
    // 绣球（带绶带的镂空感：球 + 两道环）
    const bc = [-0.17, 0.12, 0.34];
    g.add(S(bc, 0.12, 0.0));
    g.add(P((x, y, z) => sd.torus(x - bc[0], y - bc[1], z - bc[2], 0.12, 0.018), bc, 0.14, 0.01));
    g.add(P((x, y, z) => { const q = mv(mT(rotZ(Math.PI / 2)), x - bc[0], y - bc[1], z - bc[2]); return sd.torus(q[0], q[1], q[2], 0.12, 0.018); }, bc, 0.14, 0.01));
    g.add(Cn([-0.05, 0.04, 0.42], [-0.17, 0.02, 0.48], 0.025, 0.02, 0.02)); // 绶带
    paw(-1, [-0.17, 0.27, 0.33], 1);
    paw(1, [0.16, 0.055, 0.33], 0);
  } else {
    // 幼狮：仰卧在左爪下
    const cb = [0.18, 0.08, 0.36];
    g.add(ER(cb, rotY(0.5), [0.07, 0.065, 0.13], 0.03));
    g.add(S([0.12, 0.1, 0.46], 0.06, 0.03));
    for (const t of [-1, 1]) g.add(Cn([0.18 + t * 0.03, 0.12, 0.33], [0.2 + t * 0.06, 0.18, 0.36], 0.02, 0.015, 0.02));
    paw(1, [0.18, 0.2, 0.34], 1);
    paw(-1, [-0.16, 0.055, 0.33], 0);
  }
  // ---------------- 项圈 + 铃 + 缨
  const collar = P((x, y, z) => { const q = mv(mT(rotX(-0.45)), x, y - 0.76, z - 0.1); return sd.torus(q[0], q[1], q[2], 0.2, 0.025); }, [0, 0.76, 0.1], 0.24, 0.02);
  g.add(collar);
  g.add(S([0, 0.62, 0.29], 0.06, 0.02));
  g.add({ ...P((x, y, z) => sd.box(x, y - 0.6, z - 0.35, 0.05, 0.006, 0.02), [0, 0.6, 0.35], 0.06, 0.0), sub: true });
  for (const s of [-1, 1]) g.add(Cn([s * 0.06, 0.68, 0.3], [s * 0.09, 0.5, 0.33], 0.02, 0.03, 0.02)); // 缨穗
  // ---------------- 头：大、方，前额隆起
  const hc = [0, 1.0, 0.2];
  g.add(E(hc, [0.2, 0.19, 0.18], 0.06));                                 // 颅
  g.add(E([0, 0.92, 0.33], [0.16, 0.1, 0.1], 0.05));                     // 吻部
  g.add(E([0, 0.97, 0.42], [0.07, 0.055, 0.05], 0.04));                  // 鼻
  for (const s of [-1, 1]) {
    g.add(E([s * 0.04, 0.96, 0.46], [0.025, 0.02, 0.012], 0.0, { sub: true })); // 鼻孔
    g.add(S([s * 0.085, 1.05, 0.35], 0.045, 0.02));                      // 眼球（凸）
    g.add(ER([s * 0.09, 1.1, 0.33], rotZ(-0.3 * s), [0.07, 0.025, 0.04], 0.03)); // 眉弓
    g.add(E([s * 0.13, 0.95, 0.34], [0.06, 0.06, 0.05], 0.04));          // 腮
    g.add(ER([s * 0.17, 1.13, 0.19], rotZ(0.6 * s), [0.05, 0.03, 0.06], 0.02)); // 耳
  }
  g.add(E([0, 0.8, 0.33], [0.12, 0.05, 0.08], 0.04));                    // 下颌
  // 张口：上下唇之间刻出口缝，露出舌与犬齿
  g.add({ ...E([0, 0.865, 0.39], [0.12, 0.035, 0.07], 0.02), sub: true });
  g.add(E([0, 0.855, 0.37], [0.06, 0.02, 0.05], 0.01));                  // 舌
  for (const s of [-1, 1]) g.add(Cn([s * 0.07, 0.9, 0.42], [s * 0.07, 0.86, 0.43], 0.012, 0.006, 0.005)); // 犬齿
  // ---------------- 卷鬃：头后、头顶、颈背成排螺旋卷
  const mc = [0, 0.96, 0.1], mr = [0.27, 0.27, 0.24];
  let k = 0;
  for (let row = 0; row < 7; row++) {
    const el = -0.55 + row * 0.27;              // 仰角（-0.55 颈下 … 1.07 头顶）
    const n = Math.max(4, Math.round(16 * Math.cos(el * 0.8)));
    for (let i = 0; i < n; i++) {
      const az = Math.PI * 0.42 + (i + (row % 2) * 0.5) / n * Math.PI * 1.16; // 从左耳经后脑到右耳（不盖脸）
      const dir = [Math.cos(el) * Math.cos(az), Math.sin(el), -Math.cos(el) * Math.sin(az)];
      // 只保留朝后 / 朝上 / 朝侧的方向
      if (dir[2] > 0.45) continue;
      const c = [mc[0] + dir[0] * mr[0], mc[1] + dir[1] * mr[1], mc[2] + dir[2] * mr[2]];
      g.add(curl(c, dir, 0.052, (k++ * 0.618) % 1));
    }
  }
  g.add(E([0, 0.86, 0.02], [0.24, 0.2, 0.2], 0.08));                     // 鬃团基体
  // 背上鬃：沿脊背向下两列
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) {
      const y = 0.72 - i * 0.12, z = -0.07 - i * 0.09;
      g.add(curl([s * 0.08, y, z], [s * 0.35, 0.3, -0.88], 0.045, (k++ * 0.618) % 1));
    }
  }
  // ---------------- 尾：火焰形，自臀后上卷贴背
  const tail = [[0, 0.18, -0.48], [0, 0.32, -0.52], [0, 0.46, -0.48], [0, 0.56, -0.4]];
  for (let i = 0; i < tail.length; i++) g.add(curl(tail[i], [0, 0.2, -1], 0.08 - i * 0.008, (k++ * 0.618) % 1));
  for (const s of [-1, 1]) g.add(curl([s * 0.08, 0.3, -0.47], [s * 0.6, 0.1, -0.8], 0.06, (k++ * 0.618) % 1));
  // 合成：主体 ∪ 垫布（垫布硬接）；整体再加一层极细的石面麻点
  const sdf = (x, y, z) => {
    let d = g.eval(x, y, z);
    d = Math.min(d, pad.f(x, y, z));
    if (d < 0.02) d += 0.0025 * vnoise3(x * 60, y * 60, z * 60);
    return d;
  };
  return { sdf, bounds: { min: [-0.44, -0.09, -0.68], max: [0.44, 1.3, 0.6] } };
}

/** SDF → 网格 + aux（凹处、棱边）。lod 0 = 近景（~1.2 cm 体素），1 = 中景，2 = 远景 */
export function buildLionGeometry(sex = 'm', lod = 0, detail = 1) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const L = lionSdf(sex);
  const cell = [0.012, 0.026, 0.06][lod] / Math.sqrt(Math.max(0.25, detail));
  const geo = meshSDF(L.sdf, { min: L.bounds.min, max: L.bounds.max, cell, smooth: 1, smoothFactor: 0.45, project: 1, bandScale: 1.6 });
  bakeAux(geo, L.sdf, { aoDist: 0.06, cavDist: 0.012 });
  const ms = typeof performance !== 'undefined' ? Math.round(performance.now() - t0) : 0;
  console.log(`[props] lion ${sex} lod${lod}: ${geo.index.count / 3} tris, ${ms} ms`);
  return geo;
}

/** 烘焙缓存版（generated/props-lion-*.bin；缺失时现场构建） */
export async function lionGeometry(sex = 'm', lod = 0) {
  return loadOrBuild(`props-lion-${sex}-l${lod}-v${LION_VERSION}`, () => buildLionGeometry(sex, lod));
}

function bakeAux(geo, sdf, { aoDist = 0.05, cavDist = 0.01 } = {}) {
  const Pp = geo.attributes.position.array, N = geo.attributes.normal.array;
  const n = Pp.length / 3;
  const aux = new Uint8Array(n * 4), col = new Uint8Array(n * 4);
  const steps = [0.1, 0.25, 0.5, 1.0];
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  for (let i = 0; i < n; i++) {
    const x = Pp[i * 3], y = Pp[i * 3 + 1], z = Pp[i * 3 + 2];
    const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
    let occ = 0, ws = 0;
    for (let s = 0; s < steps.length; s++) {
      const h = steps[s] * aoDist, w = 1 / (1 + s * 0.6);
      occ += w * cl((h - sdf(x + nx * h, y + ny * h, z + nz * h)) / h); ws += w;
    }
    occ /= ws;
    const ground = cl(1 - (y + 0.06) / 0.12) * 0.35;
    const cav = cl(1 - sdf(x + nx * cavDist, y + ny * cavDist, z + nz * cavDist) / cavDist);
    const edge = cl(1 - (-sdf(x - nx * cavDist, y - ny * cavDist, z - nz * cavDist)) / cavDist);
    aux[i * 4] = Math.round(cl(cav * 0.7 + occ * 0.8 + ground) * 255);
    aux[i * 4 + 1] = Math.round(cl(edge * 1.3 - 0.15) * 255);
    aux[i * 4 + 2] = 40; aux[i * 4 + 3] = 0;
    const ao = 1 - cl(occ * 0.9 + ground);
    col[i * 4] = 255; col[i * 4 + 1] = 255; col[i * 4 + 2] = 255; col[i * 4 + 3] = Math.round(ao * 255);
  }
  geo.setAttribute('aux', new THREE.BufferAttribute(aux, 4, true));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return geo;
}
void smin; void smax; void rotY; void mmul;
