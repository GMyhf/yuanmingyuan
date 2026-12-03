// 灯：石灯（甬路两侧、殿前）与宫灯（檐下悬挂的六角宫灯）。
// 名义尺寸：石灯总高 1 单位（放置时按实际高度缩放）；宫灯总高 1 单位（含吊杆）。
import * as THREE from 'three';
import { Parts, M } from './geo.js';
import { rectLathe, xumizuo, finial, miniRoof } from './parts.js';
import { C } from './mats.js';

/**
 * 石灯（清宫式）：方形须弥座 → 八角灯柱（上下莲瓣托）→ 灯盘 → 六角灯室（开光窗洞）→ 攒尖灯罩 → 宝珠。
 * lod 0 近景 / 1 中景 / 2 远景。返回 [{key, geo}]，总高 1。
 */
export function stoneLantern(lod = 0) {
  const P = new Parts();
  const H = 2.4; // 构建时用米，最后整体缩放到 1
  const S = P.get('granite');
  const seg = [24, 12, 6][lod];
  // 须弥座
  S.set({ cav: 0, edge: 0.3 });
  if (lod < 2) xumizuo(S, 0.78, 0.78, 0.5, null, { lotus: lod === 0, panels: lod === 0 });
  else S.boxB(0.78, 0.5, 0.78);
  // 灯柱：八角，下端覆莲托、上端仰莲托
  const y0 = 0.5;
  S.lathe([[0.001, y0], [0.26, y0], [0.26, y0 + 0.04], [0.2, y0 + 0.1], [0.16, y0 + 0.14], [0.001, y0 + 0.14]], seg);
  S.prism(8, 0.12, 0.11, 0.86, M(0, y0 + 0.12, 0));
  const y1 = y0 + 0.98;
  S.lathe([[0.001, y1 - 0.02], [0.13, y1 - 0.02], [0.2, y1 + 0.04], [0.3, y1 + 0.1], [0.31, y1 + 0.14], [0.001, y1 + 0.14]], seg);
  if (lod === 0) {
    // 仰莲瓣
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      S.sphere(1, M(Math.sin(a) * 0.2, y1 + 0.06, Math.cos(a) * 0.2, a, [0.06, 0.07, 0.025], -0.5), { ws: 8, hs: 5 });
    }
  }
  // 灯室：六根小柱 + 上下枋，中空（可见里面的暗）
  const y2 = y1 + 0.14, hc = 0.42, rc = 0.24;
  S.prism(6, rc + 0.03, rc + 0.03, 0.05, M(0, y2, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    S.boxB(0.07, hc, 0.07, Math.sin(a) * rc, y2 + 0.05, Math.cos(a) * rc, a);
  }
  // 灯室内壁（深色）与窗棂
  const D = P.get('paint');
  D.set({ col: [0.03, 0.025, 0.02], ao: 0.3, z: 0.9, w: 0 });
  D.prism(6, rc * 0.62, rc * 0.62, hc, M(0, y2 + 0.05, 0));
  if (lod === 0) {
    // 窗口上沿的拱形楣
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      S.boxB(rc * 0.95, 0.07, 0.04, Math.sin(a) * rc * 0.86, y2 + hc - 0.04, Math.cos(a) * rc * 0.86, a);
    }
  }
  S.prism(6, rc + 0.05, rc + 0.05, 0.05, M(0, y2 + 0.05 + hc, 0));
  // 灯罩：六角攒尖
  const y3 = y2 + 0.1 + hc;
  miniRoof(S, 6, rc + 0.17, 0.36, M(0, y3, 0), { thick: 0.07 });
  finial(S, 0.06, M(0, y3 + 0.4, 0));
  const parts = P.build({ yAO: [0.25, 0.45] });
  // 归一化到总高 1
  const top = y3 + 0.4 + 0.13;
  for (const p of parts) p.geo.scale(1 / top, 1 / top, 1 / top);
  return parts;
}

/**
 * 宫灯（六角，红木框贴金、红/黄绢、下坠红穗）。原点 = 吊点（檐下），灯体向下，总高 1。
 */
export function palaceLantern(lod = 0) {
  const P = new Parts();
  const W = P.get('paint'), S = P.get('silk');
  const r = 0.2, hb = 0.42, top = -0.3; // 灯体上沿 y
  const seg = lod === 0 ? 6 : 6;
  // 吊杆 + 挂钩
  W.set({ col: C.black, z: 0.4, w: 0 });
  W.cyl(0.008, 0.008, 0.3, 5, M(0, top, 0));
  if (lod === 0) W.torus(0.025, 0.005, M(0, -0.02, 0, 0, 1, Math.PI / 2));
  // 灯顶：六角伞盖（贴金）+ 六只龙头挑角（简化为上翘尖角）
  W.set({ col: C.gold, z: 0.35, w: 1 });
  W.prism(6, r * 1.05, r * 0.4, 0.08, M(0, top - 0.02, 0), { rot: 0 });
  W.set({ col: C.red, z: 0.4, w: 0 });
  W.prism(6, r * 1.12, r * 1.12, 0.03, M(0, top - 0.05, 0), { rot: 0 });
  if (lod === 0) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      W.set({ col: C.gold, z: 0.35, w: 1 });
      W.add(new THREE.ConeGeometry(0.018, 0.12, 5).rotateX(Math.PI / 2), M(Math.sin(a) * r * 1.15, top - 0.02, Math.cos(a) * r * 1.15, a, 1, -0.7));
      // 挑角下垂的小穗
      W.set({ col: C.tassel, z: 0.8, w: 0 });
      W.cyl(0.012, 0.004, 0.14, 4, M(Math.sin(a) * r * 1.22, top - 0.18, Math.cos(a) * r * 1.22));
    }
  }
  // 框：六根立柱 + 上下枋（朱红）
  const y0 = top - 0.05 - hb;
  W.set({ col: C.darkRed, z: 0.35, w: 0 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    W.boxB(0.022, hb, 0.022, Math.sin(a) * r, y0, Math.cos(a) * r, a);
  }
  W.set({ col: C.gold, z: 0.35, w: 1 });
  W.prism(6, r + 0.015, r + 0.015, 0.03, M(0, y0 + hb - 0.03, 0), { rot: 0 });
  W.prism(6, r + 0.015, r + 0.015, 0.03, M(0, y0, 0), { rot: 0 });
  // 绢面：六块（略内收），红绢，上下镶黄边。第 6 轮修正：绢面与各层六角盘的角点对齐立柱
  // （原先起始角偏 30°，立柱落在每面正中，像一根竖条压在绢面上）
  S.set({ col: C.silkRed, ao: 1 });
  S.add(new THREE.CylinderGeometry(r * 0.97, r * 0.97, hb - 0.06, seg, 1, true, 0), M(0, y0 + hb / 2, 0), { flat: true });
  S.set({ col: C.silkYellow, ao: 1 });
  S.add(new THREE.CylinderGeometry(r * 0.975, r * 0.975, 0.05, seg, 1, true, 0), M(0, y0 + hb - 0.055, 0), { flat: true });
  S.add(new THREE.CylinderGeometry(r * 0.975, r * 0.975, 0.05, seg, 1, true, 0), M(0, y0 + 0.055, 0), { flat: true });
  // 第 6 轮：近景每面绢心一枚贴金团花（圆光），上下沿一圈细朱线，灯面不再是一块平红
  if (lod === 0) {
    const ra = r * 0.97 * Math.cos(Math.PI / 6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      W.set({ col: C.gold, z: 0.4, w: 1 });
      W.sphere(1, M(Math.sin(a) * (ra + 0.002), y0 + hb / 2, Math.cos(a) * (ra + 0.002), a, [0.055, 0.055, 0.006]), { ws: 12, hs: 6 });
      W.set({ col: C.darkRed, z: 0.4, w: 0 });
      W.sphere(1, M(Math.sin(a) * (ra + 0.007), y0 + hb / 2, Math.cos(a) * (ra + 0.007), a, [0.03, 0.03, 0.004]), { ws: 10, hs: 5 });
    }
  }
  // 底座 + 下坠大穗
  W.set({ col: C.gold, z: 0.35, w: 1 });
  W.prism(6, r * 0.5, r * 1.02, 0.06, M(0, y0 - 0.06, 0), { rot: 0 });
  W.set({ col: C.tassel, z: 0.85, w: 0 });
  W.sphere(0.03, M(0, y0 - 0.09, 0));
  W.cyl(0.05, 0.016, 0.26, lod === 0 ? 10 : 5, M(0, y0 - 0.36, 0));
  const parts = P.build();
  // 总高（吊点到穗底）≈ 0.36 + 0.05 + hb + 0.36
  const h = -(y0 - 0.36);
  for (const p of parts) p.geo.scale(1 / h, 1 / h, 1 / h);
  return parts;
}
