// 修剪造型树（西洋楼园林构件）：圆锥、球、塔形叠层、伞形分层（大水法前的"多层圆盘"）、
// 圆柱、矮绿篱。几何为带细碎起伏的 lathe 体（确定性噪声），统一用 topiary 材质实例化。
// 局部：底 y=0（含短树干），沿 +Y，单位米，按 1 m 高度归一后由实例矩阵缩放。
import * as THREE from 'three';
import { MeshBuilder, surface, lathe, fbm3, lerp, clamp } from './geom.js';
import { sg } from './ornament.js';

const cache = new Map();

/** 一个带噪声起伏的旋转体：prof(t) → 半径（t∈[0,1] 自下而上），高度 y0..y1 */
function blob(mb, y0, y1, prof, d, seed, rough = 0.06) {
  const nu = sg(d, 14, 30), nv = sg(d, 8, 22);
  surface(mb, (u, v, out) => {
    const a = u * Math.PI * 2, y = lerp(y0, y1, v);
    let r = prof(v);
    const n = fbm3(Math.cos(a) * 2.2 + seed, y * 3.0, Math.sin(a) * 2.2 - seed, 3) - 0.5;
    r = Math.max(0.0005, r * (1 + rough * 2 * n));
    out[0] = r * Math.sin(a); out[1] = y + (v > 0.98 ? 0 : n * rough * 0.2); out[2] = r * Math.cos(a);
  }, nu, nv, { closedU: true, aux: (u, v) => [0, 0, 0, 0] });
}

/** 修剪树几何（高 1 m 归一）。kind: 'cone' | 'sphere' | 'tiered' | 'umbrella' | 'column' | 'ball2' */
export function topiaryGeometry(kind, detail = 1, variant = 0) {
  const key = `${kind}:${detail}:${variant}`;
  if (cache.has(key)) return cache.get(key);
  const mb = new MeshBuilder();
  const seed = variant * 3.7 + 1.3;
  const d = detail;
  switch (kind) {
    case 'cone': // 圆锥（谐奇趣楼前、远瀛观两侧）
      blob(mb, 0.04, 1.0, (v) => 0.26 * Math.pow(1 - v, 0.95) * (1 - 0.1 * Math.exp(-v * 20)) + 0.01, d, seed, 0.05);
      break;
    case 'sphere':
      blob(mb, 0.1, 1.0, (v) => 0.45 * Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2)) + 0.005, d, seed, 0.05);
      break;
    case 'tiered': { // 三层塔形（菠萝式叠层）
      const tiers = [[0.08, 0.42, 0.3], [0.38, 0.7, 0.22], [0.66, 0.92, 0.14]];
      for (const [a, b, r] of tiers) blob(mb, a, b, (v) => r * Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2)) * (1 - 0.25 * v) + 0.004, d * 0.8, seed + a * 10, 0.06);
      blob(mb, 0.9, 1.0, (v) => 0.05 * (1 - v) + 0.002, d * 0.5, seed + 9, 0.05);
      lathe(mb, [[0.025, 0, 0, 0], [0.02, 0.4, 0, 0]], 6, {});
      break;
    }
    case 'umbrella': { // 伞形分层（ref9 大水法前）：细高干，近地一只大半球冠，其上 8 层等距的小半球"伞盖"，顶上蛋形尖
      // (r3) 原来层层都是大圆盘、挡住菊花池；按铜版画改为：底层大、其余小而疏，干在层间清楚露出
      const n = 8;
      const dome = (yc, r, hh, sd) => blob(mb, yc - hh * 0.18, yc + hh, (v) => (v < 0.16 ? r * Math.sqrt(v / 0.16) * 0.92 : r * Math.pow(Math.max(0, 1 - ((v - 0.16) / 0.84) ** 2), 0.42)) + 0.002, d * 0.6, sd, 0.05);
      dome(0.13, 0.135, 0.085, seed);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const yc = lerp(0.3, 0.9, t);
        const r = lerp(0.062, 0.04, t) * (1 + 0.06 * Math.sin(i * 2.3 + seed));
        dome(yc, r, r * 0.62, seed + i + 1);
      }
      blob(mb, 0.94, 1.0, (v) => 0.022 * Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.15)))) + 0.002, d * 0.5, seed + 20, 0.03);
      lathe(mb, [[0.011, 0, 0, 0], [0.008, 0.96, 0, 0]], 6, {});
      break;
    }
    case 'tcone': { // 多层圆锥（铜版画里楼前的塔形修剪树）：4–5 层逐层收小的圆锥裙，层间收腰，顶尖
      const n = 4 + (variant % 2);
      let y = 0.1;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const hh = lerp(0.26, 0.14, t) * (5 / (n + 0.6));
        const r0 = lerp(0.3, 0.1, t), r1 = r0 * 0.38;
        // 每层：下缘外翻的圆锥台（裙边略圆）
        blob(mb, y, y + hh, (v) => (v < 0.12 ? lerp(r1 * 1.15, r0, Math.sqrt(v / 0.12)) : lerp(r0, r1, (v - 0.12) / 0.88)) + 0.004, d * 0.8, seed + i * 1.7, 0.05);
        y += hh * 0.82;
      }
      blob(mb, y - 0.02, Math.min(1.0, y + 0.12), (v) => 0.05 * (1 - v) + 0.002, d * 0.5, seed + 9, 0.04);
      lathe(mb, [[0.03, 0, 0, 0], [0.022, 0.14, 0, 0]], 6, {});
      break;
    }
    case 'stdcone': { // 高干修剪树：裸干 + 上部长圆锥树冠（远瀛观台上两行、黄花阵墙头）
      lathe(mb, [[0.03, 0, 0, 0], [0.022, 0.36, 0, 0]], 7, {});
      blob(mb, 0.3, 1.0, (v) => 0.2 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.18 + v * 0.9)), 0.8) * (1 - 0.55 * v) + 0.004, d, seed, 0.07);
      break;
    }
    case 'stdball': { // (r3) 高干卵圆冠（ref10 远瀛观台上成行的小乔木）：直干 + 卵圆形松散树冠
      // (r4) 冠形不再是规整的旋转体：主冠略小、更毛糙，外加 4–5 个偏心的侧团（高低、大小、方位按 variant 变化），
      // 轮廓起伏像自然生长的小乔木
      lathe(mb, [[0.028, 0, 0, 0], [0.02, 0.42, 0, 0]], 7, {});
      blob(mb, 0.36, 0.98, (v) => 0.19 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + v * 0.94)), 0.75) * (1 - 0.2 * v) + 0.004, d, seed, 0.16);
      const nl = 4 + (variant % 2);
      for (let i = 0; i < nl; i++) {
        const a = seed * 1.7 + i * (Math.PI * 2 / nl) + 0.5 * Math.sin(i * 3.1 + seed);
        const yc = lerp(0.5, 0.86, ((i * 0.618 + seed * 0.37) % 1));
        const rl = 0.085 + 0.045 * (((i * 0.43 + seed * 0.29) % 1));
        const off = 0.11 + 0.05 * (((i * 0.71 + seed * 0.13) % 1));
        mb.push(); mb.translate(Math.sin(a) * off, 0, Math.cos(a) * off);
        blob(mb, yc - rl * 0.95, yc + rl * 0.95, (v) => rl * Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2)) + 0.003, d * 0.7, seed + i * 2.3, 0.18);
        mb.pop();
      }
      break;
    }
    case 'column':
      blob(mb, 0.03, 1.0, (v) => 0.17 * (v < 0.85 ? 1 : Math.sqrt(Math.max(0, 1 - ((v - 0.85) / 0.15) ** 2))) + 0.003, d, seed, 0.05);
      break;
    case 'ball2': // 双球（球上叠小球）
      blob(mb, 0.05, 0.62, (v) => 0.3 * Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2)) + 0.004, d, seed, 0.05);
      blob(mb, 0.6, 1.0, (v) => 0.18 * Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2)) + 0.003, d * 0.7, seed + 4, 0.05);
      lathe(mb, [[0.03, 0, 0, 0], [0.025, 0.1, 0, 0]], 6, {});
      break;
    default:
      blob(mb, 0, 1, (v) => 0.3 * (1 - v), d, seed);
  }
  const g = mb.geometry();
  cache.set(key, g);
  return g;
}

/** 矮绿篱（沿 X 的长条，宽 1 高 1 归一，顶面圆角）：用实例矩阵拉伸 */
export function hedgeGeometry(detail = 1) {
  const key = `hedge:${detail}`;
  if (cache.has(key)) return cache.get(key);
  const mb = new MeshBuilder();
  const nu = sg(detail, 16, 40), nv = sg(detail, 6, 10);
  // 横截面：圆角矩形，沿 x 方向 -0.5..0.5
  surface(mb, (u, v, out) => {
    const a = v * Math.PI; // 0..π  从一侧底部经顶部到另一侧底部
    const s = Math.cos(a), c = Math.sin(a);
    const z = 0.5 * Math.sign(s) * Math.pow(Math.abs(s), 0.35);
    const y = 0.02 + 0.98 * Math.pow(c, 0.35);
    const x = u - 0.5;
    const n = fbm3(x * 9, y * 6, z * 6, 2) - 0.5;
    out[0] = x; out[1] = y + n * 0.03; out[2] = z * (1 + n * 0.08);
  }, nu, nv, { flip: true, aux: [0, 0, 0, 0] });
  const g = mb.geometry();
  cache.set(key, g);
  return g;
}

/**
 * 向 XB 添加一棵造型树。pos 局部 [x,y,z]，h 高度，kind，variant 用于形体变化；rng 种子化随机。
 */
export function addTopiary(B, kind, pos, h, o = {}) {
  const v = o.variant ?? 0;
  const g = topiaryGeometry(kind, o.detail ?? 1, v % 3);
  const s = h;
  const w = o.width ?? 1;
  const m = new THREE.Matrix4().makeTranslation(pos[0], pos[1], pos[2])
    .multiply(new THREE.Matrix4().makeRotationY(o.rot ?? v * 2.1))
    .multiply(new THREE.Matrix4().makeScale(s * w, s, s * w));
  B.addInstance(`top:${kind}:${v % 3}`, g, m, o.mat || (v % 2 ? 'topiary2' : 'topiary'));
}

export { clamp };
