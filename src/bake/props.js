// 烘焙道具雕塑：node tools/bake.mjs props（在渲染节点上执行，写 generated/props-lion-*.bin、props-deer-*.bin）
import { lionGeometry } from '../props/lion.js';
import { deerGeometry } from '../props/deer.js';

export async function bake() {
  for (const lod of [0, 1, 2]) {
    await lionGeometry('m', lod);
    await lionGeometry('f', lod);
    await deerGeometry(lod);
  }
}
