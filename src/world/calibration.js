import { LIMITS, WALL_INSET } from './boundary.js';
const northWallZ = LIMITS.eastSouth - WALL_INSET;
// V13.2 工作模型参数：尺度参考跨期图样，位置与高度仍是待校测的重建假设。
export const HAIYUE = Object.freeze({
  lowerRadius:39, upperRadius:31.3, terraceRises:[1.5,1.8],
  mainColumnHalf:3.8, mainArmReach:7.7,
  annexZ:22.7, annexBays:3, pavilionAngle:55*Math.PI/180,
  corridorRadius:28, corridorStart:12.3*Math.PI/180, corridorEnd:51*Math.PI/180,
  corridorBays:9, pavilionSize:3.8, paifangRadius:36,
  evidence:'refs/V132.md', dimensionsStatus:'后期图样尺度参考；非1790实测',
});
// 保留寺院东西锚点，在旧近似南界外建立北门相通关系。该坐标不是原址测绘点。
export const ZHENGJUE = Object.freeze({
  x:1322, gardenSouth:LIMITS.eastSouth, wallInset:WALL_INSET, rearLocalZ:-58,
  northWallZ, centerZ:northWallZ+58, northGateOffsets:[-30,30],
  evidence:'refs/V132.md', placementStatus:'相对拓扑约束；绝对位置与尺度待校测',
});
export function crossPlan(a,b){
  return [[a,-b],[a,-a],[b,-a],[b,a],[a,a],[a,b],[-a,b],[-a,a],[-b,a],[-b,-a],[-a,-a],[-a,-b]];
}
