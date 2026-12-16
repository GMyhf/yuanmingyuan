// 匾额：canvas 图集里逐块写字（金字蓝地 / 金字黑地，自右向左横书），四周斗形边框。
// 第 6 轮：边框改为斗匾式——四条斜面边板（外沿凸出、内沿退向匾心），正面贴图集底部的纹带：
//   蓝地匾（殿宇正匾）：云龙纹带（贴金行龙、火珠、如意云，蓝地）
//   黑地匾（配殿、书屋）：回纹带（贴金回纹，朱地）
// 纹样与字一样按金色检测做金属度，并由金色遮罩的屏幕导数做浮雕法线（约 4 mm 起伏）。
// 每块匾的文字不同 → 不做实例化，所有匾合并成两块网格（匾心 + 纹板、边框侧面），共 2 个 draw call。
//   const P = buildPlaques(slots, rng)  → { group, count, tris }
import * as THREE from 'three';
import { proceduralMaterial } from '../core/materials.js';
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
// 图集底部（字格以下的 128 px）放两条边框纹带：每条 2048 × 64
const BH = 64, BAND_DRAGON = ROWS * CH, BAND_FRET = ROWS * CH + BH;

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

/** 金色描边 / 填充（与字同一套金色渐变） */
function goldGrad(ctx, y0, y1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, '#f2d184'); g.addColorStop(0.5, '#d6a64e'); g.addColorStop(1, '#9c6c28');
  return g;
}

/** 如意云：两个相切的卷涡 + 一条云尾 */
function cloud(ctx, x, y, r, dir = 1) {
  ctx.beginPath();
  ctx.arc(x, y, r, Math.PI * 0.1, Math.PI * 1.9);
  ctx.moveTo(x + r * 1.9, y);
  ctx.arc(x + r * 1.15, y - r * 0.1, r * 0.75, 0, Math.PI * 1.8);
  ctx.moveTo(x - r, y + r * 0.35);
  ctx.quadraticCurveTo(x - r * 2.2 * dir, y + r * 1.1, x - r * 3.4 * dir, y + r * 0.4);
  ctx.stroke();
}

/**
 * 云龙纹带（蓝地贴金）：行龙一条接一条，龙身为起伏的粗曲线（鳞片用暗线点出），每段一首一火珠，
 * 空处补如意云；上下两道贴金线脚。周期 PER px，整条 2048 px。
 */
function drawDragonBand(ctx, y0) {
  const H = BH, PER = 288;
  const g = ctx.createLinearGradient(0, y0, 0, y0 + H);
  g.addColorStop(0, '#13285a'); g.addColorStop(1, '#0d1d46');
  ctx.fillStyle = g; ctx.fillRect(0, y0, AS, H);
  const gold = goldGrad(ctx, y0, y0 + H);
  // 线脚
  ctx.fillStyle = gold;
  ctx.fillRect(0, y0, AS, 6); ctx.fillRect(0, y0 + H - 6, AS, 6);
  ctx.fillStyle = 'rgba(60,35,10,0.8)';
  ctx.fillRect(0, y0 + 6, AS, 1.5); ctx.fillRect(0, y0 + H - 7.5, AS, 1.5);
  const mid = y0 + H / 2, A = H * 0.12;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let x0 = 0; x0 < AS; x0 += PER) {
    const yb = (x) => mid + A * Math.sin(((x - x0) / PER) * Math.PI * 3);
    // 云（先画，龙身压在上面）
    ctx.strokeStyle = gold; ctx.lineWidth = 3.4;
    cloud(ctx, x0 + PER * 0.2, y0 + 15, 5, 1);
    cloud(ctx, x0 + PER * 0.52, y0 + H - 15, 5, -1);
    cloud(ctx, x0 + PER * 0.36, y0 + 14, 4, -1);
    cloud(ctx, x0 + PER * 0.86, y0 + H - 15, 4.5, 1);
    // 龙身：粗金线 + 腹甲暗线 + 鳞点
    const xa = x0 + PER * 0.04, xb = x0 + PER * 0.72;
    ctx.beginPath();
    for (let x = xa; x <= xb; x += 3) { const w = x === xa ? 'moveTo' : 'lineTo'; ctx[w](x, yb(x)); }
    ctx.strokeStyle = gold; ctx.lineWidth = 14; ctx.stroke();
    ctx.strokeStyle = 'rgba(70,40,10,0.65)'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let x = xa; x <= xb; x += 3) { const w = x === xa ? 'moveTo' : 'lineTo'; ctx[w](x, yb(x) + 3.6); }
    ctx.stroke();
    ctx.fillStyle = 'rgba(80,45,12,0.55)';
    for (let x = xa + 4; x < xb - 6; x += 5) ctx.fillRect(x, yb(x) - 3.5 + ((x / 5) % 2) * 2.5, 2, 2);
    // 背鳍：短刺
    ctx.strokeStyle = gold; ctx.lineWidth = 1.8;
    for (let x = xa + 8; x < xb - 10; x += 9) { const y = yb(x); ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x - 3, y - 11); ctx.stroke(); }
    // 四足：自身向外伸、三爪
    ctx.lineWidth = 3.6;
    for (const [f, s] of [[0.14, 1], [0.3, -1], [0.48, 1], [0.62, -1]]) {
      const x = x0 + PER * f, y = yb(x), ex = x + 7, ey = y + s * 14;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x - 3, y + s * 7, ex, ey); ctx.stroke();
      for (const a of [-0.7, 0, 0.7]) { ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + 4 * Math.cos(a), ey + s * 3 + 3 * Math.sin(a)); ctx.stroke(); }
    }
    // 尾：分叉火焰尾
    ctx.lineWidth = 2;
    for (const d of [-5, 0, 5]) { ctx.beginPath(); ctx.moveTo(xa, yb(xa)); ctx.quadraticCurveTo(xa - 6, yb(xa) + d, xa - 10, yb(xa) + d * 1.6 - 3); ctx.stroke(); }
    // 龙首：头、吻、角、须
    const hx = xb + 7, hy = yb(xb) - 1;
    ctx.fillStyle = gold;
    ctx.beginPath(); ctx.ellipse(hx, hy, 10.5, 8, -0.15, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(hx + 10, hy + 1.5, 7, 4.6, 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(hx - 2, hy - 5); ctx.quadraticCurveTo(hx - 8, hy - 14, hx - 15, hy - 15); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx + 2, hy - 5); ctx.quadraticCurveTo(hx - 2, hy - 15, hx - 8, hy - 18); ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(hx + 12, hy + 3); ctx.quadraticCurveTo(hx + 18, hy + 8, hx + 14, hy + 14); ctx.stroke();
    ctx.fillStyle = '#2a1606';
    ctx.beginPath(); ctx.arc(hx + 2, hy - 1.5, 1.4, 0, Math.PI * 2); ctx.fill();
    // 火珠：朱红珠 + 金焰
    const px = x0 + PER * 0.94, py = mid - 2;
    ctx.strokeStyle = gold; ctx.lineWidth = 1.6;
    for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + (k - 3) * 0.42; ctx.beginPath(); ctx.moveTo(px + Math.cos(a) * 6, py + Math.sin(a) * 6); ctx.quadraticCurveTo(px + Math.cos(a + 0.3) * 10, py + Math.sin(a + 0.3) * 10, px + Math.cos(a) * 13, py + Math.sin(a) * 13); ctx.stroke(); }
    ctx.fillStyle = '#b8401c';
    ctx.beginPath(); ctx.arc(px, py, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = gold; ctx.lineWidth = 1.4; ctx.stroke();
  }
}

/** 回纹带（朱地贴金）：连续方折回纹，上下线脚 */
function drawFretBand(ctx, y0) {
  const H = BH;
  ctx.fillStyle = '#4a1209'; ctx.fillRect(0, y0, AS, H);
  const gold = goldGrad(ctx, y0, y0 + H);
  ctx.fillStyle = gold;
  ctx.fillRect(0, y0, AS, 6); ctx.fillRect(0, y0 + H - 6, AS, 6);
  ctx.strokeStyle = gold; ctx.lineWidth = 4; ctx.lineCap = 'square'; ctx.lineJoin = 'miter';
  const u = H - 22, t = y0 + 11;
  for (let x = 4; x < AS; x += u + 6) {
    // 一个回字单元：外框三边 + 内螺旋
    ctx.beginPath();
    ctx.moveTo(x, t + u); ctx.lineTo(x, t); ctx.lineTo(x + u, t); ctx.lineTo(x + u, t + u); ctx.lineTo(x + u * 0.3, t + u);
    ctx.lineTo(x + u * 0.3, t + u * 0.3); ctx.lineTo(x + u * 0.7, t + u * 0.3); ctx.lineTo(x + u * 0.7, t + u * 0.68);
    ctx.moveTo(x + u, t + u); ctx.lineTo(x + u + 6, t + u);
    ctx.stroke();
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
    // 浮雕：金色遮罩当作高度（字、龙纹凸起约 4 mm），用屏幕导数求表面梯度（Mikkelsen 导数凹凸）
    normal: /* glsl */ `
      float hgt = smoothstep(0.08, 0.2, diffuseColor.r - diffuseColor.b) * 0.004;
      vec3 dpx = dFdx(cgP), dpy = dFdy(cgP);
      vec3 r1 = cross(dpy, cgN), r2 = cross(cgN, dpx);
      float det = dot(dpx, r1);
      vec3 sg = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2);
      cgBump = -sg / max(abs(det), 1e-8);
      cgBump = clamp(cgBump, vec3(-0.8), vec3(0.8));
    `,
    ao: /* glsl */ `cgAO = 1.0 + 0.5 * metalnessFactor;`,
  });
}

/**
 * slots: [{pos, facing, size:[w,h]|number, text}]；返回 { group, count }
 * 匾背面贴在 slot.pos 处（arch-cn 的匾板前表面），向 facing 方向凸出 ~0.1 m。
 */
function buildPlaquePage(slots, offset) {
  const group = new THREE.Group();
  group.name = 'props-plaques';
  if (!slots.length) return { group, count: 0, tris: 0, texts: [] };
  const canvas = document.createElement('canvas');
  canvas.width = AS; canvas.height = AS;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#101010'; ctx.fillRect(0, 0, AS, AS);
  drawDragonBand(ctx, BAND_DRAGON);
  drawFretBand(ctx, BAND_FRET);
  const cells = new Map();
  const texts = [];
  const list = slots;
  const F = new PB(), Fr = new PB();
  const boards = []; // 第 7 轮：各边板的局部四角、uv、世界矩阵（近景浮雕用）
  const assignments = [];
  list.forEach((s, localIndex) => {
    const i = offset + localIndex;
    const text = plaqueText(s, i);
    texts.push(text);
    const style = (s.style) || (/正大光明|九州清晏|圆明园|大宫门|出入贤良|勤政|方壶|蓬岛|哕鸾|琼华|蕊珠/.test(text) ? 'blue' : (i % 3 === 1 ? 'black' : 'blue'));
    const key = text + '|' + style;
    let ci = cells.get(key);
    if (ci === undefined && cells.size < COLS * ROWS) {
      ci = cells.size; cells.set(key, ci);
      drawCell(ctx, (ci % COLS) * CW, Math.floor(ci / COLS) * CH, text, style, ci + 1);
    }
    if (ci === undefined) throw new Error('匾额分页容量不一致');
    assignments.push({ slot: i, text, style, cell: ci, page: offset / (COLS * ROWS) });
    let w, h;
    if (Array.isArray(s.size)) { w = s.size[0]; h = s.size[1]; } else { w = Math.max(0.8, s.size || 1.6); h = w * 0.36; }
    // 字多时加宽一点
    const n = [...text].length;
    if (n >= 4 && w / h < 3.0) w = h * 3.0;
    const dragon = style === 'blue';
    // 斗匾边板宽：蓝地正匾约为匾高的 0.17（云龙纹带要宽才读得出），黑地匾约 0.13
    const fw = dragon ? Math.min(0.17 * h + 0.02, 0.26) : Math.min(0.13 * h + 0.02, 0.18);
    const rotY = headingToRotY(s.facing ?? 180);
    const m = M(s.pos[0], s.pos[1], s.pos[2], rotY);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const W3 = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(m).toArray();
    // 局部四边形（逆时针，从正面看）→ 世界；法线按面算
    const quadL = (B, q, uv) => {
      const [a, b, , d] = q.map((v) => new THREE.Vector3(...v));
      const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize().applyMatrix3(nm).normalize().toArray();
      const base = B.n;
      B.quad(...q.map((v) => W3(...v)), n);
      if (uv) for (let k = 0; k < 4; k++) { B.U[(base + k) * 2] = uv[k][0]; B.U[(base + k) * 2 + 1] = uv[k][1]; }
    };
    // 斗形：外沿在 zO（最凸），内沿退到 zI，匾心在 zF
    const zO = 0.11, zI = 0.075, zF = 0.06;
    const ow = w / 2, oh = h / 2, iw0 = ow - fw, ih0 = oh - fw;
    // 外框侧面（贴金，Fr）：四周一圈从背板到外沿
    Fr.set({ col: [0.8, 0.52, 0.17], z: 0.32, w: 1, ao: 1, cav: 0, edge: 0.5 });
    quadL(Fr, [[-ow, oh, zO], [ow, oh, zO], [ow, oh, 0], [-ow, oh, 0]]);       // 顶
    quadL(Fr, [[ow, -oh, zO], [-ow, -oh, zO], [-ow, -oh, 0], [ow, -oh, 0]]);   // 底
    quadL(Fr, [[ow, oh, zO], [ow, -oh, zO], [ow, -oh, 0], [ow, oh, 0]]);       // 右
    quadL(Fr, [[-ow, -oh, zO], [-ow, oh, zO], [-ow, oh, 0], [-ow, -oh, 0]]);   // 左
    // 内沿立面（边板内沿到匾心的一圈贴金线脚）
    quadL(Fr, [[-iw0, -ih0, zI], [iw0, -ih0, zI], [iw0, -ih0, zF], [-iw0, -ih0, zF]]);
    quadL(Fr, [[iw0, ih0, zI], [-iw0, ih0, zI], [-iw0, ih0, zF], [iw0, ih0, zF]]);
    quadL(Fr, [[-iw0, ih0, zI], [-iw0, -ih0, zI], [-iw0, -ih0, zF], [-iw0, ih0, zF]]);
    quadL(Fr, [[iw0, -ih0, zI], [iw0, ih0, zI], [iw0, ih0, zF], [iw0, -ih0, zF]]);
    // 背板（挡住后面的 arch-cn 匾）
    Fr.set({ col: C.darkWood, z: 0.7, w: 0, ao: 0.6 });
    Fr.box(w, h, 0.02, m.clone().multiply(M(0, 0, 0.005)));
    // 四条斜面边板（F，贴纹带）：v 外沿 → 内沿；u 沿板长按纹带的长宽比展开（纹样不拉伸）
    const band = dragon ? BAND_DRAGON : BAND_FRET;
    const bvO = 1 - band / AS, bvI = 1 - (band + BH) / AS;   // 纹带上沿（外沿）/ 下沿（内沿）
    const r = (x) => (x / fw) * (BH / AS);
    // o0 → i0 → i1 → o1（逆时针）；flip：底板的纹样转正（外沿取纹带下沿、u 反向）
    const board = (o0, i0, i1, o1, len, k, flip = false) => {
      let span = r(len);
      const sc = span > 0.98 ? 0.98 / span : 1;
      span *= sc;
      const uA = ((i * 0.29 + k * 0.23) % 1) * (1 - span);
      const ui = r(fw) * sc;
      let us = [uA, uA + ui, uA + span - ui, uA + span];
      if (flip) us = us.map((u) => 2 * uA + span - u);
      const vO = flip ? bvI : bvO, vI = flip ? bvO : bvI;
      const uv = [[us[0], vO], [us[1], vI], [us[2], vI], [us[3], vO]];
      quadL(F, [o0, i0, i1, o1], uv);
      boards.push({ q: [o0, i0, i1, o1], uv, m, len, fw, pos: s.pos });
    };
    board([-ow, oh, zO], [-iw0, ih0, zI], [iw0, ih0, zI], [ow, oh, zO], w, 0);
    board([ow, oh, zO], [iw0, ih0, zI], [iw0, -ih0, zI], [ow, -oh, zO], h, 1);
    board([ow, -oh, zO], [iw0, -ih0, zI], [-iw0, -ih0, zI], [-ow, -oh, zO], w, 2, true);
    board([-ow, -oh, zO], [-iw0, -ih0, zI], [-iw0, ih0, zI], [-ow, oh, zO], h, 3);
    // 匾心：图集中的一格
    const u0 = ((ci % COLS) * CW) / AS, v1 = 1 - (Math.floor(ci / COLS) * CH) / AS;
    const u1 = u0 + CW / AS, v0 = v1 - CH / AS;
    quadL(F, [[-iw0, -ih0, zF], [iw0, -ih0, zF], [iw0, ih0, zF], [-iw0, ih0, zF]], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  const fieldMat = fieldMaterial(tex); // 每页独立纹理，不能复用上一页的材质缓存。
  const mf = new THREE.Mesh(F.build(), fieldMat);
  mf.name = 'props-plaque-field';
  const mr = new THREE.Mesh(Fr.build(), paint());
  mr.name = 'props-plaque-frame';
  for (const o of [mf, mr]) { o.castShadow = true; o.receiveShadow = true; group.add(o); }
  return { group, count: list.length, tris: F.tris + Fr.tris, texts, canvas, boards, fieldMat, assignments };
}

/** 48格一页，按全部挂点分页；保留全局序号对应的文字与配色。 */
export function buildPlaques(slots) {
  const group = new THREE.Group(); group.name = 'props-plaques';
  const pages = [];
  for (let start = 0; start < slots.length; start += COLS * ROWS) {
    const page = buildPlaquePage(slots.slice(start, start + COLS * ROWS), start);
    pages.push(page); group.add(page.group);
  }
  return { group, pages, count: slots.length, tris: pages.reduce((n,p) => n+p.tris,0),
    texts: pages.flatMap(p => p.texts), boards: pages.flatMap(p => p.boards),
    assignments: pages.flatMap(p => p.assignments) };
}

/**
 * 第 7 轮：近景云龙 / 回纹边板的真浮雕。把纹带图集里的金色遮罩当高度（贴金纹样凸起约 6 mm，地子不动），
 * 对 filter(board) 为真的边板逐块生成约 4 mm 一格的位移网格，盖在平边板上（抬 1 mm 防闪烁），共用匾心材质。
 * 返回 Mesh（默认隐藏，由调用方只在近景机位显示）或 null。
 */
export function buildPlaqueRelief(P, filter) {
  if (P.pages) {
    const group = new THREE.Group(); group.name = 'props-plaque-relief';
    let tris = 0;
    for (const page of P.pages) {
      const mesh = buildPlaqueRelief(page, filter);
      if (mesh) { mesh.visible = true; group.add(mesh); tris += mesh.userData.tris; }
    }
    if (!group.children.length) return null;
    group.visible = false; group.userData.tris = tris;
    return group;
  }
  const list = (P.boards || []).filter(filter);
  if (!list.length || !P.canvas) return null;
  // 高度图只算一次（多组浮雕共用；避免重复 getImageData 读回）
  const W = AS, Hh = BH * 2, y0 = BAND_DRAGON;
  const hm = P._reliefHM ||= (() => {
    const img = P.canvas.getContext('2d').getImageData(0, y0, AS, BH * 2).data;
    // 金色遮罩（sRGB 下 r − b），轻度模糊后作高度
    const raw = new Float32Array(W * Hh);
    for (let i = 0; i < W * Hh; i++) { const d = img[i * 4] - img[i * 4 + 2]; raw[i] = Math.min(1, Math.max(0, (d - 85) / 45)); } // 朱地（r−b≈65）、蓝地都不算
    const out = new Float32Array(W * Hh);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      let a = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = y + dy, xx = (x + dx + W) % W;
        if (yy < 0 || yy >= Hh) continue;
        a += raw[yy * W + xx] * (dx || dy ? 1 : 2); n += dx || dy ? 1 : 2;
      }
      out[y * W + x] = a / n;
    }
    return out;
  })();
  const height = (u, v) => {
    const px = u * AS - 0.5, py = (1 - v) * AS - y0 - 0.5;
    const x0 = Math.floor(px), yy0 = Math.floor(py), fx = px - x0, fy = py - yy0;
    const g = (x, y) => hm[Math.min(Hh - 1, Math.max(0, y)) * W + ((x % W) + W) % W];
    return (g(x0, yy0) * (1 - fx) + g(x0 + 1, yy0) * fx) * (1 - fy) + (g(x0, yy0 + 1) * (1 - fx) + g(x0 + 1, yy0 + 1) * fx) * fy;
  };
  const B = new PB();
  B.set({ col: [1, 1, 1], ao: 1 });
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (const bd of list) {
    const [o0, i0, i1, o1] = bd.q, uv = bd.uv;
    const nu = Math.min(800, Math.ceil(bd.len / 0.005)), nv = Math.max(16, Math.ceil(bd.fw / 0.006));
    // 板面法线（局部）：o0→o1 × o0→i0
    const e1 = new THREE.Vector3(...o1).sub(new THREE.Vector3(...o0)), e2 = new THREE.Vector3(...i0).sub(new THREE.Vector3(...o0));
    const n = new THREE.Vector3().crossVectors(e2, e1).normalize();
    if (n.z < 0) n.multiplyScalar(-1);
    const Pz = [], Uv = [], I = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = i / nu, b = j / nv;
      const p = lerp3(lerp3(o0, o1, a), lerp3(i0, i1, a), b);
      const t = lerp2(lerp2(uv[0], uv[3], a), lerp2(uv[1], uv[2], a), b);
      const h = 0.001 + 0.006 * height(t[0], t[1]);
      Pz.push(p[0] + n.x * h, p[1] + n.y * h, p[2] + n.z * h); Uv.push(t[0], t[1]);
    }
    const row = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * row + i; I.push(a, a + 1, a + row + 1, a, a + row + 1, a + row); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(Pz, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2));
    g.setIndex(I);
    g.computeVertexNormals();
    // 绕序：法线应与板面法线同向
    const nn = g.attributes.normal;
    const mid = Math.floor(nn.count / 2);
    if (nn.getX(mid) * n.x + nn.getY(mid) * n.y + nn.getZ(mid) * n.z < 0) {
      const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; }
      g.computeVertexNormals();
    }
    B.add(g, bd.m);
  }
  const mesh = new THREE.Mesh(B.build(), P.fieldMat);
  mesh.name = 'props-plaque-relief';
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.visible = false;
  mesh.userData.tris = B.tris;
  return mesh;
}
