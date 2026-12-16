// 第 8 轮（vegsys）：近景镜头的"近枝压顶"岸柳。
// 人眼高度的镜头 12、16 上半幅天空偏空，缺 athenaion 那种近处枝叶压住画框一角的层次。这里在画框外的岸上各立一株垂柳，
// 冠向机位倾斜，柳丝从画面上角垂进来。
//   - 只在近景镜头里、相机离对应 CLOSE_SHOTS 机位 < R 时参与分档（VegSystem 变体的 closeOnly 门控），镜头 1–11 与自由机位一律不画；
//   - 独立变体、独立 RNG 种子，在 scatter 之后追加：不进入散布的随机序列，不登记占地、挂点（1–11 逐像素不变）；
//   - 离机位近，投影大于画高 0.32 时由 VegSystem 换 willow.js 的近景精模（buildNear）。
// 落点由 director 按 isWater 与相机投影核过（docs/rounds/veg-r8.md 的 director 留言）：树干在画框外，倒影也在框外。
import { buildWillow } from './willow.js';
import { billboardQuad } from './util.js';
import { stripRect, WILLOW } from './atlas.js';
import { heightAt } from '../world/heightfield.js';
import { CLOSE_SHOTS } from '../world/shots.js';

// shot：近景镜头 id；at：树干位置 (x, z)；face：冠的倾斜方向（世界 x, z，指向机位并略偏画面中心）；
// lean：额外倾斜（弧度）；s：缩放；seed：willow.js 的种子（与 library 的 500 + i·23 错开）
// 近景精模门槛：willow.js 的 buildNear 在 20–25 m 处读成稀疏的"铁丝笼"（叶片亚像素、柳丝弧线外露），
// 这两株离机位 20–25 m，默认用 L0 柳丝卡（成团、有绿量）；?ohK=k 改用精模（门槛 = 画高 0.32 × k），供 A/B
const OVERHANGS = [
  { shot: 12, at: [59.5, 252.5], face: [-9, 23], lean: 0.16, s: 1.12, seed: 9101 },
  { shot: 16, at: [790, -22], face: [20, 17], lean: 0.2, s: 1.25, seed: 9131 },
];

/**
 * 在 VegSystem 里登记压顶柳（须在 sys.finalize() 之前调用）。
 * @returns {number} 登记的株数
 */
export function addOverhangs(sys, engine, materials, px) {
  if (engine.params?.get?.('vegOverhang') === '0') return 0;
  let n = 0;
  const nearK = Number(engine.params?.get?.('ohK') || 0);
  for (const o of OVERHANGS) {
    const shot = CLOSE_SHOTS.find((s) => s.id === o.shot);
    if (!shot) continue;
    const t = buildWillow(o.seed);
    t.lods[4] = { bb: billboardQuad(t.H, t.R, stripRect(WILLOW.patch, 0.1)), tris: 2 };
    const v = sys.addVariant({
      name: `willow-overhang-${o.shot}`, kind: 'willow', style: 'overhang', lods: t.lods, H: t.H, R: t.R, px,
      cullPx: 0.8, shadowLod: 2, materials, nearBuild: nearK ? t.buildNear : null, nearPxK: nearK || 1,
      closeOnly: { shot: o.shot, pos: shot.pos, R: 40 },
    });
    // willow.js 的几何以局部 +X 为倾斜方向：yaw 把 +X 转到 face；再整体向 face 倾斜 lean
    const yaw = Math.atan2(-o.face[1], o.face[0]);
    const L = Math.hypot(o.face[0], o.face[1]), fx = o.face[0] / L, fz = o.face[1] / L;
    const up = [fx * Math.sin(o.lean), Math.cos(o.lean), fz * Math.sin(o.lean)];
    sys.add(v, o.at[0], heightAt(o.at[0], o.at[1]) - 0.15, o.at[1], yaw, o.s, { tint: [1.0, 1.0, 0.96], width: 1.05, up });
    n++;
  }
  return n;
}
