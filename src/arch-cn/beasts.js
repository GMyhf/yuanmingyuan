// 中式木构库：屋脊上的琉璃脊兽——仙人走兽（仙人骑凤、龙、凤、狮子、天马、海马、狻猊、押鱼、獬豸、斗牛、行什）、
// 垂兽/戗兽、正吻（清式大吻：龙口吞脊、吻尾外卷、背鳍、龙爪、背兽、剑把）、套兽（第 3 轮）。
// 用 SDF 拼出可辨认的动物造型（src/sculpt/mesher.js 的 surface nets 网格化），每种造型只网格化一次并缓存成 MeshBuilder，
// 之后按变换并入屋面瓦 builder——几百只走兽也只是复制顶点。
// 名义尺寸：走兽高 1（坐姿，底面 y=0），面朝 +Z（朝戗脊外端）；正吻高 1，局部 +X 向外（脊端），-X 朝脊内（龙口）。
import * as THREE from 'three';
import { MeshBuilder, extrudeXY, lathe } from './geom.js';
import { meshSDF, sd } from '../sculpt/mesher.js';

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
const E = (c, r) => ({ f: (x, y, z) => sd.ellipsoid(x - c[0], y - c[1], z - c[2], r[0], r[1], r[2]), c, r: Math.max(...r) });
const C = (a, b, ra, rb = ra) => ({ f: (x, y, z) => sd.roundCone(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], ra, rb), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], r: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + Math.max(ra, rb) });
/** 左右对称：在 ±x 各放一个 */
const sym = (fn) => [fn(1), fn(-1)];
/** 平滑并集（带包围球剔除） */
function unionSDF(prims, k = 0.04, subs = []) {
  return (x, y, z) => {
    let d = 1e9;
    for (const p of prims) {
      const bb = Math.hypot(x - p.c[0], y - p.c[1], z - p.c[2]) - p.r;
      if (bb > d + k) continue;
      d = smin(d, p.f(x, y, z), p.k ?? k);
    }
    for (const s of subs) d = smax(d, -s.f(x, y, z), 0.02);
    return d;
  };
}

// ------------------------------------------------------------------ 坐姿四足身体（共用）
function seatedBody(o = {}) {
  const P = [
    E([0, 0.26, -0.1], [0.15, 0.2, 0.19]),            // 后臀
    E([0, 0.44, 0.06], [0.13, 0.2, 0.13]),            // 前胸
    ...sym((s) => C([s * 0.075, 0.4, 0.1], [s * 0.075, 0.04, 0.15], 0.048, 0.04)),   // 前腿
    ...sym((s) => E([s * 0.1, 0.06, 0.04], [0.055, 0.05, 0.09])),                    // 前爪
    ...sym((s) => E([s * 0.12, 0.12, -0.06], [0.06, 0.1, 0.13])),                    // 后腿
    C([0, 0.55, 0.06], [0, 0.72, 0.13], 0.085, 0.065), // 颈
  ];
  if (o.tail !== false) P.push(C([0, 0.16, -0.27], [0, 0.42, -0.36], 0.045, 0.025), C([0, 0.42, -0.36], [0, 0.56, -0.28], 0.025, 0.012));
  return P;
}
const mane = (n, y0, y1, z0, z1, r) => { const P = []; for (let i = 0; i < n; i++) { const t = i / Math.max(1, n - 1); const y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * t; P.push(C([0, y, z], [0, y + r * 1.6, z - r * 1.2], r, r * 0.2)); } return P; };

const DEF = {
  // 龙：长吻张口、双角后掠、颈背鬃刺、尾上卷
  long: () => ({ prims: [...seatedBody(),
    E([0, 0.8, 0.14], [0.085, 0.08, 0.1]), C([0, 0.8, 0.2], [0, 0.77, 0.34], 0.058, 0.042), C([0, 0.72, 0.19], [0, 0.69, 0.3], 0.034, 0.026),
    ...sym((s) => C([s * 0.04, 0.86, 0.1], [s * 0.09, 1.0, -0.06], 0.024, 0.008)), ...sym((s) => E([s * 0.05, 0.83, 0.22], [0.025, 0.025, 0.025])),
    ...mane(4, 0.6, 0.78, -0.02, 0.06, 0.035)], subs: [C([0, 0.745, 0.25], [0, 0.735, 0.4], 0.018)] }),
  // 凤：鸟身、S 形长颈、小头尖喙、冠、双翼、高翘的尾羽
  feng: () => ({ prims: [
    E([0, 0.36, 0], [0.12, 0.16, 0.2]), C([0, 0.46, 0.12], [0, 0.62, 0.2], 0.055, 0.045), C([0, 0.62, 0.2], [0, 0.78, 0.15], 0.045, 0.038),
    E([0, 0.82, 0.17], [0.045, 0.045, 0.06]), C([0, 0.815, 0.21], [0, 0.79, 0.3], 0.022, 0.004), C([0, 0.86, 0.15], [0, 0.99, 0.07], 0.02, 0.004),
    ...sym((s) => ({ ...E([s * 0.12, 0.42, -0.04], [0.035, 0.12, 0.18]) })),
    C([0, 0.3, -0.16], [0, 0.72, -0.4], 0.04, 0.015), ...sym((s) => C([0, 0.3, -0.15], [s * 0.12, 0.66, -0.38], 0.03, 0.012)),
    ...sym((s) => C([s * 0.05, 0.24, 0.05], [s * 0.05, 0.0, 0.08], 0.04, 0.034))] }),
  // 狮子：大圆头 + 卷鬃一圈、短吻、尾卷
  shi: () => ({ prims: [...seatedBody(),
    E([0, 0.78, 0.12], [0.12, 0.12, 0.11]), E([0, 0.75, 0.23], [0.065, 0.05, 0.05]),
    ...[0, 1, 2, 3, 4, 5, 6].map((i) => { const a = -1.4 + i * 0.47; return E([Math.sin(a) * 0.12, 0.78 + Math.cos(a) * 0.12, 0.05], [0.05, 0.05, 0.05]); }),
    ...sym((s) => E([s * 0.05, 0.81, 0.22], [0.025, 0.025, 0.02]))] }),
  // 天马：长马头、竖耳、颈鬃、背生双翼
  tianma: () => ({ prims: [...seatedBody(),
    C([0, 0.86, 0.09], [0, 0.73, 0.3], 0.068, 0.048), ...sym((s) => C([s * 0.035, 0.9, 0.07], [s * 0.04, 1.0, 0.05], 0.022, 0.005)),
    ...mane(4, 0.58, 0.86, -0.0, 0.07, 0.03),
    ...sym((s) => ({ ...C([s * 0.12, 0.5, 0.0], [s * 0.2, 0.82, -0.2], 0.05, 0.02) })), ...sym((s) => C([s * 0.14, 0.48, -0.05], [s * 0.18, 0.62, -0.28], 0.04, 0.015))] }),
  // 海马：马头 + 背上火焰鳍
  haima: () => ({ prims: [...seatedBody(),
    C([0, 0.86, 0.09], [0, 0.74, 0.29], 0.066, 0.046), ...sym((s) => C([s * 0.035, 0.9, 0.07], [s * 0.04, 0.99, 0.05], 0.02, 0.005)),
    C([0, 0.52, -0.08], [0, 0.72, -0.16], 0.04, 0.008), C([0, 0.44, -0.16], [0, 0.66, -0.28], 0.04, 0.008), C([0, 0.36, -0.22], [0, 0.56, -0.36], 0.035, 0.006),
    ...sym((s) => C([s * 0.12, 0.3, 0.06], [s * 0.2, 0.42, 0.02], 0.03, 0.006))] }),
  // 狻猊：昂首、满头卷毛
  suanni: () => ({ prims: [...seatedBody(),
    E([0, 0.82, 0.1], [0.11, 0.11, 0.1]), E([0, 0.8, 0.2], [0.06, 0.05, 0.05]),
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => { const a = (i / 9) * Math.PI * 2; return E([Math.cos(a) * 0.1, 0.84 + Math.sin(a) * 0.1, 0.0], [0.045, 0.045, 0.045]); })] }),
  // 押鱼：鱼尾上翘、背鳍、腮
  yayu: () => ({ prims: [...seatedBody({ tail: false }),
    E([0, 0.8, 0.13], [0.08, 0.08, 0.1]), C([0, 0.79, 0.18], [0, 0.77, 0.3], 0.055, 0.04),
    C([0, 0.2, -0.22], [0, 0.5, -0.36], 0.06, 0.03), { ...E([0, 0.66, -0.4], [0.02, 0.13, 0.08]) }, ...sym((s) => ({ ...E([s * 0.02, 0.6, -0.42], [0.015, 0.1, 0.06]) })),
    C([0, 0.56, -0.05], [0, 0.78, -0.02], 0.02, 0.005), C([0, 0.5, -0.1], [0, 0.7, -0.1], 0.02, 0.005),
    ...sym((s) => E([s * 0.08, 0.76, 0.1], [0.012, 0.05, 0.04]))] }),
  // 獬豸：独角
  xiezhi: () => ({ prims: [...seatedBody(),
    E([0, 0.8, 0.13], [0.08, 0.085, 0.1]), C([0, 0.79, 0.19], [0, 0.75, 0.3], 0.055, 0.04), C([0, 0.88, 0.12], [0, 1.08, 0.21], 0.03, 0.006),
    ...sym((s) => C([s * 0.06, 0.84, 0.08], [s * 0.1, 0.88, 0.02], 0.02, 0.006))] }),
  // 斗牛：牛角外弯、宽吻、鳞背
  douniu: () => ({ prims: [...seatedBody(),
    E([0, 0.8, 0.13], [0.09, 0.085, 0.1]), E([0, 0.76, 0.24], [0.07, 0.055, 0.05]),
    ...sym((s) => C([s * 0.06, 0.86, 0.1], [s * 0.18, 0.9, 0.1], 0.03, 0.022)), ...sym((s) => C([s * 0.18, 0.9, 0.1], [s * 0.2, 1.02, 0.15], 0.022, 0.006)),
    ...mane(3, 0.5, 0.7, -0.08, 0.0, 0.03)] }),
  // 行什：直立、猴面尖喙、背生双翼、手执金刚杵
  hangshi: () => ({ prims: [
    C([0, 0.08, -0.02], [0, 0.6, 0], 0.11, 0.09), ...sym((s) => C([s * 0.06, 0.25, 0.0], [s * 0.07, 0.02, 0.06], 0.04, 0.035)),
    E([0, 0.76, 0.03], [0.085, 0.09, 0.085]), C([0, 0.74, 0.09], [0, 0.68, 0.19], 0.035, 0.008),
    ...sym((s) => C([s * 0.08, 0.55, 0.0], [s * 0.08, 0.4, 0.12], 0.03, 0.026)), C([0, 0.3, 0.16], [0, 0.62, 0.16], 0.018, 0.018),
    ...sym((s) => ({ ...C([s * 0.08, 0.56, -0.08], [s * 0.18, 0.88, -0.18], 0.045, 0.015) }))] }),
  // 仙人骑凤（第 6 轮重塑）：凤（鸡形）水平卵形躯干、挺胸、S 颈、冠与肉垂、收拢的双翼、三束上翘尾羽；
  // 仙人跨坐其背：袍摆覆背、双腿垂两侧，上身略前倾、宽袖拱手于胸前，圆脸长须，头戴幞头、后垂双带。
  // 第 5 轮以前是"锥形人身 + 小头"，侧面近看像尖锥。细模网格更密，只用于仙人一件（cell 1/25）。
  xianren: () => ({ cell: [1 / 12, 1 / 25], box: [[-0.22, -0.03, -0.44], [0.22, 0.93, 0.44]], prims: [
    // 凤
    E([0, 0.2, -0.01], [0.115, 0.105, 0.19]),                                         // 躯干
    E([0, 0.25, 0.13], [0.092, 0.1, 0.09]),                                          // 胸
    C([0, 0.3, 0.18], [0, 0.43, 0.245], 0.058, 0.04),                                // 颈
    E([0, 0.47, 0.258], [0.04, 0.046, 0.054]),                                       // 头
    { ...C([0, 0.468, 0.3], [0, 0.442, 0.37], 0.021, 0.005), k: 0.012 },             // 喙
    { ...E([0, 0.528, 0.245], [0.015, 0.042, 0.052]), k: 0.015 },                    // 冠
    { ...E([0, 0.414, 0.292], [0.014, 0.03, 0.018]), k: 0.012 },                     // 肉垂
    ...sym((s) => ({ ...E([s * 0.034, 0.484, 0.276], [0.012, 0.012, 0.012]), k: 0.008 })),  // 眼
    ...sym((s) => ({ ...E([s * 0.1, 0.235, -0.04], [0.032, 0.085, 0.175]), k: 0.02 })),     // 双翼（收拢贴体）
    ...sym((s) => ({ ...C([s * 0.098, 0.215, -0.16], [s * 0.075, 0.27, -0.32], 0.034, 0.01), k: 0.02 })), // 翼尖后掠
    C([0, 0.2, -0.17], [0, 0.4, -0.33], 0.048, 0.03), { ...C([0, 0.4, -0.33], [0, 0.56, -0.35], 0.03, 0.01), k: 0.02 }, // 中尾羽
    ...sym((s) => C([s * 0.03, 0.2, -0.16], [s * 0.095, 0.35, -0.32], 0.034, 0.02)),
    ...sym((s) => ({ ...C([s * 0.095, 0.35, -0.32], [s * 0.12, 0.47, -0.31], 0.02, 0.007), k: 0.02 })),   // 侧尾羽外卷
    ...sym((s) => C([s * 0.05, 0.12, 0.05], [s * 0.05, 0.0, 0.07], 0.026, 0.02)),   // 足
    // 仙人
    E([0, 0.33, -0.03], [0.125, 0.065, 0.13]),                                       // 袍摆覆背
    ...sym((s) => ({ ...C([s * 0.105, 0.34, 0.02], [s * 0.145, 0.19, 0.1], 0.042, 0.034), k: 0.02 })), // 腿（袍裹，垂在凤翼外侧）
    ...sym((s) => ({ ...E([s * 0.148, 0.165, 0.12], [0.03, 0.026, 0.05]), k: 0.015 })),             // 靴
    C([0, 0.36, -0.04], [0, 0.57, -0.015], 0.092, 0.08),                             // 上身
    E([0, 0.575, -0.015], [0.112, 0.055, 0.072]),                                    // 双肩
    ...sym((s) => ({ ...C([s * 0.108, 0.565, -0.005], [s * 0.072, 0.48, 0.06], 0.036, 0.04), k: 0.02 })),  // 上臂
    ...sym((s) => ({ ...E([s * 0.07, 0.445, 0.07], [0.04, 0.056, 0.032]), k: 0.015 })),   // 宽袖下垂
    { ...E([0, 0.49, 0.085], [0.04, 0.03, 0.03]), k: 0.015 },                         // 拱手
    { ...C([0, 0.6, -0.012], [0, 0.65, -0.005], 0.034, 0.032), k: 0.02 },            // 颈
    { ...E([0, 0.708, 0.0], [0.056, 0.066, 0.06]), k: 0.015 },                       // 头
    { ...E([0, 0.705, 0.058], [0.011, 0.016, 0.013]), k: 0.008 },                    // 鼻
    ...sym((s) => ({ ...E([s * 0.056, 0.708, -0.004], [0.011, 0.02, 0.013]), k: 0.01 })), // 耳
    { ...C([0, 0.665, 0.044], [0, 0.585, 0.064], 0.027, 0.009), k: 0.015 },          // 长须
    { f: (x, y, z) => sd.roundBox(x, y - 0.785, z + 0.006, 0.062, 0.042, 0.068, 0.024), c: [0, 0.785, -0.006], r: 0.1, k: 0.012 }, // 幞头
    ...sym((s) => ({ ...C([s * 0.05, 0.79, -0.03], [s * 0.15, 0.81, -0.04], 0.014, 0.01), k: 0.01 })),   // 幞头展脚
    { ...E([0, 0.83, -0.012], [0.038, 0.03, 0.044]), k: 0.02 },                      // 帽顶
    ...sym((s) => ({ ...C([s * 0.03, 0.785, -0.068], [s * 0.052, 0.65, -0.105], 0.015, 0.009), k: 0.012 })), // 帽带
  ] }),
  // 垂兽 / 戗兽：张口怒目的龙头 + 双角 + 兽座
  chuishou: () => ({ prims: [
    { f: (x, y, z) => sd.roundBox(x, y - 0.13, z + 0.02, 0.17, 0.13, 0.24, 0.03), c: [0, 0.13, -0.02], r: 0.32 },
    E([0, 0.5, 0.02], [0.17, 0.22, 0.2]), C([0, 0.56, 0.14], [0, 0.52, 0.36], 0.11, 0.08), C([0, 0.4, 0.14], [0, 0.36, 0.32], 0.07, 0.05),
    ...sym((s) => E([s * 0.09, 0.62, 0.2], [0.04, 0.04, 0.035])), ...sym((s) => C([s * 0.08, 0.7, 0.0], [s * 0.16, 0.95, -0.2], 0.04, 0.012)),
    ...sym((s) => C([s * 0.15, 0.52, -0.05], [s * 0.22, 0.62, -0.2], 0.035, 0.01)), ...mane(3, 0.55, 0.75, -0.18, -0.12, 0.045)],
    subs: [C([0, 0.46, 0.24], [0, 0.46, 0.42], 0.035)] }),
};
/** 走兽的 SDF 与包围盒，供 Cycles 近景按更细网格导出（tools/v141_beasts.mjs） */
export function beastSDF(kind) {
  const d = DEF[kind]();
  return { sdf: unionSDF(d.prims, 0.035, d.subs || []), box: d.box || [[-0.32, -0.02, -0.5], [0.32, 1.12, 0.45]] };
}
/** 走兽顺序（仙人之后） */
export const BEAST_ORDER = ['long', 'feng', 'shi', 'tianma', 'haima', 'suanni', 'yayu', 'xiezhi', 'douniu', 'hangshi'];

// ------------------------------------------------------------------ 正吻 SDF（第 3 轮重做：清式大吻）
// 清式大吻的轮廓近似竖立的长方块：下部内侧是张口吞脊的龙头（上唇上卷、怒目、粗眉、双角后掠），
// 吻身竖直向上，顶部吻尾向外翻卷成涡（清式"尾向外卷"），外侧背鳍成排锯齿，背上插剑把，外侧背兽，
// 两侧各一只三爪龙爪浮雕。局部：+X 向外（脊端），-X 朝脊内，y 向上，高 1，z 为厚度方向（厚 w）。
function wenSDF(w) {
  const flat = (d, z, t, k = 0.03) => smax(d, Math.abs(z) - t, k);
  const C2 = (a, b, ra, rb = ra) => C([a[0], a[1], 0], [b[0], b[1], 0], ra, rb);
  // 吻身（头以上收窄，让龙头读得出来）
  const body = [C2([0.02, 0.1], [0.08, 0.42], 0.25, 0.22), C2([0.08, 0.42], [0.06, 0.8], 0.2, 0.15)];
  // 吻尾：自吻身顶部向上、再向外翻卷成一个大涡（各圈留出间隙）
  const tailPts = [[0.06, 0.8], [0.03, 0.96], [0.16, 1.07], [0.33, 1.03], [0.41, 0.88], [0.34, 0.74], [0.2, 0.72], [0.13, 0.82], [0.18, 0.9], [0.26, 0.88]];
  const tailR = [0.15, 0.12, 0.1, 0.09, 0.08, 0.07, 0.058, 0.048, 0.04, 0.03];
  const tail = []; for (let i = 0; i < tailPts.length - 1; i++) tail.push(C2(tailPts[i], tailPts[i + 1], tailR[i], tailR[i + 1]));
  // 涡卷上的分节棱（尾鳍分瓣）
  const tailRib = []; for (let i = 1; i < tailPts.length - 2; i++) { const p = tailPts[i], q = tailPts[i + 1]; const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; tailRib.push(E([m[0], m[1], 0], [tailR[i] * 0.5, tailR[i] * 0.5, w * 0.56])); }
  // 龙头（比吻身略厚、占下部近一半高度）：张口吞脊
  const hw = w * 0.64;
  const head = [
    E([-0.17, 0.42, 0], [0.3, 0.25, hw]),                                     // 头颅
    C([-0.25, 0.53, 0], [-0.56, 0.51, 0], 0.11, 0.08),                         // 上颚（长吻）
    C([-0.56, 0.51, 0], [-0.61, 0.63, 0], 0.075, 0.045),                       // 上唇上卷
    C([-0.22, 0.3, 0], [-0.52, 0.25, 0], 0.09, 0.06),                          // 下颚
    ...sym((s) => E([-0.27, 0.62, s * hw * 0.8], [0.085, 0.075, 0.05])),       // 怒目
    ...sym((s) => C([-0.42, 0.68, s * hw * 0.7], [-0.1, 0.75, s * hw * 0.72], 0.04, 0.025)), // 粗眉
    ...sym((s) => C([-0.1, 0.7, s * hw * 0.45], [0.14, 0.86, s * hw * 0.5], 0.05, 0.015)),  // 角
    ...sym((s) => E([-0.53, 0.54, s * hw * 0.45], [0.05, 0.045, 0.035])),      // 鼻翼
    ...sym((s) => C([-0.06, 0.32, s * hw * 0.6], [0.1, 0.18, s * hw * 0.5], 0.04, 0.016)), // 腮须
  ];
  const pupils = sym((s) => E([-0.3, 0.62, s * hw * 1.04], [0.03, 0.03, 0.018]));
  const fangs = sym((s) => C([-0.5, 0.45, s * hw * 0.3], [-0.49, 0.37, s * hw * 0.3], 0.02, 0.006));
  // 外侧背鳍（锯齿）
  const fins = []; for (let i = 0; i < 6; i++) { const y = 0.24 + i * 0.09; fins.push(C2([0.27, y], [0.39 - i * 0.008, y + 0.07], 0.035, 0.006)); }
  // 龙爪浮雕（两侧各一只：前臂 + 三趾）
  const claw = [];
  for (const s of [-1, 1]) {
    const z = s * w * 0.5;
    claw.push(C([0.2, 0.86, z], [0.08, 0.74, z], 0.04, 0.032));
    for (let k = -1; k <= 1; k++) claw.push(C([0.08, 0.74, z], [-0.01 + k * 0.012, 0.7 + k * 0.05, z + s * 0.005], 0.022, 0.008));
  }
  // 剑把 + 背兽
  const extra = [
    C([-0.1, 0.84, 0], [-0.15, 1.13, 0], 0.03, 0.026), E([-0.115, 0.92, 0], [0.065, 0.024, 0.055]), E([-0.152, 1.13, 0], [0.04, 0.03, 0.036]),
    E([0.36, 0.5, 0], [0.075, 0.075, 0.065]), C([0.38, 0.5, 0], [0.47, 0.48, 0], 0.045, 0.03), ...sym((s) => C([0.33, 0.55, s * 0.03], [0.3, 0.63, s * 0.04], 0.02, 0.006)),
  ];
  const base = { f: (x, y, z) => sd.roundBox(x + 0.06, y - 0.045, z, 0.38, 0.055, w * 0.56, 0.02), c: [-0.06, 0.045, 0], r: 0.45 };
  const mouth = C([-0.18, 0.41, 0], [-0.72, 0.38, 0], 0.075);
  return (x, y, z) => {
    let d = 1e9;
    for (const p of body) d = smin(d, p.f(x, y, z), 0.06);
    for (const p of tail) d = smin(d, p.f(x, y, z), 0.03);
    d = flat(d, z, w / 2);
    let r = 1e9; for (const p of tailRib) r = Math.min(r, p.f(x, y, z));
    d = smin(d, r, 0.02);
    let h = 1e9; for (const p of head) h = smin(h, p.f(x, y, z), 0.04);
    d = smin(d, h, 0.05);
    for (const p of pupils) d = smin(d, p.f(x, y, z), 0.01);
    let f = 1e9; for (const p of fins) f = Math.min(f, p.f(x, y, z));
    d = smin(d, flat(f, z, 0.025), 0.02);
    for (const p of claw) d = smin(d, p.f(x, y, z), 0.015);
    for (const p of extra) d = smin(d, p.f(x, y, z), 0.02);
    d = smin(d, base.f(x, y, z), 0.03);
    d = smax(d, -mouth.f(x, y, z), 0.03);
    for (const p of fangs) d = smin(d, p.f(x, y, z), 0.008);
    return d;
  };
}

// ------------------------------------------------------------------ 套兽 SDF（仔角梁头上的兽头套）
// 局部：+Z 朝外（角梁伸出方向），y 向上；头长约 1（z ∈ [-0.5, 0.55]），后部是套在梁头上的方筒。
function taoshouSDF() {
  const prims = [
    { f: (x, y, z) => sd.roundBox(x, y, z + 0.28, 0.2, 0.2, 0.24, 0.04), c: [0, 0, -0.28], r: 0.4 },  // 套筒
    E([0, 0.03, 0.05], [0.26, 0.24, 0.25]),                                    // 头
    ...sym((s) => E([s * 0.11, 0.16, 0.2], [0.09, 0.05, 0.08])),             // 眉
    ...sym((s) => E([s * 0.11, 0.1, 0.25], [0.055, 0.055, 0.045])),          // 眼
    C([0, 0.05, 0.18], [0, 0.01, 0.43], 0.14, 0.11),                          // 上吻
    ...sym((s) => E([s * 0.065, 0.06, 0.43], [0.05, 0.045, 0.04])),          // 鼻
    C([0, -0.13, 0.12], [0, -0.18, 0.37], 0.1, 0.075),                        // 下颚
    ...sym((s) => C([s * 0.09, 0.2, 0.04], [s * 0.18, 0.38, -0.22], 0.05, 0.014)), // 角
    ...[0, 1, 2, 3, 4].flatMap((i) => sym((s) => E([s * 0.24, 0.16 - i * 0.08, -0.04 - (i % 2) * 0.04], [0.06, 0.06, 0.06]))), // 鬃卷
    ...sym((s) => C([s * 0.07, -0.04, 0.37], [s * 0.07, -0.12, 0.38], 0.018, 0.006)), // 獠牙
  ];
  const subs = [C([0, -0.07, 0.22], [0, -0.08, 0.6], 0.05)];
  return unionSDF(prims, 0.04, subs);
}

// ------------------------------------------------------------------ 网格化 + 缓存
const _cache = new Map();
function bake(key, sdf, min, max, cell, o = {}) {
  if (_cache.has(key)) return _cache.get(key);
  const geo = meshSDF(sdf, { min, max, cell, smooth: o.smooth ?? 1, project: o.project ?? 0, bandScale: 1.6 });
  const mb = new MeshBuilder();
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index.array;
  const n = P.length / 3;
  for (let i = 0; i < n; i++) mb.v(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], 0, 0, [0.15, 0.4, 0, 2]);
  for (let i = 0; i < I.length; i += 3) mb.t(I[i], I[i + 1], I[i + 2]);
  geo.dispose();
  _cache.set(key, mb);
  return mb;
}
/** 走兽/仙人/垂兽的缓存几何（高 1）。kind ∈ BEAST_ORDER ∪ {'xianren','chuishou'}；q：0 粗 / 1 细 */
export function beastMesh(kind, q = 1) {
  const key = `b6:${kind}:${q}`;
  if (_cache.has(key)) return _cache.get(key);
  if (kind === 'chuishou') { const mb = chuishouSlab(q); flatUV(mb); _cache.set(key, mb); return mb; }
  const def = (DEF[kind] || DEF.long)();
  // 造型可自带网格密度与包围盒（第 6 轮：仙人骑凤更密）
  // 第 6 轮：走兽 1/22 → 1/18、粗模 1/14 → 1/12（加了投影后同样清楚），省下的三角形抵消仙人与正吻的增量
  const cell = def.cell ? def.cell[q ? 1 : 0] : (q ? 1 / 18 : 1 / 12);
  const box = def.box || [[-0.32, -0.02, -0.5], [0.32, 1.12, 0.45]];
  // 第 6 轮：两遍平滑 + 一次投影回零值面（去掉 surface nets 的折痕与台阶，4K 近景下形体更干净）
  const mb = bake(key + ':sdf', unionSDF(def.prims, 0.035, def.subs || []), box[0], box[1], cell, { smooth: 2, project: 1 });
  // 第 5 轮：与正吻、垂兽、套兽统一的"琉璃件"语言——每只走兽坐在一块圆边方座上（实物为连烧的筒瓦座）
  const out = new MeshBuilder();
  out.push(); out.rotateY(-Math.PI / 2);
  pillow(out, [[-0.3, -0.06], [0.3, -0.06], [0.3, 0.13], [-0.3, 0.13]], 0.17, 0.04, q ? 2 : 1);
  out.pop();
  out.push(); out.translate(0, 0.1, 0); out.scale(0.92); out.merge(mb); out.pop();
  flatUV(out);
  _cache.set(key, out);
  return out;
}
/** 正吻（龙吻）缓存几何：高 1，厚 w（相对高），+X 向外。
 *  第 4 轮：改为"雕刻板"造型——清式大吻本是近乎扁平的琉璃构件，轮廓清晰、两面浮雕。各部件（吻座、吻身、龙头、
 *  吻尾涡卷、背鳍、剑把、背兽）分别挤出，吻身与龙头带两级倒角；两面浮雕：怒目（眼眶 + 眼珠）、粗眉、双角、
 *  鳞片、龙爪、尾涡分节。轮廓锐利，4K 近景下读得出五官；三角形约 q1 3.5k / q0 1.2k（第 3 轮 SDF 9.8k / 3.3k）。 */
export function wenMesh(w = 0.3, q = 1) {
  const key = `w6:${w.toFixed(2)}:${q}`;
  if (_cache.has(key)) return _cache.get(key);
  const mb = wenSlab(w, q);
  flatUV(mb);
  _cache.set(key, mb);
  return mb;
}

// ------------------------------------------------------------------ 雕刻板造型工具（第 4 轮）
/** 瓦面着色器按 uv 画脊筒子接缝；雕刻件用常量 uv，避免表面出现条纹 */
function flatUV(mb) { for (let i = 0; i < mb.count; i++) { mb.U.a[i * 2] = 0.5; mb.U.a[i * 2 + 1] = 0.25; } }
const AUXW = [0.15, 0.4, 0, 2];
function ccw(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a >= 0 ? pts : pts.slice().reverse(); }
function inset(pts, d) {
  const P = ccw(pts), n = P.length;
  return P.map((p, i) => {
    const a = P[(i - 1 + n) % n], b = P[(i + 1) % n];
    // 两条邻边外法线的平均（角平分线方向），按夹角补偿
    const e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]];
    const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
    const n1 = [e1[1] / l1, -e1[0] / l1], n2 = [e2[1] / l2, -e2[0] / l2];
    let mx = n1[0] + n2[0], my = n1[1] + n2[1]; const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
    const c = Math.max(0.35, mx * n1[0] + my * n1[1]);
    return [p[0] - mx * d / c, p[1] - my * d / c];
  });
}
/** 带倒角的挤出：外轮廓厚 ±(t-c)，内缩 c 的轮廓厚 ±t（两级台阶读成斜切边） */
function slab(mb, pts, t, c = 0) {
  const P = ccw(pts);
  if (c > 0) { extrudeXY(mb, P, [], -(t - c), t - c, { aux: AUXW }); extrudeXY(mb, inset(P, c), [], -t, t, { aux: AUXW }); }
  else extrudeXY(mb, P, [], -t, t, { aux: AUXW });
}
/** 两面浮雕：轮廓贴在 z = ±z0，凸起 h */
function relief(mb, pts, z0, h, sides = [1, -1]) {
  const P = ccw(pts);
  for (const s of sides) extrudeXY(mb, P, [], s > 0 ? z0 - 0.002 : -z0 - h, s > 0 ? z0 + h : -z0 + 0.002, { aux: AUXW, back: s < 0, front: s > 0 });
}
/** z 向圆顶（眼珠 / 乳钉）：中心 (x, y)，贴在 z = ±z0 */
function domeZ(mb, x, y, z0, r, h, segs, sides = [1, -1]) {
  for (const s of sides) {
    mb.push(); mb.translate(x, y, s * z0); mb.rotateX(s * Math.PI / 2);
    lathe(mb, [[r, -0.004], [r * 0.92, h * 0.45], [r * 0.6, h * 0.88], [0.001, h]], segs, { aux: AUXW });
    mb.pop();
  }
}
/** Catmull-Rom 加密折线 */
function crSpline(pts, sub = 4) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < sub; k++) {
      const t = k / sub, t2 = t * t, t3 = t2 * t;
      out.push(p1.map((_, j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
/** 沿中心线（含半宽）生成带状轮廓 */
function band(path) {
  const L = [], R = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const r = path[i][2];
    L.push([path[i][0] - ty * r, path[i][1] + tx * r]); R.push([path[i][0] + ty * r, path[i][1] - tx * r]);
  }
  return [...L, ...R.reverse()];
}
// 龙头侧影（朝 -X 张口；正吻与垂兽共用）。坐标：高 1 的正吻局部
const HEAD = [[-0.04, 0.76], [-0.2, 0.745], [-0.33, 0.715], [-0.45, 0.64], [-0.55, 0.615], [-0.6, 0.665], [-0.655, 0.67], [-0.665, 0.62], [-0.625, 0.55],
  [-0.575, 0.47], [-0.53, 0.445], [-0.5, 0.465], [-0.47, 0.44], [-0.44, 0.46], [-0.41, 0.435], [-0.37, 0.452], [-0.33, 0.43], [-0.26, 0.42], [-0.18, 0.39],
  [-0.25, 0.345], [-0.3, 0.33], [-0.34, 0.35], [-0.38, 0.33], [-0.42, 0.345], [-0.47, 0.325], [-0.53, 0.31], [-0.575, 0.27], [-0.56, 0.21], [-0.48, 0.17],
  [-0.34, 0.15], [-0.18, 0.12], [-0.05, 0.12], [0.02, 0.4], [0.01, 0.62]];
const BROW = [[-0.47, 0.655], [-0.36, 0.715], [-0.2, 0.72], [-0.12, 0.69], [-0.2, 0.68], [-0.33, 0.67], [-0.43, 0.63]];
const NOSTRIL = [[-0.62, 0.6], [-0.57, 0.63], [-0.54, 0.6], [-0.57, 0.575]];
const WHISKER = [[-0.2, 0.35], [-0.08, 0.3], [0.05, 0.22], [0.02, 0.2], [-0.1, 0.27], [-0.2, 0.32]];
// ------------------------------------------------------------------ 圆边挤出（第 5 轮）
/**
 * "枕形"挤出：二维轮廓在 z ∈ [zc − t, zc + t]，侧壁直段 + 四分之一圆倒角过渡到正反两面，倒角与侧壁法线平滑，
 * 读成烧制琉璃件那种圆润的曲面（第 4 轮的两级台阶倒角在 4K 下像积木）。
 * r：倒角半径，标量或与 pts 等长的数组（带状轮廓按半宽给，截面近乎圆管）；segs：倒角段数；
 * o.front / o.back = false 时省去该面（浮雕贴在主体表面时不做背面）；o.sharp：法线折角阈值（cos），
 * 夹角更尖的轮廓顶点分开法线（锯齿、剑尖不被抹圆）；o.uv = [u, v] 常量 uv（彩画色块），o.aux。
 */
export function pillow(mb, pts, t, r, segs = 3, o = {}) {
  let P = pts, Rv = Array.isArray(r) ? r : null;
  { // 去掉重合点
    const keep = []; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length]; if (Math.hypot(P[i][0] - q[0], P[i][1] - q[1]) > 1e-5) keep.push(i); }
    P = keep.map((i) => P[i]); if (Rv) Rv = keep.map((i) => Rv[i]);
  }
  let a2 = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
  if (a2 < 0) { P = P.slice().reverse(); if (Rv) Rv = Rv.slice().reverse(); }
  const n = P.length, zc = o.zc || 0, sharp = o.sharp ?? 0.35;
  const EN = []; // 边外法线
  for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; EN.push([(q[1] - p[1]) / l, -(q[0] - p[0]) / l]); }
  const VN = [], VC = [], VR = [];
  for (let i = 0; i < n; i++) {
    const n1 = EN[(i - 1 + n) % n], n2 = EN[i];
    let mx = n1[0] + n2[0], my = n1[1] + n2[1]; const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
    VN.push([mx, my]); VC.push(Math.max(0.3, mx * n1[0] + my * n1[1]));
    VR.push(Math.max(0.0005, Math.min(Rv ? Rv[i] : r, t * 0.98)));
  }
  // 截面剖面：自背面边缘经侧壁到正面边缘，[内缩比例 k（×r）, z, 法线水平分量, 法线 z 分量]
  const prof = [];
  const s = Math.max(1, segs);
  if (o.back !== false) for (let k = s; k >= 1; k--) { const th = (k / s) * Math.PI / 2; prof.push([1 - Math.cos(th), -1, Math.sin(th), Math.cos(th), -Math.sin(th)]); }
  // 省去的一面：侧壁直通到 ±t（埋进主体）
  prof.push([0, -1, o.back === false ? 1 : 0, 1, 0]); prof.push([0, 1, o.front === false ? 1 : 0, 1, 0]);
  if (o.front !== false) for (let k = 1; k <= s; k++) { const th = (k / s) * Math.PI / 2; prof.push([1 - Math.cos(th), 1, Math.sin(th), Math.cos(th), Math.sin(th)]); }
  // 某顶点在剖面 j 处的位置：内缩 k·r（沿角平分线、按夹角补偿），z = zc ± (t − r + r·sin)
  const pos = (i, pr) => { const rr = VR[i], d = pr[0] * rr / VC[i]; return [P[i][0] - VN[i][0] * d, P[i][1] - VN[i][1] * d, zc + pr[1] * (t - rr + rr * pr[2])]; };
  const aux = o.aux || AUXW, U0 = o.uv ? o.uv[0] : 0.5, V0 = o.uv ? o.uv[1] : 0.25;
  for (let i = 0; i < n; i++) {
    const j2 = (i + 1) % n;
    const e = EN[i];
    const nA = (EN[(i - 1 + n) % n][0] * e[0] + EN[(i - 1 + n) % n][1] * e[1]) < sharp ? e : VN[i];
    const nB = (EN[j2][0] * e[0] + EN[j2][1] * e[1]) < sharp ? e : VN[j2];
    const b0 = mb.count;
    for (const pr of prof) {
      const A = pos(i, pr), B = pos(j2, pr);
      mb.v(A[0], A[1], A[2], nA[0] * pr[3], nA[1] * pr[3], pr[4], U0, V0, aux);
      mb.v(B[0], B[1], B[2], nB[0] * pr[3], nB[1] * pr[3], pr[4], U0, V0, aux);
    }
    for (let j = 0; j < prof.length - 1; j++) { const a = b0 + j * 2, b = a + 1, c = a + 3, d = a + 2; mb.q(a, b, c, d); }
  }
  // 正反两面（内缩 r 的轮廓，三角剖分）
  const V2 = (p) => new THREE.Vector2(p[0], p[1]);
  const top = []; for (let i = 0; i < n; i++) top.push(pos(i, [1, 1, 1]));
  let tris = THREE.ShapeUtils.triangulateShape(top.map(V2), []);
  for (const tr of tris) { const A = top[tr[0]], B = top[tr[1]], C2 = top[tr[2]]; if ((B[0] - A[0]) * (C2[1] - A[1]) - (B[1] - A[1]) * (C2[0] - A[0]) < 0) { const x = tr[1]; tr[1] = tr[2]; tr[2] = x; } }
  if (o.front !== false) { const b = mb.count; for (const p of top) mb.v(p[0], p[1], p[2], 0, 0, 1, U0, V0, aux); for (const [a, c, d] of tris) mb.t(b + a, b + c, b + d); }
  if (o.back !== false) { const b = mb.count; for (let i = 0; i < n; i++) { const p = pos(i, [1, -1, 1]); mb.v(p[0], p[1], p[2], 0, 0, -1, U0, V0, aux); } for (const [a, c, d] of tris) mb.t(b + a, b + d, b + c); }
}
/** 两面浮雕（圆边）：轮廓贴在 z = ±z0，凸起 h，埋入主体 h·0.3 */
function reliefR(mb, pts, z0, h, r = h * 0.8, segs = 2, sides = [1, -1]) {
  const t = h * 0.65;
  for (const s of sides) pillow(mb, pts, t, r, segs, { zc: s * (z0 + h - t), front: s > 0, back: s < 0 });
}
/** 闭合 Catmull-Rom（轮廓圆顺化；keep 中的顶点索引保持尖角不圆滑） */
function crClosed(pts, sub = 2) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < sub; k++) {
      const t = k / sub, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  return out;
}
/** 带状轮廓的逐顶点倒角半径（与 band() 的顶点顺序一致：左侧正序 + 右侧逆序） */
const bandR = (path, k) => { const r = path.map((p) => p[2] * k); return [...r, ...r.slice().reverse()]; };

/** 点到闭合轮廓的有符号距离（轮廓内为正） */
function polyDist(pts, x, y) {
  let d = 1e9, inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j], [bx, by] = pts[i];
    if ((by > y) !== (ay > y) && x < ((ax - bx) * (y - by)) / (ay - by) + bx) inside = !inside;
    const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey || 1;
    const k = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l2));
    d = Math.min(d, Math.hypot(x - ax - ex * k, y - ay - ey * k));
  }
  return inside ? d : -d;
}
/**
 * 让 [b0, mb.count) 的浮雕顶点贴合宿主圆边挤出（pillow）的曲面（第 6 轮）：宿主轮廓 pts、半厚 t、倒角 r、中心 zc。
 * 浮雕本来平贴在 z = ±t 上，靠近轮廓边缘时会悬出倒角面（4K 近景像一根根插在表面的小棍）；
 * 这里按顶点到轮廓的距离，把它沿 z 压到四分之一圆倒角的实际高度。只改位置，法线保持（浮雕件很小）。
 */
function conform(mb, b0, pts, t, r, zc = 0) {
  const P = mb.P.a;
  for (let i = b0; i < mb.count; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const d = polyDist(pts, x, y);
    if (d >= r) continue;
    const e = Math.max(0, d);
    const h = t - r + Math.sqrt(Math.max(0, r * r - (r - e) * (r - e)));
    P[i * 3 + 2] = z + Math.sign(z - zc) * (h - t);
  }
}
/** 沿折线（含半宽）按弧长取点：返回 [x, y, 半宽, tx, ty] */
function along(path, cum, sq) {
  let i = 1; while (i < path.length - 1 && cum[i] < sq) i++;
  const a = path[i - 1], b = path[i], f = Math.max(0, Math.min(1, (sq - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1)));
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

/** 正吻（第 5 轮）：各部件用圆边挤出（pillow），吻尾涡卷截面近乎圆管、法线平滑；龙头、吻身倒圆；浮雕全部圆边。
 *  第 6 轮：吻尾分节变薄 + 鳍瓣，吻身鳞片铺满、龙爪放大，浮雕贴合圆边曲面（conform）。三角形 q1 约 8.4k / q0 约 2.7k。 */
function wenSlab(w, q) {
  const mb = new MeshBuilder();
  const hi = q >= 1, sg = hi ? 2 : 1, sub = hi ? 2 : 1;
  const t = w / 2, hw = w * 0.62;
  // 吻座（方正，小圆边）
  pillow(mb, [[-0.42, 0], [0.36, 0], [0.36, 0.06], [0.33, 0.09], [-0.4, 0.09], [-0.42, 0.06]], t + 0.03, 0.018, hi ? 2 : 1);
  // 吻身：轮廓圆顺 + 大圆边
  const body = [[-0.08, 0.08], [0.3, 0.08], [0.315, 0.3], [0.3, 0.55], [0.27, 0.74], [0.18, 0.82], [0.08, 0.87], [-0.06, 0.87], [-0.1, 0.72]];
  const bodyO = hi ? crClosed(body, 2) : body, bodyR = t * 0.6;
  pillow(mb, bodyO, t, bodyR, sg);
  // 龙头（比吻身厚）：轮廓轻度圆顺（牙齿仍在），圆边
  const headO = hi ? crClosed(HEAD, sub) : HEAD, headR = hw * 0.45;
  pillow(mb, headO, hw, headR, sg, { sharp: 0.1 });
  // 吻尾：自吻身顶部向上、再向外翻卷成涡；截面近乎圆管（倒角半径 = 0.92 × 半宽）。
  // 第 6 轮：分四节、逐节变薄（0.42w → 0.22w），前一节的圆端压在后一节上，读成节节外卷的尾；
  // 原来整条等厚，卷尾末端成了一块又高又薄的竖板，节棱是平贴的细条、在圆面上悬空。
  const tp = [[0.04, 0.8, 0.14], [0.02, 0.95, 0.12], [0.14, 1.07, 0.1], [0.32, 1.04, 0.088], [0.415, 0.89, 0.078], [0.35, 0.745, 0.068], [0.21, 0.72, 0.056], [0.14, 0.81, 0.046], [0.19, 0.9, 0.036], [0.27, 0.88, 0.026]];
  const tsub = hi ? 4 : 3;
  const tail = crSpline(tp, tsub);
  {
    const N = tail.length, cuts = [0, 0.32, 0.56, 0.78, 1].map((f) => Math.round(f * (N - 1))), tk = [0.42, 0.35, 0.28, 0.22];
    for (let c = 0; c < 4; c++) {
      const seg = tail.slice(cuts[c], Math.min(N, cuts[c + 1] + (c < 3 ? 2 : 1)));
      pillow(mb, band(seg), w * tk[c], bandR(seg, 0.92), 2);
    }
  }
  // 吻尾鳍瓣（第 6 轮）：卷尾第一圈外缘一排后掠的火焰形鳍瓣，比卷尾薄，自卷尾圆边里长出
  {
    const cum = [0]; for (let i = 1; i < tail.length; i++) cum.push(cum[i - 1] + Math.hypot(tail[i][0] - tail[i - 1][0], tail[i][1] - tail[i - 1][1]));
    const s0 = cum[tsub * 1] + 0.02, s1 = cum[tsub * 5], nL = hi ? 8 : 6, ds = (s1 - s0) / nL;
    const off = (sq, k, lean = 0) => { const [x, y, hwid, tx, ty] = along(tail, cum, sq); const d = hwid * k[0] + (k[1] || 0); return [x - ty * d - tx * lean, y + tx * d - ty * lean]; };
    const outer = [], inner = [];
    for (let j = 0; j < nL; j++) {
      const sa = s0 + j * ds, L = 0.035 + 0.25 * along(tail, cum, sa + ds * 0.4)[2];
      // 一瓣：自根部鼓出、尖端向卷尾根部后掠的火焰形（凸轮廓，尖角保留）
      outer.push(off(sa, [0.8]));
      if (hi) outer.push(off(sa + ds * 0.2, [1.0, L * 0.55], ds * 0.25));
      outer.push(off(sa + ds * 0.32, [1.0, L], ds * 0.9));                  // 鳍尖
      if (hi) outer.push(off(sa + ds * 0.62, [1.0, L * 0.62], ds * 0.2));
      outer.push(off(sa + ds * 0.9, [1.0, L * 0.18], 0));
    }
    outer.push(off(s1, [0.75]));
    for (let k = 0; k <= nL; k++) inner.push(off(s1 - k * ds, [0.25]));
    pillow(mb, [...outer, ...inner], w * 0.12, 0.016, 1, { sharp: 0.5 });
  }
  // 背鳍（外侧一排锯齿，尖角保留）
  const fin = [[0.24, 0.2]];
  for (let i = 0; i < 6; i++) { const y = 0.22 + i * 0.09; fin.push([0.29, y], [0.405 - i * 0.01, y + 0.075], [0.3, y + 0.06]); }
  fin.push([0.24, 0.78]);
  pillow(mb, fin, 0.034, 0.02, hi ? 2 : 1, { sharp: 0.6 });
  // 剑把（斜插在背上）：柄、护手、剑首
  pillow(mb, [[-0.11, 0.84], [-0.06, 0.84], [-0.12, 1.12], [-0.17, 1.12]], 0.032, 0.018, hi ? 2 : 1);
  pillow(mb, [[-0.19, 0.9], [-0.02, 0.92], [-0.02, 0.96], [-0.19, 0.94]], 0.065, 0.02, hi ? 2 : 1);
  pillow(mb, hi ? crClosed([[-0.185, 1.1], [-0.11, 1.1], [-0.12, 1.16], [-0.175, 1.16]], 3) : [[-0.185, 1.1], [-0.11, 1.1], [-0.12, 1.16], [-0.175, 1.16]], 0.05, 0.03, hi ? 2 : 1);
  // 背兽：小兽头朝外（复用套兽造型）
  {
    const ts = taoshouMesh(0);
    mb.push(); mb.translate(0.34, 0.5, 0); mb.rotateY(Math.PI / 2); mb.scale(0.17, 0.17, 0.17);
    mb.merge(ts);
    mb.pop();
  }
  // 两面：眼、眉、角、鼻、须
  domeZ(mb, -0.31, 0.6, hw - 0.01, 0.066, 0.038, hi ? 11 : 6);
  domeZ(mb, -0.315, 0.6, hw + 0.024, 0.03, 0.026, hi ? 8 : 5);
  let b0 = mb.count;
  reliefR(mb, hi ? crClosed(BROW, 2) : BROW, hw - 0.01, 0.045, 0.03, hi ? 2 : 1);
  conform(mb, b0, headO, hw, headR);
  const horn = [[-0.14, 0.7], [-0.05, 0.735], [0.1, 0.86], [0.17, 0.94], [0.11, 0.92], [0.0, 0.84], [-0.13, 0.765]];
  for (const s of [1, -1]) pillow(mb, horn, 0.03, 0.026, hi ? 2 : 1, { zc: s * (hw * 0.55 + 0.02), sharp: 0.2 });
  if (hi) {
    b0 = mb.count;
    reliefR(mb, crClosed(NOSTRIL, 2), hw - 0.01, 0.03, 0.022);
    reliefR(mb, crClosed(WHISKER, 2), hw - 0.01, 0.026, 0.018);
    // 上唇线、下颚线（细棱）
    const lip = crSpline([[-0.6, 0.56, 0.009], [-0.48, 0.5, 0.009], [-0.3, 0.47, 0.008], [-0.16, 0.45, 0.005]], 3);
    reliefR(mb, band(lip), hw - 0.008, 0.016, bandR(lip, 0.9));
    const jaw = crSpline([[-0.51, 0.265, 0.009], [-0.38, 0.235, 0.009], [-0.22, 0.215, 0.006]], 3);
    reliefR(mb, band(jaw), hw - 0.008, 0.016, bandR(jaw, 0.9));
    conform(mb, b0, headO, hw, headR);
    // 吻身两面（第 6 轮加深）：错行鱼鳞铺满龙头以外的吻身（原来只有顶部 9 片、凸起 0.016），凸起 0.024，
    // 贴合吻身圆边；龙爪加厚。
    b0 = mb.count;
    for (let r = 0; r < 13; r++) for (let c = 0; c < 6; c++) {
      const cx = -0.03 + c * 0.064 + (r % 2) * 0.032, cy = 0.84 - r * 0.056;
      if (polyDist(HEAD, cx, cy) > -0.04) continue;                       // 龙头（更厚）盖住的部分
      if (polyDist(bodyO, cx, cy) < 0.035) continue;                      // 太靠轮廓
      if (cx > 0.04 && cx < 0.29 && cy > 0.41 && cy < 0.66) continue;     // 龙爪
      // 鳞片：下缘半圆、上缘微拱；凸起由上缘（齐平）到下缘（0.024）渐增，鳞鳞相压
      const sc = []; for (let k = 0; k <= 6; k++) { const a = Math.PI * (k / 6); sc.push([cx + Math.cos(a) * 0.034, cy + 0.012 - Math.sin(a) * 0.036]); }
      sc.push([cx - 0.017, cy + 0.02], [cx + 0.017, cy + 0.02]);
      const s0 = mb.count;
      reliefR(mb, sc.slice(0, 7).concat([sc[8], sc[7]]), t - 0.006, 0.024, 0.014, 1);
      const P = mb.P.a, zb = t - 0.006;
      for (let i = s0; i < mb.count; i++) { const az = Math.abs(P[i * 3 + 2]); if (az > zb) { const f = Math.max(0.12, Math.min(1, (cy + 0.02 - P[i * 3 + 1]) / 0.05)); P[i * 3 + 2] = Math.sign(P[i * 3 + 2]) * (zb + (az - zb) * f); } }
    }
    // 龙爪：前臂 + 三趾（截面圆）
    // 龙爪（第 6 轮放大）：粗壮前臂自外缘斜伸、肘后一撮毛，掌心 + 三趾张开抓向吻身
    const arm = crSpline([[0.27, 0.64, 0.04], [0.2, 0.58, 0.043], [0.14, 0.53, 0.038]], 3);
    reliefR(mb, band(arm), t - 0.01, 0.05, bandR(arm, 0.85));
    pillow(mb, crClosed([[0.255, 0.6], [0.29, 0.56], [0.27, 0.6], [0.29, 0.62]], 2), 0.012, 0.008, 1, { zc: t + 0.012 });
    pillow(mb, crClosed([[0.24, 0.61], [0.285, 0.555], [0.265, 0.6], [0.285, 0.625]], 2), 0.012, 0.008, 1, { zc: -t - 0.012 });
    domeZ(mb, 0.125, 0.515, t - 0.012, 0.045, 0.045, 8);
    for (let k = -1; k <= 1; k++) {
      const toe = [[0.12, 0.51, 0.022], [0.07 + k * 0.004, 0.5 + k * 0.04, 0.016], [0.04 + k * 0.012, 0.475 + k * 0.07, 0.008]];
      reliefR(mb, band(crSpline(toe, 2)), t - 0.01, 0.044, bandR(crSpline(toe, 2), 0.9));
    }
    conform(mb, b0, bodyO, t, bodyR);
  }
  return mb;
}
/** 套兽缓存几何（头长约 1，+Z 朝外，原点 = 套筒中心偏前） */
export function taoshouMesh(q = 1) {
  const key = `t5:${q}`;
  if (_cache.has(key)) return _cache.get(key);
  const mb = taoshouSlab(q);
  flatUV(mb);
  _cache.set(key, mb);
  return mb;
}
/** 第 3 轮 SDF 套兽（保留备查，?legacy 不再使用） */
export function taoshouMeshSDF(q = 1) {
  const key = `t:${q}`;
  if (_cache.has(key)) return _cache.get(key);
  return bake(key, taoshouSDF(), [-0.42, -0.36, -0.56], [0.42, 0.48, 0.58], q ? 1 / 22 : 1 / 11);
}
/** 套兽（第 5 轮）：与正吻同一套"圆边雕刻"语言——方筒套口 + 张口龙头侧影（正吻龙头轮廓反向）厚挤出、大圆边，
 *  两侧眼珠、眉棱、后掠双角、鬃卷。局部 +Z 朝外，y 向上，头长约 1（z ∈ [-0.55, 0.52]）。三角形 q1 约 2.6k / q0 约 0.9k。 */
function taoshouSlab(q) {
  const mb = new MeshBuilder();
  const hi = q >= 1, sg = hi ? 3 : 1;
  mb.push(); mb.rotateY(-Math.PI / 2); // 局部 x（轮廓前方）→ +Z
  // 套筒：方口，套在仔角梁头上
  pillow(mb, [[-0.55, -0.2], [-0.06, -0.2], [-0.06, 0.2], [-0.55, 0.2]], 0.2, 0.035, hi ? 2 : 1);
  // 龙头：正吻龙头侧影左右翻转（口朝前），厚、圆
  const k = 1.02, H3 = HEAD.map(([x, y]) => [-x * k - 0.16, (y - 0.44) * k]);
  pillow(mb, hi ? crClosed(H3, 2) : H3, 0.21, 0.1, sg, { sharp: 0.1 });
  const ex = (x) => -x * k - 0.16, ey = (y) => (y - 0.44) * k;
  // 眼（两侧）、眉
  domeZ(mb, ex(-0.31), ey(0.6), 0.2, 0.07, 0.045, hi ? 12 : 6);
  domeZ(mb, ex(-0.315), ey(0.6), 0.235, 0.032, 0.026, hi ? 8 : 5);
  const B3 = BROW.map(([x, y]) => [ex(x), ey(y)]);
  reliefR(mb, hi ? crClosed(B3, 2) : B3, 0.2, 0.05, 0.035, hi ? 2 : 1);
  if (hi) {
    reliefR(mb, crClosed(NOSTRIL.map(([x, y]) => [ex(x), ey(y)]), 2), 0.2, 0.035, 0.025);
    reliefR(mb, crClosed(WHISKER.map(([x, y]) => [ex(x), ey(y)]), 2), 0.2, 0.03, 0.02);
  }
  // 双角：自额顶向后上方
  const horn = [[0.08, 0.2], [0.0, 0.25], [-0.2, 0.36], [-0.34, 0.42], [-0.28, 0.35], [-0.12, 0.25], [0.02, 0.15]];
  for (const s of [1, -1]) pillow(mb, horn, 0.035, 0.03, hi ? 2 : 1, { zc: s * 0.12, sharp: 0.2 });
  // 鬃卷：两侧各一串向后的卷
  for (const s of [1, -1]) {
    const m = crSpline([[0.02, 0.12, 0.06], [-0.14, 0.16, 0.055], [-0.3, 0.1, 0.045], [-0.36, -0.02, 0.035], [-0.3, -0.08, 0.02]], hi ? 4 : 2);
    pillow(mb, band(m), 0.04, bandR(m, 0.9), hi ? 2 : 1, { zc: s * 0.2 });
  }
  mb.pop();
  return mb;
}

/** 垂兽 / 戗兽（第 4 轮）：雕刻板造型——兽座 + 张口龙头侧影（与正吻同一龙头轮廓）+ 后掠双角 + 鬃卷，两面眼、眉浮雕。
 *  高 1、面朝 +Z（龙口朝戗脊外端），x 为厚度方向。 */
function chuishouSlab(q) {
  const mb = new MeshBuilder();
  const hi = q >= 1, sg = hi ? 2 : 1;
  const hw = 0.17;
  mb.push(); mb.rotateY(Math.PI / 2);
  // 兽座（脊筒子上的方座）
  pillow(mb, [[-0.36, 0], [0.3, 0], [0.3, 0.2], [0.26, 0.24], [-0.32, 0.24], [-0.36, 0.2]], 0.2, 0.025, hi ? 2 : 1);
  // 龙头：正吻龙头轮廓整体上移、外移
  const H2 = HEAD.map(([x, y]) => [x * 0.95 + 0.22, y * 0.95 + 0.14]);
  pillow(mb, H2, hw, hw * 0.5, 1, { sharp: 0.1 });   // 第 6 轮：倒角 1 段（远看无差，省三角形给仙人、正吻）
  // 后颈与鬃卷（向后上方的一排卷）
  const neck = [[0.18, 0.2], [0.3, 0.24], [0.33, 0.5], [0.3, 0.74], [0.2, 0.86], [0.12, 0.8], [0.2, 0.5]];
  pillow(mb, hi ? crClosed(neck, 2) : neck, hw * 0.8, hw * 0.45, 1);
  const mane = crSpline([[0.24, 0.84, 0.05], [0.34, 0.95, 0.04], [0.42, 0.9, 0.032], [0.4, 0.82, 0.024], [0.35, 0.84, 0.014]], hi ? 5 : 2);
  pillow(mb, band(mane), hw * 0.55, bandR(mane, 0.92), hi ? 2 : 1);
  const horn = [[0.02, 0.83], [0.1, 0.86], [0.26, 1.0], [0.32, 1.06], [0.25, 1.04], [0.1, 0.95], [-0.02, 0.88]];
  for (const s2 of [1, -1]) pillow(mb, horn, 0.03, 0.026, hi ? 2 : 1, { zc: s2 * (hw * 0.5 + 0.02), sharp: 0.2 });
  const ex = (x) => x * 0.95 + 0.22, ey = (y) => y * 0.95 + 0.14;
  domeZ(mb, ex(-0.31), ey(0.6), hw - 0.01, 0.064, 0.036, hi ? 10 : 6);
  domeZ(mb, ex(-0.315), ey(0.6), hw + 0.022, 0.03, 0.026, hi ? 8 : 5);
  const B2 = BROW.map(([x, y]) => [ex(x), ey(y)]);
  reliefR(mb, hi ? crClosed(B2, 2) : B2, hw - 0.01, 0.045, 0.03, hi ? 2 : 1);
  if (hi) {
    reliefR(mb, crClosed(NOSTRIL.map(([x, y]) => [ex(x), ey(y)]), 2), hw - 0.01, 0.03, 0.022);
    reliefR(mb, crClosed(WHISKER.map(([x, y]) => [ex(x), ey(y)]), 2), hw - 0.01, 0.026, 0.018);
  }
  mb.pop();
  return mb;
}
