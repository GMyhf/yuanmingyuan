// 第 7 轮：近景镜头（src/world/shots.js 的 CLOSE_SHOTS，12 起）专用的精细档。归属：jiuzhou。
//
// 做法：不改任何几何、散布与随机序列，只在"相机离某个近景机位 < CAM_R 且离网格包围盒 < MESH_R"时，
// 把本模块合并网格里的铺地材质（arch-cn 的 paving 方砖、path 条砖）换成本文件的近看版着色器；其他时候换回原材质。
// 镜头 1–11 的机位都在近景机位 CAM_R 之外，材质一律是原版，像素与三角形不变。近看版只改着色，三角形为 0 增量。
//
// 近看版方砖 / 条砖（4K、1–20 m）：与 brick.js 同一砌法（同样的错缝和砖 id，远近交接不跳），另加
//   缝宽不匀、缝里积土与青苔、零星小草，砖边倒棱磨圆，缺角，砖面剥落（掉皮），发丝裂缝，整块微倾，
//   毫米级风化坑，窑变色差，泛碱白斑，凹处积尘；法线由米制高度场按屏幕导数求得，按像素足迹淡出防闪烁。
import * as THREE from 'three';
import { proceduralMaterial, cached } from '../../core/materials.js';
import { AUX_VERTEX_HEAD, AUX_VERTEX_PRE, NOISE_TEX_HEAD, noiseTexture, marbleMaterial } from '../../materials/marble.js';
import { CLOSE_SHOTS } from '../../world/shots.js';

const CAM_R = 30;    // 相机离近景机位多近才启用（成片运镜的采样机位也算）
const MESH_R = 90;   // 网格包围盒离相机多近才换材质
const BRIDGE_R = 70; // 拱桥精模：桥离相机多近才显示

// 与 brick.js 的 paving / path 同色、同砖长（砖 id 一致）
const VAR = {
  'brick-paving': { id: 0, c: [0.20, 0.205, 0.20], mortar: [0.33, 0.32, 0.30], L: 0.55, H: 0.55 },
  'brick-path': { id: 1, c: [0.21, 0.215, 0.21], mortar: [0.34, 0.33, 0.31], L: 0.30, H: 0.15 },
};

const VHEAD = AUX_VERTEX_HEAD + /* glsl */ `varying vec2 vJcUv;`;
const VPRE = AUX_VERTEX_PRE + /* glsl */ `vJcUv = uv;`;

const HEAD = /* glsl */ `
${NOISE_TEX_HEAD}
varying vec4 vCgAux;
varying vec2 vJcUv;
uniform vec3 uJcBC, uJcMC;
uniform vec4 uJcP;   // x 变体, y 砖长 L, z 皮宽 H
float jcH;           // 高度（米，0 = 砖面）
float jcRough;
float jcAO;
`;

const COLOR = /* glsl */ `
  vec3 N = cgN;
  bool horiz = N.y > 0.7;
  vec2 q = (vCgAux.w > 0.5) ? vJcUv : cgP.xz;
  float L = uJcP.y, H = uJcP.z;
  // 与 brick.js 同一砌法：行错半砖
  float row = floor(q.y / H);
  float xs = q.x / L + 0.5 * mod(row, 2.0);
  vec2 id = vec2(floor(xs), row);
  vec2 f = vec2(fract(xs) * L, fract(q.y / H) * H);
  vec2 e2 = min(f, vec2(L, H) - f);
  float fp = max(length(fwidth(q)), 1e-5);                 // 一个像素跨多少米
  float fadeMm = 1.0 - smoothstep(0.0015, 0.006, fp);      // 毫米级细节
  float fadeCm = 1.0 - smoothstep(0.006, 0.025, fp);       // 厘米级细节（缝、倒棱、缺角）
  float hA = cgHash12(id), hB = cgHash12(id + 37.1), hC = cgHash12(id + 91.7), hD = cgHash12(id + 13.3);
  vec4 nE = cgN4(vec3(q * 34.0, 1.0 + hA * 7.0));          // 约 3 cm
  vec4 nF = cgN4(vec3(q * 140.0, 5.0 + hB * 3.0));         // 约 7 mm
  vec4 nM = cgN4(vec3(q * 5.5, 3.0 + hB * 5.0));           // 约 18 cm
  vec4 nL = cgN4(vec3(q * 0.6, 11.0));                     // 约 1.7 m
  vec3 c = uJcBC;
  jcH = 0.0; jcRough = 0.88; jcAO = 1.0;
  if (horiz) {
    // 缝：半缝宽 3.5–8 mm，沿缝厘米级抖动
    float jw = 0.0028 + 0.0025 * hB + 0.003 * nE.x;
    float d = min(e2.x, e2.y) - jw;
    // 砖边磨圆：倒棱宽 4–22 mm，个别砖边磨得厉害
    float wB = 0.004 + 0.018 * smoothstep(0.45, 0.85, nM.x) * (0.4 + 0.6 * hD);
    float bev = 1.0 - smoothstep(0.0, wB, d);
    // 缺角：每个角独立，约 45% 的角磕掉 1.5–6 cm
    vec2 cs = step(vec2(L, H) * 0.5, f);
    float hc = cgHash12(id * 2.0 + cs + 5.0);
    float cr = hc > 0.5 ? (0.02 + 0.05 * (hc - 0.5) / 0.5) : 0.0;
    float chip = cr > 0.0 ? 1.0 - smoothstep(cr - 0.003, cr + 0.003, e2.x + e2.y + 0.012 * (nE.z - 0.5)) : 0.0;
    // 掉皮：砖面局部剥落 2–4 mm（不规则斑块）
    // （阈值很窄的遮罩用浮点哈希噪声：3D 噪声贴图是 8 位的，窄阈值会出台阶状锯齿）
    float sp = cgVfbm2(q * 7.0 + id * 3.71, 3) + 0.08 * (cgVnoise2(q * 60.0) - 0.5);
    float spall = smoothstep(0.715, 0.725, sp) * step(0.72, hD) * fadeCm;
    // 发丝裂缝：约 1/10 的砖有一道，只裂一段（不贯通），线身随噪声弯折
    float crack = 0.0;
    if (hC > 0.9) {
      float a = hA * 6.2832;
      vec2 cn = vec2(cos(a), sin(a)), ct = vec2(-cn.y, cn.x);
      vec2 cc = vec2(L, H) * (0.3 + 0.4 * vec2(hB, hD));
      float tl = dot(f - cc, ct);
      float wob = 0.012 * (cgVnoise2(vec2(tl * 18.0, hA * 50.0)) - 0.5) + 0.003 * (cgVnoise2(vec2(tl * 90.0, hB * 50.0)) - 0.5);
      float dl = abs(dot(f - cc, cn) + wob);
      float len = L * (0.25 + 0.3 * hB);
      float wcr = (0.0005 + 0.0006 * nE.z) * (1.0 - smoothstep(len * 0.6, len, abs(tl)));
      crack = (1.0 - smoothstep(wcr, wcr + max(fp, 0.0008), dl)) * step(abs(tl), len) * fadeCm;
    }
    // 砂眼：毫米级小黑点
    vec3 vp = cgVoronoi2(q * 160.0 + hA * 17.0);
    float pore = (1.0 - smoothstep(0.05, 0.12, vp.x)) * step(0.6, vp.z) * fadeMm;
    // 高度场（米）
    float top = (hA - 0.5) * 0.004 * (f.x / L - 0.5) + (hC - 0.5) * 0.004 * (f.y / H - 0.5);
    top += -0.0012 * smoothstep(0.55, 0.8, nF.w) * fadeMm + 0.0007 * (nE.w - 0.5) * fadeMm;
    top += -0.0006 * (nM.y - 0.5);
    top -= 0.002 * spall;
    top -= 0.0006 * pore;
    top -= 0.005 * bev * bev * fadeCm;
    top -= 0.008 * chip * fadeCm;
    top -= 0.003 * crack;
    float inJ = (1.0 - smoothstep(-max(fp, 0.0006), max(fp, 0.0006), d)) * fadeCm;
    float mortarH = -0.009 + 0.004 * nE.y + 0.0015 * (nF.y - 0.5) * fadeMm;
    jcH = mix(top, mortarH, inJ);

    // 颜色：逐砖深浅、窑变冷暖、大块新旧
    vec3 b = uJcBC * (0.78 + 0.44 * hA) * (0.9 + 0.2 * nL.x);
    b *= mix(vec3(1.0), vec3(1.08, 1.0, 0.9), step(0.84, hB));
    b *= mix(vec3(1.0), vec3(0.92, 0.97, 1.05), step(hB, 0.1));
    b *= 0.9 + 0.2 * mix(0.5, nF.z, fadeMm) + 0.06 * (nE.z - 0.5);
    // 掉皮面：露出的砖芯颗粒粗、略暗偏黄；砂眼
    b = mix(b, b * vec3(0.78, 0.74, 0.66) * (0.8 + 0.4 * nF.y), spall * 0.9);
    b *= 1.0 - 0.45 * pore;
    // 泛碱白斑（大尺度 × 中尺度）
    b = mix(b, vec3(0.40, 0.395, 0.37), 0.22 * smoothstep(0.66, 0.86, nL.y) * smoothstep(0.35, 0.75, nM.y));
    // 凹处积尘：倒棱、缺角、坑
    float low = clamp(-(jcH - top * (1.0 - inJ)) / 0.006, 0.0, 1.0) * (1.0 - inJ);
    low = max(low, max(bev * 0.6, chip) * fadeCm);
    b *= 1.0 - 0.25 * chip * fadeCm;
    vec3 dust = vec3(0.23, 0.21, 0.17);
    b = mix(b, dust, 0.35 * low * (0.5 + 0.5 * nM.w));
    // 青苔：大尺度阴湿区沿缝和砖边爬
    float moss = smoothstep(0.5, 0.78, nL.z + 0.35 * (nM.x - 0.5));
    b = mix(b, vec3(0.045, 0.07, 0.022), moss * (1.0 - smoothstep(0.0, 0.025 + 0.02 * nE.x, d)) * 0.55 * fadeCm);
    // 缝：油灰 → 积土 → 苔；零星小草（缝内的细长绿斑）
    vec3 mort = uJcMC * (0.72 + 0.3 * nE.z);
    mort = mix(mort, vec3(0.12, 0.11, 0.085), 0.45 + 0.3 * nM.w);
    mort = mix(mort, vec3(0.04, 0.065, 0.018), moss * 0.85);
    vec4 nG = cgN4(vec3(q * 90.0, 17.0));
    float tuft = smoothstep(0.72, 0.8, nM.x * 0.6 + nG.x * 0.4 + 0.25 * moss) * (1.0 - smoothstep(0.0, 0.008 + 0.01 * nG.y, d));
    mort = mix(mort, vec3(0.05, 0.11, 0.02) * (0.7 + 0.6 * nG.z), tuft);
    c = mix(b, mort, inJ);
    c = mix(c, vec3(0.05, 0.11, 0.02) * (0.7 + 0.6 * nG.z), tuft * 0.8 * fadeCm);
    c = mix(c, c * 0.3, crack);
    jcH += 0.004 * tuft * fadeCm;
    // 粗糙度：砖面 0.86，剥落 0.95，缝和苔 0.95，行走磨光处（大尺度噪声高、积尘低）0.7
    float polish = smoothstep(0.6, 0.85, nL.w) * (1.0 - clamp(vCgAux.x * 2.0, 0.0, 1.0));
    jcRough = mix(0.86 - 0.16 * polish, 0.95, max(max(inJ, spall * 0.4), moss * 0.7));
    jcAO = (1.0 - 0.45 * inJ) * (1.0 - 0.25 * low);
  } else {
    c *= 0.85 + 0.25 * nM.x;
  }
  c = mix(c, vec3(0.04), clamp(vCgAux.x, 0.0, 1.0) * 0.5);
  diffuseColor.rgb *= c;
`;
const ROUGH = /* glsl */ `roughnessFactor = jcRough;`;
const NORMAL = /* glsl */ `
  {
    vec3 dpdx = dFdx(cgP), dpdy = dFdy(cgP);
    float dhdx = dFdx(jcH), dhdy = dFdy(jcH);
    vec3 r1 = cross(dpdy, cgN), r2 = cross(cgN, dpdx);
    float det = dot(dpdx, r1);
    vec3 g = sign(det) * (dhdx * r1 + dhdy * r2) / max(abs(det), 1e-12);
    cgBump = clamp(-g, vec3(-0.8), vec3(0.8));
  }
`;
const AO = /* glsl */ `cgAO = (1.0 - 0.6 * clamp(vCgAux.x, 0.0, 1.0)) * jcAO;`;

/** 近看版铺地材质（name 取原材质名：'brick-paving' | 'brick-path'） */
export function closePavingMaterial(name) {
  const P = VAR[name];
  if (!P) return null;
  return cached('jz:close:' + name, () => {
    const m = proceduralMaterial({
      name: 'jz-close-' + name,
      params: { color: 0xffffff, roughness: 0.86, metalness: 0 },
      uniforms: {
        uJcBC: { value: new THREE.Vector3(...P.c) },
        uJcMC: { value: new THREE.Vector3(...P.mortar) },
        uJcP: { value: new THREE.Vector4(P.id, P.L, P.H, 0) },
        uNoise3D: { value: noiseTexture() },
      },
      vertexHead: VHEAD, vertexPre: VPRE,
      head: HEAD, color: COLOR, roughness: ROUGH, normal: NORMAL, ao: AO,
    });
    m.userData.auxZGround = true;
    return m;
  });
}

/** 相机位置是否在某个近景机位附近 */
export function nearCloseCam(p, r = CAM_R) {
  for (const s of CLOSE_SHOTS) if (Math.hypot(p.x - s.pos[0], p.y - s.pos[1], p.z - s.pos[2]) < r) return true;
  return false;
}

/**
 * 安装近景换材质：roots 为本模块加进场景的网格组。
 * 换档时机：applyShot（onShot）、成片锁定（onLodLock，任一采样机位满足即换）、交互漫游（onUpdate，节流）。
 */
export function installCloseups(engine, roots) {
  if (engine.params?.get?.('jzClose') === '0') return { swaps: 0, bridges: 0, tris: 0 };
  const swaps = [];
  const box = new THREE.Box3();
  for (const r of roots) {
    r.updateMatrixWorld(true);
    r.traverse((o) => {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      const cm = closePavingMaterial(o.material.name);
      if (!cm) return;
      box.setFromObject(o);
      // 只登记离某个近景机位不太远的网格
      let dmin = Infinity;
      for (const s of CLOSE_SHOTS) dmin = Math.min(dmin, box.distanceToPoint(new THREE.Vector3(...s.pos)));
      if (dmin > MESH_R) return;
      swaps.push({ o, orig: o.material, close: cm, box: box.clone() });
    });
  }
  // 近景桥精模（registerArchBridge 登记的，默认隐藏）
  const bridges = BRIDGES.splice(0);
  for (const b of bridges) engine.add(b.grp, { castShadow: true, receiveShadow: true });
  if (!swaps.length && !bridges.length) return { swaps: 0, bridges: 0, tris: 0 };
  // 近看材质挂在一个不可见的占位网格上，让 prepareScene 一并打补丁（不在渲染时晚补）
  const holder = new THREE.Group();
  holder.name = 'jz:close:holder';
  for (const m of new Set(swaps.map((s) => s.close))) {
    const dummy = new THREE.Mesh(new THREE.BufferGeometry(), m);
    dummy.visible = false; dummy.frustumCulled = false;
    holder.add(dummy);
  }
  engine.scene.add(holder);
  let state = null;
  const apply = (cams) => {
    const key = [];
    const near = cams.filter((p) => nearCloseCam(p));
    for (const s of swaps) {
      const on = near.some((p) => s.box.distanceToPoint(p) < MESH_R);
      key.push(on ? 1 : 0);
      s.o.material = on ? s.close : s.orig;
    }
    for (const b of bridges) {
      const on = near.some((p) => b.box.distanceToPoint(p) < BRIDGE_R);
      key.push(on ? 1 : 0);
      b.grp.visible = on;
    }
    const k = key.join('');
    if (k !== state && key.some(Boolean)) console.log(`[jiuzhou] 近景精细档：铺地 ${key.slice(0, swaps.length).filter(Boolean).length} 个网格、拱桥精模 ${key.slice(swaps.length).filter(Boolean).length} 座`);
    state = k;
  };
  engine.onShot(() => apply([engine.camera.position]));
  engine.onLodLock?.((cam, cams) => apply(cams.map((c) => c.position)));
  let last = -1;
  engine.onUpdate((t) => {
    if (engine.lodLocked) return;
    if (t - last > 0.25 || t < last) { last = t; apply([engine.camera.position]); }
  });
  return { swaps: swaps.length, bridges: bridges.length, tris: bridges.reduce((a, b) => a + b.tris, 0) };
}

// ====================================================================== 单孔石拱桥近景精模（镜头 14）
// 叠加在 arch-cn buildBridge('arch1') 之上（参数与其完全一致：rise、拱半径、起拱线都按同一公式反算），只在近景镜头可见：
//   券脸石：原来的一圈光滑弧带 → 逐块楔形券石（倒棱、灰缝成 V 槽、逐块微凸不平），盖住原弧带；
//   龙门石（拱顶）：原方块 → 加大加厚的楔石，正面浮雕吸水兽面（眉弓、凸眼、蒜头鼻、张口獠牙、两侧鬃卷、短角）；
//   桥身两侧"贴皮"：贴在撞券（拱肩）面外 6 mm 的细分网格，同一汉白玉材质 + 顶点色：水线上的深绿藻带、
//   褐色水渍潮痕、自桥面向下的竖向雨痕、零星地衣斑。原桥身照常渲染（被贴皮挡住），不改原几何。
const BRIDGES = [];

// 确定性哈希与一维 / 二维值噪声（不用 engine.rng，不动任何随机序列）
const hash1 = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const hash2 = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7 + 74.7) * 43758.5453; return s - Math.floor(s); };
const sm = (t) => t * t * (3 - 2 * t);
const vn1 = (x) => { const i = Math.floor(x), f = x - i; return hash1(i) + (hash1(i + 1) - hash1(i)) * sm(f); };
const vn2 = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), fx = sm(x - i), fy = sm(y - j);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
};
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 几何收集器：position / normal / uv / aux / color + 索引 */
class GB {
  constructor() { this.p = []; this.n = []; this.u = []; this.a = []; this.c = []; this.i = []; }
  get count() { return this.p.length / 3; }
  v(p, n, a, c, uv = [0, 0]) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.a.push(...a); this.c.push(...c); this.u.push(uv[0], uv[1]); return this.count - 1; }
  /** 平面四边形 p0..p3（从正面看逆时针），法线自动 */
  quad(p0, p1, p2, p3, a, c, want = null) {
    let cs = Array.isArray(c[0]) ? c : [c, c, c, c];
    const nrm = (q0, q1, q3) => {
      const e1 = [q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]], e2 = [q3[0] - q0[0], q3[1] - q0[1], q3[2] - q0[2]];
      return [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    };
    let n = nrm(p0, p1, p3);
    // want：期望的外法线方向，绕序反了就翻过来
    if (want && n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) { [p1, p3] = [p3, p1]; cs = [cs[0], cs[3], cs[2], cs[1]]; n = n.map((x) => -x); }
    const l = Math.hypot(...n) || 1; n = n.map((x) => x / l);
    const b = this.count;
    [p0, p1, p2, p3].forEach((p, k) => this.v(p, n, a, cs[k]));
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('aux', new THREE.Float32BufferAttribute(this.a, 4));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

/** 与 arch-cn kit 'marble'（汉白玉）同参数，另开顶点色（水渍、藻带按顶点色相乘） */
function bridgeMarble() {
  return cached('jz:close:marbleVC', () => marbleMaterial({ variant: 'polished', tint: 0xf4f1ea, vertexColors: true, overrides: { weather: 0.35, lichen: 0.1, streaks: 0.45, rough: 0.5, polish: 0.35, veins: 0.45, chips: 0.05, warmth: 0.15 } }));
}

/**
 * 水渍 / 藻带 / 雨痕的顶点色（乘在汉白玉反照率上）。x 沿桥（米），y 为桥局部高度，wY 水面，top 该处桥面高。
 */
function stainAt(x, y, wY, top, seed) {
  const hw = y - wY;
  const n1 = vn1(x * 1.1 + seed), n2 = vn1(x * 0.37 + seed * 3.1), n3 = vn2(x * 2.2 + seed, y * 2.2);
  const band = 1 - smooth(0.06, 0.34 + 0.2 * n1, hw);                  // 水线上的深绿藻带
  const tide = 1 - smooth(0.3, 1.0 + 0.5 * n2 + 0.2 * n3, hw);         // 褐色潮痕（常年水位起落）
  // 竖向雨痕：自桥面压边向下，条带宽 0.1–0.4 m，越往下越淡
  const sk = Math.pow(vn1(x * 3.3 + 0.6 * vn1(x * 0.8 + seed) + seed * 7), 2.5);
  const run = sk * smooth(top - 2.6 - 1.2 * n2, top - 0.15, y);
  // 地衣：零星灰黑斑
  const lich = smooth(0.72, 0.8, vn2(x * 1.6 + 40 + seed, y * 1.6 + 9)) * (1 - band);
  let c = [1, 1, 1];
  const mul = (t, k) => { c = c.map((v, i) => v * (1 + (t[i] - 1) * k)); };
  mul([0.72, 0.68, 0.58], 0.8 * tide);
  mul([0.30, 0.36, 0.22], 0.9 * band);
  mul([0.74, 0.72, 0.66], 0.55 * run);
  mul([0.62, 0.64, 0.58], 0.6 * lich);
  return c;
}

/** 吸水兽面浮雕高度（米）：u ∈ [-1, 1] 横向，v ∈ [0, 1] 自下而上 */
function beastRelief(u, v) {
  const E = (x, y, rx, ry) => (x / rx) ** 2 + (y / ry) ** 2;
  const dome = (d, h) => (d < 1 ? h * Math.sqrt(1 - d) : 0);
  let h = 0;
  h += dome(E(u, v - 0.52, 0.86, 0.44), 0.035);                                       // 面部主体
  for (const s of [-1, 1]) {
    const ux = u - s * 0.34;
    h += 0.016 * Math.exp(-((ux / 0.26) ** 2 + ((v - 0.71 - 0.35 * ux * ux) / 0.045) ** 2)); // 眉弓（外挑）
    h += dome(E(ux, v - 0.6, 0.15, 0.085), 0.024);                                    // 凸眼
    const dp = E(ux - s * 0.02, v - 0.6, 0.05, 0.04); if (dp < 1) h -= 0.012 * (1 - dp); // 瞳孔
    h += 0.012 * Math.exp(-(((u - s * 0.47) / 0.12) ** 2 + ((v - 0.92) / 0.06) ** 2) * 1.2); // 短角
    // 两侧鬃卷：三个卷涡
    for (let k = 0; k < 3; k++) {
      const cx = s * 0.82, cy = 0.22 + 0.26 * k, dx = u - cx, dy = v - cy, rr = Math.hypot(dx * 0.9, dy);
      const ang = Math.atan2(dy, dx * s);
      h += 0.011 * (0.5 + 0.5 * Math.cos(ang + rr * 55)) * Math.exp(-((rr / 0.11) ** 2));
    }
    const dn = E(u - s * 0.09, v - 0.385, 0.05, 0.035); if (dn < 1) h -= 0.016 * (1 - dn); // 鼻孔
    // 獠牙（自上唇下垂）
    const fx = (u - s * 0.3) / 0.045, fy = (v - 0.2) / 0.08;
    if (Math.abs(fx) < 1 && fy > -1 && fy < 1) h += 0.022 * (1 - Math.abs(fx)) * (1 - Math.max(0, -fy));
  }
  h += dome(E(u, v - 0.42, 0.22, 0.12), 0.032);                                       // 蒜头鼻
  h += 0.012 * Math.exp(-(((v - 0.5) - 0.0) ** 2 / 0.004)) * Math.exp(-((u / 0.1) ** 2)); // 鼻梁
  const dm = E(u, v - 0.2, 0.56, 0.085); if (dm < 1) h -= 0.05 * Math.sqrt(1 - dm);   // 张口
  if (Math.abs(u) < 0.62) h += 0.013 * Math.exp(-(((v - 0.295 - 0.09 * u * u) / 0.024) ** 2)); // 上唇
  if (Math.abs(u) < 0.5) h += 0.009 * Math.exp(-(((v - 0.1 + 0.05 * u * u) / 0.02) ** 2));     // 下唇
  // 外框：留 6% 素边
  const fr = smooth(0.0, 0.08, 1 - Math.abs(u)) * smooth(0.0, 0.06, v) * smooth(0.0, 0.06, 1 - v);
  return h * fr;
}

/**
 * 登记一座单孔拱桥的近景精模（由 sites.js 的 bridgeAcross 调用，参数与传给 buildBridge 的一致）。
 * 离所有近景机位都远（> 160 m）时直接跳过，不建任何几何。
 */
export function registerArchBridge(engine, { cx, y0, cz, rotY, L, W, wY }) {
  if (engine.params?.get?.('jzClose') === '0') return;
  let dmin = Infinity;
  for (const s of CLOSE_SHOTS) dmin = Math.min(dmin, Math.hypot(cx - s.pos[0], cz - s.pos[2]));
  if (dmin > 160) return;
  const seed = Math.round(cx * 7 + cz * 13) % 97;
  const rise = Math.min(4.5, Math.max(1.8, L * 0.2));
  const deckY = (x) => { const t = Math.min(1, Math.abs(x) / (L / 2)); return rise * (1 - t * t * (1.6 - 0.6 * t)); };
  const r = Math.min(L * 0.3, rise - 0.75 - wY - 0.25);
  const ys = wY + 0.25;
  const AUXB = [0.7, 0.4, 0.5, 3.045];       // 桥身：ageMarble 之后的值（凹陷 0.1 + 0.6，雨渍源 0.5，条石皮高 0.45）
  const gb = new GB();
  const det = engine.quality.detail ?? 1;
  const RO = r + 0.46;                       // 券脸石外半径（盖住原弧带 r..r+0.44）
  for (const s of [-1, 1]) {
    const zf = s * (W / 2 + 0.1), zb = s * (W / 2 - 0.03);
    // ---- 券脸石（奇数块，拱顶为龙门石）
    let n = Math.round((Math.PI * (r + 0.23)) / 0.52); if (n % 2 === 0) n++;
    const mid = (n - 1) / 2;
    for (let k = 0; k < n; k++) {
      const a0 = Math.PI - (k / n) * Math.PI, a1 = Math.PI - ((k + 1) / n) * Math.PI;
      const g = 0.004 / r;
      const hk = hash1(k * 13.7 + seed + (s > 0 ? 50 : 0));
      if (k === mid) {
        // ---- 龙门石 + 吸水兽
        const ri = r - 0.07, ro = r + 0.72, zk = s * (W / 2 + 0.17);
        const am = Math.PI / 2, ha = Math.max(Math.abs(a0 - a1) / 2 - g, 0.3 / ro);
        const P = (a, rad, z) => [Math.cos(a) * rad, ys + Math.sin(a) * rad, z];
        const NU = Math.max(12, Math.round(36 * det)), NV = Math.max(14, Math.round(40 * det));
        const H = [];
        for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) H.push(beastRelief(-1 + (2 * i) / NU, j / NV));
        const at = (i, j) => H[j * (NU + 1) + i];
        const base = gb.count;
        for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
          const u = -1 + (2 * i) / NU, v = j / NV;
          // 楔形正面：横向按角度，纵向按半径（u 正向 = 从正面看向右）
          const a = am - s * u * ha, rad = ri + (ro - ri) * v;
          const h = at(i, j);
          const p = P(a, rad, zk + s * h);
          // 凹处积垢：邻域平均高于本点 → 凹
          const nb = (at(Math.max(0, i - 1), j) + at(Math.min(NU, i + 1), j) + at(i, Math.max(0, j - 1)) + at(i, Math.min(NV, j + 1))) / 4;
          const cav = Math.min(1, Math.max(0, 0.62 + (nb - h) * 45));
          gb.v(p, [0, 0, s], [cav, 0.5, 0.5, 0], stainAt(p[0], p[1], wY, deckY(p[0]), seed));
        }
        for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
          const A = base + j * (NU + 1) + i, B = A + 1, C = A + NU + 2, D = A + NU + 1;
          gb.i.push(A, B, C, A, C, D);   // 两侧的 u 都是"从正面看向右"，绕序相同
        }
        // 四周侧面（正面边缘 → 桥身内）
        const ring = [];
        for (let i = 0; i <= NU; i++) ring.push([i, 0]);
        for (let j = 1; j <= NV; j++) ring.push([NU, j]);
        for (let i = NU - 1; i >= 0; i--) ring.push([i, NV]);
        for (let j = NV - 1; j >= 1; j--) ring.push([0, j]);
        for (let q = 0; q < ring.length; q++) {
          const [i0, j0] = ring[q], [i1, j1] = ring[(q + 1) % ring.length];
          const pa = gb.p.slice((base + j0 * (NU + 1) + i0) * 3, (base + j0 * (NU + 1) + i0) * 3 + 3);
          const pb = gb.p.slice((base + j1 * (NU + 1) + i1) * 3, (base + j1 * (NU + 1) + i1) * 3 + 3);
          const qa = [pa[0], pa[1], zb], qb = [pb[0], pb[1], zb];
          const c = stainAt(pa[0], pa[1], wY, deckY(pa[0]), seed);
          gb.quad(pb, pa, qa, qb, [0.75, 0.7, 0.5, 0], c);
        }
        // 正面法线：按网格重算（之后整体 computeVertexNormals 会覆盖平面四边形，故单独处理）
        const g2 = new THREE.BufferGeometry();
        g2.setAttribute('position', new THREE.Float32BufferAttribute(gb.p.slice(base * 3, (base + (NU + 1) * (NV + 1)) * 3), 3));
        const idx = [];
        for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
          const A = j * (NU + 1) + i, B = A + 1, C = A + NU + 2, D = A + NU + 1;
          idx.push(A, B, C, A, C, D);
        }
        g2.setIndex(idx); g2.computeVertexNormals();
        const nn = g2.attributes.normal.array;
        for (let q = 0; q < nn.length; q++) gb.n[base * 3 + q] = nn[q];
        continue;
      }
      // ---- 普通券石：楔形，正面倒棱 1.5 cm，逐块微凸 / 微缩进，灰缝 8 mm
      const c = 0.015, ri = r - 0.012, ro = RO + (hk - 0.5) * 0.03;
      const zF = zf + s * (hk - 0.5) * 0.012, zE = zF - s * c;
      const b0 = a0 - g, b1 = a1 + g;
      const ci = c / ri, co = c / ro;
      const P = (a, rad, z) => [Math.cos(a) * rad, ys + Math.sin(a) * rad, z];
      const C = (p) => stainAt(p[0], p[1], wY, deckY(p[0]), seed);
      const aux = [0.66, 0.35, 0.5, 0], auxE = [0.55, 0.85, 0.5, 0], auxJ = [0.95, 0.2, 0.5, 0];
      const SEG = 3;
      const lerpA = (u, v, t) => u + (v - u) * t;
      for (let m = 0; m < SEG; m++) {
        const t0 = m / SEG, t1 = (m + 1) / SEG;
        const fa0 = lerpA(b0, b1, t0), fa1 = lerpA(b0, b1, t1);
        const ia0 = lerpA(b0 - ci, b1 + ci, t0), ia1 = lerpA(b0 - ci, b1 + ci, t1);
        const oa0 = lerpA(b0 - co, b1 + co, t0), oa1 = lerpA(b0 - co, b1 + co, t1);
        const F = [P(ia0, ri + c, zF), P(ia1, ri + c, zF), P(oa1, ro - c, zF), P(oa0, ro - c, zF)];
        gb.quad(F[0], F[1], F[2], F[3], aux, F.map(C), [0, 0, s]);
        const am = (fa0 + fa1) / 2, rin = [-Math.cos(am), -Math.sin(am), 0], rout = [Math.cos(am), Math.sin(am), 0];
        // 内弧：倒棱 + 拱腹面
        const IE = [P(fa0, ri, zE), P(fa1, ri, zE)], IB = [P(fa0, ri, zb), P(fa1, ri, zb)];
        gb.quad(IE[0], IE[1], F[1], F[0], auxE, [IE[0], IE[1], F[1], F[0]].map(C), [rin[0], rin[1], s]);
        gb.quad(IB[0], IB[1], IE[1], IE[0], aux, [IB[0], IB[1], IE[1], IE[0]].map(C), rin);
        // 外弧：倒棱 + 外弧面
        const OE = [P(fa0, ro, zE), P(fa1, ro, zE)], OB = [P(fa0, ro, zb), P(fa1, ro, zb)];
        gb.quad(F[3], F[2], OE[1], OE[0], auxE, [F[3], F[2], OE[1], OE[0]].map(C), [rout[0], rout[1], s]);
        gb.quad(OE[0], OE[1], OB[1], OB[0], aux, [OE[0], OE[1], OB[1], OB[0]].map(C), rout);
      }
      // 两侧灰缝面（倒棱 + 侧面）
      for (const [bb, sg] of [[b0, 1], [b1, -1]]) {
        const out = [-Math.sin(bb) * sg, Math.cos(bb) * sg, 0];   // 沿角度增大方向（sg = 1）或减小方向
        const fi = P(bb - sg * ci, ri + c, zF), fo = P(bb - sg * co, ro - c, zF);
        const ei = P(bb, ri, zE), eo = P(bb, ro, zE), bi = P(bb, ri, zb), bo = P(bb, ro, zb);
        gb.quad(ei, eo, fo, fi, auxE, [ei, eo, fo, fi].map(C), [out[0], out[1], s]);
        gb.quad(bi, bo, eo, ei, auxJ, [bi, bo, eo, ei].map(C), out);
      }
    }
    // ---- 桥身贴皮（撞券面外 6 mm）：列按 x、行按 t^1.8（水线附近加密）
    const zs = s * (W / 2 + 0.006);
    const NX = Math.max(60, Math.round((L / 0.1) * det)), NY = Math.max(12, Math.round(30 * det));
    const RO2 = RO - 0.02;                    // 贴皮底边压在券石外弧之下 2 cm（券石在前，挡住接缝）
    // 列：均匀 x，另在 ±r 处各插两列（拱洞外侧用水下底边、内侧用拱圈顶边），跨洞边的四边形不生成
    const cols = [];
    for (let i = 0; i <= NX; i++) {
      const x = -L / 2 + (L * i) / NX;
      if (Math.abs(Math.abs(x) - r) < 0.02) continue;
      cols.push({ x, yb: Math.abs(x) < r ? ys + Math.sqrt(RO2 * RO2 - x * x) : wY - 0.15 });
    }
    for (const sx of [-1, 1]) {
      cols.push({ x: sx * r, yb: wY - 0.15, o: sx * 1e-6 });
      cols.push({ x: sx * r, yb: ys + Math.sqrt(RO2 * RO2 - r * r), o: -sx * 1e-6 });
    }
    cols.sort((a, b) => (a.x + (a.o || 0)) - (b.x + (b.o || 0)));
    const base = gb.count;
    for (const cl of cols) {
      const yt = deckY(cl.x) - 0.05;
      for (let j = 0; j <= NY; j++) {
        const y = cl.yb + (yt - cl.yb) * Math.pow(j / NY, 1.8);
        gb.v([cl.x, y, zs], [0, 0, s], AUXB, stainAt(cl.x, y, wY, deckY(cl.x), seed));
      }
    }
    for (let i = 0; i < cols.length - 1; i++) {
      if (cols[i + 1].x - cols[i].x < 1e-4) continue;
      for (let j = 0; j < NY; j++) {
        const A = base + i * (NY + 1) + j, B = A + NY + 1, C = B + 1, D = A + 1;
        if (s > 0) gb.i.push(A, B, C, A, C, D); else gb.i.push(A, C, B, A, D, C);
      }
    }
  }
  // ---- 拱洞内：两侧金刚墙（起拱线以下的竖直面）与拱腹的贴皮，带同样的水渍
  {
    const ri = r - 0.006, NZ = Math.max(8, Math.round(16 * det));
    for (const sx of [-1, 1]) {
      // 金刚墙：x = sx·ri，y ∈ [wY − 0.15, ys]，法线朝拱洞中心
      const NYw = 10, base = gb.count;
      for (let k = 0; k <= NZ; k++) for (let j = 0; j <= NYw; j++) {
        const z = -W / 2 + (W * k) / NZ, y = wY - 0.15 + (ys - wY + 0.15) * Math.pow(j / NYw, 1.5);
        gb.v([sx * ri, y, z], [-sx, 0, 0], AUXB, stainAt(sx * r + z * 0.37, y, wY, deckY(sx * r), seed + 5));
      }
      for (let k = 0; k < NZ; k++) for (let j = 0; j < NYw; j++) {
        const A = base + k * (NYw + 1) + j, B = A + NYw + 1, C = B + 1, D = A + 1;
        if (sx > 0) gb.i.push(A, B, C, A, C, D); else gb.i.push(A, C, B, A, D, C);
      }
      // 拱腹：自起拱线沿圆弧一直贴到拱顶（只贴到水线以上 2 m 会在贴皮上沿留下一道明暗分界）
      const aMax = Math.PI / 2;
      const NA = Math.max(12, Math.round((aMax * r) / 0.1));
      const base2 = gb.count;
      for (let k = 0; k <= NZ; k++) for (let j = 0; j <= NA; j++) {
        const a = (aMax * j) / NA, z = -W / 2 + (W * k) / NZ;
        const x = sx * Math.cos(a) * ri, y = ys + Math.sin(a) * ri;
        gb.v([x, y, z], [-sx * Math.cos(a), -Math.sin(a), 0], AUXB, stainAt(sx * r + z * 0.37 + a * 3, y, wY, deckY(x), seed + 5));
      }
      for (let k = 0; k < NZ; k++) for (let j = 0; j < NA; j++) {
        const A = base2 + k * (NA + 1) + j, B = A + NA + 1, C = B + 1, D = A + 1;
        if (sx > 0) gb.i.push(A, B, C, A, C, D); else gb.i.push(A, C, B, A, D, C);
      }
    }
  }
  const grp = new THREE.Group();
  grp.name = 'jz:close:bridge';
  const mesh = new THREE.Mesh(gb.geometry(), bridgeMarble());
  mesh.name = 'jz:close:bridge:stone';
  grp.add(mesh);
  grp.position.set(cx, y0, cz); grp.rotation.y = rotY;
  grp.visible = false;
  grp.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(grp);
  BRIDGES.push({ grp, box, tris: gb.i.length / 3 });
}
