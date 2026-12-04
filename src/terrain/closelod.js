// 近景镜头（第 7 轮，shots.js CLOSE_SHOTS，id 12 起）的精模开关：landscape 各子模块（地形、水生植物、叠石、植被）共用。
// 规则（docs/COMPOSITION.md §9.0）：精模只在近景机位附近出，不改变散布、占地与随机序列；镜头 1–11 下一律走原来的几何，
// 像素与三角形不变。做法是"原样摆完 → 离近景机位 < R 的那部分另备一份精模 → 只有当前镜头是近景镜头且离它 < R 时才换上"。
import { CLOSE_SHOTS } from '../world/shots.js';

export { CLOSE_SHOTS };

/** 到最近的近景机位的水平距离（米） */
export function closeDist(x, z) {
  let d = Infinity;
  for (const s of CLOSE_SHOTS) d = Math.min(d, Math.hypot(x - s.pos[0], z - s.pos[2]));
  return d;
}

/** (x,z) 是否在任一近景机位 R 米以内（xz 平面） */
export function nearClose(x, z, R) { return closeDist(x, z) < R; }

/** 当前镜头是否为近景镜头（applyShot 合并后的 shot 带 close: true；自由机位/交互为 false） */
export const isCloseShot = (shot) => !!(shot && shot.close);

/**
 * (x,z) 是否在当前近景镜头的视野附近：近景镜头 + 离其机位 < R。成片锁 LOD 时 engine.shot 仍是该段的镜头。
 * @param shot engine.shot
 */
export function closeActive(shot, x, z, R) {
  if (!isCloseShot(shot)) return false;
  return Math.hypot(x - shot.pos[0], z - shot.pos[2]) < R;
}

/**
 * 成对的"原模 / 精模"网格：近景镜头下显示精模、隐藏原模；其余镜头（1–11、自由机位）相反。
 * lo / hi 可为 Object3D 或数组（只含离近景机位 < R 的那部分实例）。可选 center/R：只在离该近景机位 < R 时换。
 */
export function closeSwap(engine, lo, hi, center = null, R = Infinity) {
  const L = [].concat(lo || []), H = [].concat(hi || []);
  const apply = (shot) => {
    const on = center ? closeActive(shot, center[0], center[1], R) : isCloseShot(shot);
    for (const o of L) o.visible = !on && (o.userData.closeCount ?? 1) > 0;
    for (const o of H) o.visible = on && (o.userData.closeCount ?? 1) > 0;
  };
  apply(engine.shot);
  engine.onShot(apply);
  return apply;
}
