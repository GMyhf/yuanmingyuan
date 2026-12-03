// 线法画（湖东线法画）：方河东端舞台侧幕式画墙上的透视画（xiyanglou r2）。
// 乾隆时期郎世宁一派以"线法"（焦点透视）画的西域城市街景：两侧建筑沿街退向灭点，拱门、穹顶、平顶女儿墙、
// 白杨与圆冠树、远山与云。全部用 Canvas 2D 在代码里画（确定性 RNG，无外部素材），每幅 1024×768。
// 用法：muralMaterial(variant, side) → MeshStandardMaterial（受光，自动注入大气/阴影）。
import * as THREE from 'three';

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const lerp = (a, b, t) => a + (b - a) * t;
const rgb = (c, k = 1) => `rgb(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)})`;

// 矿物颜料色（略旧、偏暖）
const WALLS = [[222, 205, 172], [214, 186, 150], [231, 220, 196], [205, 168, 136], [226, 196, 170], [198, 188, 160]];
const ROOFS = [[120, 92, 70], [86, 104, 96], [150, 120, 84], [96, 82, 70]];
const DOMES = [[96, 132, 128], [176, 150, 96], [120, 140, 150]];

function drawSky(g, W, H, R) {
  const sky = g.createLinearGradient(0, 0, 0, H * 0.62);
  sky.addColorStop(0, '#7f9fbf'); sky.addColorStop(0.55, '#b9c8d2'); sky.addColorStop(1, '#e2ddcf');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  // 云：成团的淡色椭圆，底部略暗
  for (let i = 0; i < 9; i++) {
    const cx = R() * W, cy = H * (0.06 + R() * 0.3), n = 5 + Math.floor(R() * 6);
    for (let k = 0; k < n; k++) {
      const x = cx + (R() - 0.5) * 160, y = cy + (R() - 0.5) * 26, rx = 30 + R() * 50, ry = 14 + R() * 18;
      const gr = g.createRadialGradient(x, y - ry * 0.3, 2, x, y, rx);
      gr.addColorStop(0, 'rgba(250,248,240,0.85)'); gr.addColorStop(0.7, 'rgba(236,236,232,0.45)'); gr.addColorStop(1, 'rgba(230,232,232,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
    }
  }
  // 远山（灰蓝两层）
  for (const [y0, col, amp] of [[0.5, 'rgba(120,140,160,0.55)', 26], [0.55, 'rgba(110,124,118,0.7)', 16]]) {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) g.lineTo(x, H * y0 - amp * (0.5 + 0.5 * Math.sin(x * 0.011 + R() * 0.3) * Math.sin(x * 0.0037 + 1.3)) - R() * 4);
    g.lineTo(W, H); g.fill();
  }
}

/** 一座透视建筑：近立面 [x0,x1] 落在 yG，高 h；侧面退向灭点 (vx, vy)，深度系数 k（0..1） */
function building(g, x0, x1, yG, h, vx, vy, k, R, style) {
  const wall = WALLS[Math.floor(R() * WALLS.length)];
  const roofC = ROOFS[Math.floor(R() * ROOFS.length)];
  // 侧面：从近立面的内侧边退向灭点
  const inner = Math.abs(x0 - vx) < Math.abs(x1 - vx) ? x0 : x1;
  const P = (x, y, t) => [lerp(x, vx, t), lerp(y, vy, t)];
  const [ax, ay] = P(inner, yG, k), [bx, by] = P(inner, yG - h, k);
  g.fillStyle = rgb(wall, 0.78);
  g.beginPath(); g.moveTo(inner, yG); g.lineTo(ax, ay); g.lineTo(bx, by); g.lineTo(inner, yG - h); g.closePath(); g.fill();
  // 侧面的窗（透视排列）
  const nw = 3 + Math.floor(R() * 3), rows = Math.max(1, Math.floor(h / 70));
  for (let r = 0; r < rows; r++) for (let i = 0; i < nw; i++) {
    const t0 = ((i + 0.3) / nw) * k, t1 = ((i + 0.62) / nw) * k;
    const yy0 = yG - h * ((r + 0.25) / rows), yy1 = yG - h * ((r + 0.7) / rows);
    const p = [P(inner, yy0, t0), P(inner, yy0, t1), P(inner, yy1, t1), P(inner, yy1, t0)];
    g.fillStyle = 'rgba(60,50,46,0.75)'; g.beginPath(); g.moveTo(...p[0]); for (const q of p.slice(1)) g.lineTo(...q); g.closePath(); g.fill();
  }
  // 近立面
  const w = Math.abs(x1 - x0), xl = Math.min(x0, x1);
  const grd = g.createLinearGradient(xl, 0, xl + w, 0);
  grd.addColorStop(0, rgb(wall, 1.02)); grd.addColorStop(1, rgb(wall, 0.9));
  g.fillStyle = grd; g.fillRect(xl, yG - h, w, h);
  // 檐口线、勒脚
  g.fillStyle = rgb(wall, 0.7); g.fillRect(xl - 3, yG - h - 6, w + 6, 8); g.fillRect(xl, yG - 10, w, 10);
  for (let r = 1; r < rows; r++) g.fillRect(xl, yG - h * (r / rows) - 2, w, 4);
  // 窗与拱门
  const nf = Math.max(1, Math.round(w / 46));
  for (let r = 0; r < rows; r++) for (let i = 0; i < nf; i++) {
    const cx = xl + (i + 0.5) * (w / nf), ww = Math.min(26, (w / nf) * 0.5);
    const yb = yG - h * (r / rows) - 12, wh = Math.min(48, h / rows - 26);
    const door = r === 0 && i === Math.floor(nf / 2) && nf > 2;
    const W2 = door ? ww * 1.5 : ww, H2 = door ? wh + 10 : wh * 0.8;
    g.fillStyle = door ? 'rgba(52,38,30,0.92)' : 'rgba(58,62,66,0.85)';
    g.beginPath(); g.moveTo(cx - W2 / 2, yb); g.lineTo(cx - W2 / 2, yb - H2 + W2 / 2); g.arc(cx, yb - H2 + W2 / 2, W2 / 2, Math.PI, 0); g.lineTo(cx + W2 / 2, yb); g.closePath(); g.fill();
    g.strokeStyle = rgb(wall, 0.62); g.lineWidth = 2.5; g.stroke();
  }
  // 屋顶：平顶女儿墙 / 穹顶 / 四坡
  if (style === 'dome') {
    const cx = xl + w / 2, r = Math.min(w * 0.32, 60);
    g.fillStyle = rgb(wall, 0.92); g.fillRect(cx - r * 0.9, yG - h - r * 0.35, r * 1.8, r * 0.35);
    const dc = DOMES[Math.floor(R() * DOMES.length)];
    const gr = g.createRadialGradient(cx - r * 0.35, yG - h - r * 0.9, 4, cx, yG - h - r * 0.4, r * 1.1);
    gr.addColorStop(0, rgb(dc, 1.25)); gr.addColorStop(1, rgb(dc, 0.7));
    g.fillStyle = gr; g.beginPath(); g.ellipse(cx, yG - h - r * 0.35, r * 0.85, r * 0.95, 0, Math.PI, 0); g.fill();
    g.fillStyle = 'rgb(176,150,90)'; g.fillRect(cx - 2, yG - h - r * 1.5, 4, r * 0.25);
  } else if (style === 'hip') {
    g.fillStyle = rgb(roofC); g.beginPath(); g.moveTo(xl - 8, yG - h - 4); g.lineTo(xl + w * 0.2, yG - h - w * 0.22); g.lineTo(xl + w * 0.8, yG - h - w * 0.22); g.lineTo(xl + w + 8, yG - h - 4); g.closePath(); g.fill();
  } else {
    // 女儿墙 + 宝瓶栏
    g.fillStyle = rgb(wall, 0.85); g.fillRect(xl, yG - h - 22, w, 16);
    g.fillStyle = 'rgba(90,80,70,0.5)';
    for (let x = xl + 6; x < xl + w - 4; x += 9) g.fillRect(x, yG - h - 20, 4, 12);
  }
}

function tree(g, x, y, h, R, kind) {
  g.fillStyle = 'rgb(88,70,52)'; g.fillRect(x - 2, y - h * 0.35, 4, h * 0.35);
  const c = [[62, 88, 52], [74, 98, 58], [54, 76, 50]][Math.floor(R() * 3)];
  if (kind === 'poplar') {
    for (let i = 0; i < 6; i++) { g.fillStyle = rgb(c, 0.8 + R() * 0.35); g.beginPath(); g.ellipse(x + (R() - 0.5) * 5, y - h * (0.45 + i * 0.09), h * 0.07, h * 0.16, 0, 0, Math.PI * 2); g.fill(); }
  } else {
    for (let i = 0; i < 9; i++) { g.fillStyle = rgb(c, 0.75 + R() * 0.45); g.beginPath(); g.arc(x + (R() - 0.5) * h * 0.4, y - h * (0.55 + R() * 0.3), h * (0.12 + R() * 0.1), 0, Math.PI * 2); g.fill(); }
  }
}

const CACHE = new Map();
/** variant 0..5，mirror：左右镜像（中轴另一侧的画墙） */
export function muralTexture(variant, mirror = false) {
  const key = `${variant}:${mirror}`;
  if (CACHE.has(key)) return CACHE.get(key);
  const W = 1024, H = 768;
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = cv.getContext('2d');
  const R = rng(9137 + variant * 7919);
  drawSky(g, W, H, R);
  const yH = H * 0.6; // 视平线
  const vx = W * (0.78 + R() * 0.12), vy = yH;
  // 地面：铺石街道 + 透视线
  g.fillStyle = '#b9a98a'; g.fillRect(0, yH, W, H - yH);
  g.strokeStyle = 'rgba(110,96,76,0.35)'; g.lineWidth = 1.5;
  for (let i = -12; i <= 24; i++) { g.beginPath(); g.moveTo(vx, vy); g.lineTo(vx + (i * W) / 8 - W, H); g.stroke(); }
  for (let j = 1; j < 14; j++) { const y = yH + (H - yH) * Math.pow(j / 14, 1.8); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  // 远景建筑（小、淡）
  for (let i = 0; i < 4; i++) {
    const x = vx - 160 + i * 70 + R() * 20, h = 40 + R() * 50;
    g.fillStyle = `rgba(200,192,176,${0.6 + R() * 0.2})`; g.fillRect(x, yH - h, 46 + R() * 30, h);
    if (R() < 0.5) { g.fillStyle = 'rgba(120,140,140,0.6)'; g.beginPath(); g.ellipse(x + 30, yH - h, 18, 20, 0, Math.PI, 0); g.fill(); }
  }
  // 街两侧：近大远小的建筑带（由远及近画）
  const styles = ['flat', 'dome', 'hip', 'flat', 'dome'];
  const n = 4;
  for (let i = n - 1; i >= 0; i--) {
    const t = i / n; // 0 = 最近
    const s = 1 - t * 0.72;
    const xr0 = lerp(-40, vx - 70, t), xr1 = xr0 + 240 * s;
    const yG = lerp(H * 0.97, yH + 6, Math.pow(t, 0.9));
    const h = (210 + R() * 120) * s;
    building(g, xr0, Math.min(xr1, vx - 20), yG, h, vx, vy, 0.25 + 0.2 * R(), R, styles[(i + variant) % styles.length]);
    if (R() < 0.8) tree(g, xr1 + 10 * s, yG + 4, (150 + R() * 90) * s, R, R() < 0.6 ? 'poplar' : 'round');
  }
  // 右侧一座近景（街对面）
  {
    const yG = H * 0.92, h = 300 + R() * 80;
    building(g, W + 30, vx + 80, yG, h, vx, vy, 0.3, R, styles[(variant + 2) % styles.length]);
  }
  // 人物点景
  for (let i = 0; i < 7; i++) {
    const t = R(), x = lerp(vx - 200, vx + 40, R()), y = lerp(H * 0.95, yH + 10, t), sc = 1 - t * 0.8;
    g.fillStyle = ['#6b3b2a', '#2f4a6b', '#7a6a3a', '#5a2f40'][i % 4];
    g.fillRect(x - 4 * sc, y - 26 * sc, 8 * sc, 22 * sc);
    g.fillStyle = '#d8b898'; g.beginPath(); g.arc(x, y - 30 * sc, 4 * sc, 0, Math.PI * 2); g.fill();
  }
  // 画面做旧：整体暖灰罩染 + 细纹
  g.fillStyle = 'rgba(200,184,150,0.12)'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2400; i++) { g.fillStyle = `rgba(80,70,60,${R() * 0.05})`; g.fillRect(R() * W, R() * H, 1 + R() * 2, 1); }
  // 画框：赭色边 + 金线
  g.strokeStyle = '#5a3d28'; g.lineWidth = 18; g.strokeRect(9, 9, W - 18, H - 18);
  g.strokeStyle = '#b8954c'; g.lineWidth = 4; g.strokeRect(20, 20, W - 40, H - 40);
  if (mirror) { const c2 = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H }); const g2 = c2.getContext('2d'); g2.translate(W, 0); g2.scale(-1, 1); g2.drawImage(cv, 0, 0); CACHE.set(key, makeTex(c2)); return CACHE.get(key); }
  CACHE.set(key, makeTex(cv));
  return CACHE.get(key);
}

function makeTex(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

const MATS = new Map();
export function muralMaterial(variant, mirror = false) {
  const key = `${variant}:${mirror}`;
  if (!MATS.has(key)) MATS.set(key, new THREE.MeshStandardMaterial({ map: muralTexture(variant, mirror), roughness: 0.88, metalness: 0 }));
  return MATS.get(key);
}
