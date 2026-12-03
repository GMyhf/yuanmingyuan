// 每个镜头的光照与调色覆盖（与 shots.js 的构图分开）。
// 键：sun {azimuth, elevation, color?, intensity?}、grade {...GRADE}、atmo {...ATMO}、sky {...SKY}、envIntensity。
// 合并顺序（engine.applyShot）：默认值 → LOOKS[id] → shot 对象上的显式覆盖。
// 归属：sky-clouds / look-dev。阶段 0 全部使用默认值（北京初夏上午，见 layout.SUN）。
import { SHOTS } from './shots.js';

/** 镜头朝向（罗盘角） */
export function heading(id) {
  const s = SHOTS.find((x) => x.id === id);
  if (!s) return 0;
  const dx = s.target[0] - s.pos[0], dz = s.target[2] - s.pos[2];
  return ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
}
/** 相对镜头朝向布光：dAz < 0 = 光从画面左侧来 */
export const sunRel = (id, dAz, el, extra = {}) => ({ azimuth: (heading(id) + dAz + 720) % 360, elevation: el, ...extra });

export const LOOKS = {};
