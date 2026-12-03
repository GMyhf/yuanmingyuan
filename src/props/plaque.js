// 匾额：canvas 图集里逐块写字（金字蓝地 / 金字黑地，自右向左横书），金色边框。
// 每块匾的文字不同 → 不做实例化，所有匾合并成两块网格（边框、匾心），共 2 个 draw call。
//   const P = buildPlaques(slots, rng)  → { group, count, tris }
import * as THREE from 'three';
import { proceduralMaterial, cached } from '../core/materials.js';
import { PB, M } from './geo.js';
import { paint, C } from './mats.js';
import { headingToRotY } from '../world/layout.js';

const FONT = '"Kaiti SC", "STKaiti", "KaiTi", "BiauKai", "Kai", "Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", serif';

// 无名或不宜写字的建筑（东路0正房、西值房……）改用园居常见的匾名
const POOL = ['澹怀堂', '涵德书屋', '静鉴', '春雨轩', '清晖', '含韵', '翠交', '知不足', '韵松轩', '恬澹', '怡然', '养素书屋',
  '澄怀', '观妙', '德馨', '清华', '福寿', '延春', '含清', '听雨', '自得', '蔚藻', '凝晖', '涵秋', '鉴远', '敬胜斋', '虚明',
  '洞天深处', '天光云影', '长春', '静香', '惠风'];

export function plaqueText(s, i) {
  let t = s.text || s.name || s.building || '';
  t = String(t).replace(/(东|西|南|北)?(正殿|正房|配殿)$/, (m0) => (m0.length === String(t).length ? m0 : ''));
  const bad = !t || /\d|值房|朝房|厢|hall|plaque|[A-Za-z]/.test(t) || t.length > 5;
  return bad ? POOL[(i * 7 + 3) % POOL.length] : t;
}

/** 图集：每格 512×160（约 3.2:1），2048×2048 → 4 列 × 12 行 = 48 格 */
const CW = 512, CH = 160, COLS = 4, ROWS = 12, AS = 2048;

function drawCell(ctx, x0, y0, text, style, seed) {
  const blue = style === 'blue';
  // 地：蓝（青金）或黑漆，带细微刷纹
  const g = ctx.createLinearGradient(x0, y0, x0, y0 + CH);
  if (blue) { g.addColorStop(0, '#152c5e'); g.addColorStop(1, '#0f2350'); } else { g.addColorStop(0, '#1a1714'); g.addColorStop(1, '#100e0c'); }
  ctx.fillStyle = g;
  ctx.fillRect(x0, y0, CW, CH);
  let h = seed * 9301 + 49297;
  const rnd = () => { h = (h * 9301 + 49297) % 233280; return h / 233280; };
  ctx.globalAlpha = 0.06;
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = rnd() < 0.5 ? '#000' : '#fff';
    ctx.fillRect(x0 + rnd() * CW, y0 + rnd() * CH, 20 + rnd() * 120, 1);
  }
  ctx.globalAlpha = 1;
  // 字：自右向左，楷书，金色带立体感（阴影 + 高光）
  const chars = [...text].reverse();
  const n = chars.length;
  const pad = CH * 0.06;
  const cell = Math.min((CW - pad * 2) / n, CH * 0.95);
  const fs = Math.floor(Math.min(cell * 0.94, CH * 0.8)); // r5：字放大（原 0.86 / 0.74），4K 近看字占匾心约七成高
  ctx.font = `bold ${fs}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const total = cell * n;
  const xs = x0 + (CW - total) / 2 + cell / 2;
  for (let i = 0; i < n; i++) {
    const cx = xs + i * cell, cy = y0 + CH / 2 + fs * 0.03;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(chars[i], cx + 2.5, cy + 3);
    const gg = ctx.createLinearGradient(cx, cy - fs / 2, cx, cy + fs / 2);
    gg.addColorStop(0, '#f6dd92'); gg.addColorStop(0.45, '#e0b45a'); gg.addColorStop(1, '#a8772c');
    ctx.fillStyle = gg;
    ctx.fillText(chars[i], cx, cy);
  }
}

function fieldMaterial(tex) {
  return proceduralMaterial({
    name: 'props-plaque-field',
    params: { color: 0xffffff, map: tex, roughness: 0.45, metalness: 0 },
    color: /* glsl */ `
      diffuseColor.a = 1.0;
    `,
    roughness: /* glsl */ `
      float gold = smoothstep(0.08, 0.2, diffuseColor.r - diffuseColor.b);
      roughnessFactor = mix(0.38, 0.32, gold);
    `,
    metalness: /* glsl */ `
      float goldM = smoothstep(0.08, 0.2, diffuseColor.r - diffuseColor.b);
      metalnessFactor = goldM;
    `,
    ao: /* glsl */ `cgAO = 1.0 + 0.5 * metalnessFactor;`,
  });
}

/**
 * slots: [{pos, facing, size:[w,h]|number, text}]；返回 { group, count }
 * 匾背面贴在 slot.pos 处（arch-cn 的匾板前表面），向 facing 方向凸出 ~0.1 m。
 */
export function buildPlaques(slots) {
  const group = new THREE.Group();
  group.name = 'props-plaques';
  if (!slots.length) return { group, count: 0, tris: 0, texts: [] };
  const canvas = document.createElement('canvas');
  canvas.width = AS; canvas.height = AS;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#101010'; ctx.fillRect(0, 0, AS, AS);
  const cells = new Map();
  const texts = [];
  const list = slots.slice(0, COLS * ROWS * 3);
  const F = new PB(), Fr = new PB();
  list.forEach((s, i) => {
    const text = plaqueText(s, i);
    texts.push(text);
    const style = (s.style) || (/正大光明|九州清晏|圆明园|大宫门|出入贤良|勤政|方壶|蓬岛|哕鸾|琼华|蕊珠/.test(text) ? 'blue' : (i % 3 === 1 ? 'black' : 'blue'));
    const key = text + '|' + style;
    let ci = cells.get(key);
    if (ci === undefined && cells.size < COLS * ROWS) {
      ci = cells.size; cells.set(key, ci);
      drawCell(ctx, (ci % COLS) * CW, Math.floor(ci / COLS) * CH, text, style, ci + 1);
    }
    if (ci === undefined) ci = 0;
    let w, h;
    if (Array.isArray(s.size)) { w = s.size[0]; h = s.size[1]; } else { w = Math.max(0.8, s.size || 1.6); h = w * 0.36; }
    // 字多时加宽一点
    const n = [...text].length;
    if (n >= 4 && w / h < 3.0) w = h * 3.0;
    const fw = Math.min(0.11 * h + 0.03, 0.14);
    const rotY = headingToRotY(s.facing ?? 180);
    const m = M(s.pos[0], s.pos[1], s.pos[2], rotY);
    // 边框：四条贴金木枋（外缘倒角感：内外两层）
    // r5：贴金边框改为偏暖的赤金（原 C.gold 在天光下发灰白，像纸板），框条收窄
    Fr.set({ col: [0.8, 0.52, 0.17], z: 0.32, w: 1, ao: 1, cav: 0, edge: 0.5 });
    const d = 0.1;
    const bar = (x, y, bw, bh, dz, dd) => Fr.box(bw, bh, dd, m.clone().multiply(M(x, y, dz + dd / 2)));
    bar(0, h / 2 - fw / 2, w, fw, -0.005, d);
    bar(0, -h / 2 + fw / 2, w, fw, -0.005, d);
    bar(-w / 2 + fw / 2, 0, fw, h - fw * 2, -0.005, d);
    bar(w / 2 - fw / 2, 0, fw, h - fw * 2, -0.005, d);
    // 内圈细线脚（红）
    Fr.set({ col: C.red, z: 0.4, w: 0, ao: 0.8 });
    const fi = fw * 0.28;
    bar(0, h / 2 - fw - fi / 2, w - fw * 2, fi, -0.005, d * 0.75);
    bar(0, -h / 2 + fw + fi / 2, w - fw * 2, fi, -0.005, d * 0.75);
    bar(-w / 2 + fw + fi / 2, 0, fi, h - fw * 2, -0.005, d * 0.75);
    bar(w / 2 - fw - fi / 2, 0, fi, h - fw * 2, -0.005, d * 0.75);
    // 背板（挡住后面的 arch-cn 匾）
    Fr.set({ col: C.darkWood, z: 0.7, w: 0, ao: 0.6 });
    Fr.box(w, h, 0.02, m.clone().multiply(M(0, 0, 0.005)));
    // 匾心：图集中的一格
    const u0 = ((ci % COLS) * CW) / AS, v1 = 1 - (Math.floor(ci / COLS) * CH) / AS;
    const u1 = u0 + CW / AS, v0 = v1 - CH / AS;
    const iw = w / 2 - fw - fi, ih = h / 2 - fw - fi, z = 0.055;
    const P = [[-iw, -ih], [iw, -ih], [iw, ih], [-iw, ih]].map(([x, y]) => new THREE.Vector3(x, y, z).applyMatrix4(m).toArray());
    const nrm = new THREE.Vector3(0, 0, 1).applyMatrix3(new THREE.Matrix3().getNormalMatrix(m)).normalize().toArray();
    const base = F.n;
    F.quad(P[0], P[1], P[2], P[3], nrm);
    // 改写这四个顶点的 uv
    const U = F.U;
    U[base * 2] = u0; U[base * 2 + 1] = v0; U[base * 2 + 2] = u1; U[base * 2 + 3] = v0;
    U[base * 2 + 4] = u1; U[base * 2 + 5] = v1; U[base * 2 + 6] = u0; U[base * 2 + 7] = v1;
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  const fieldMat = cached('props-plaque-field', () => fieldMaterial(tex));
  const mf = new THREE.Mesh(F.build(), fieldMat);
  mf.name = 'props-plaque-field';
  const mr = new THREE.Mesh(Fr.build(), paint());
  mr.name = 'props-plaque-frame';
  for (const o of [mf, mr]) { o.castShadow = true; o.receiveShadow = true; group.add(o); }
  return { group, count: list.length, tris: F.tris + Fr.tris, texts, canvas };
}
