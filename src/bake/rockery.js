// 烘焙叠石变体库（归属：rockery）：node tools/bake.mjs rockery → generated/rk-<版本>-<档>-<组>.bin
import { bakeAll } from '../rockery/library.js';

export async function bake() {
  await bakeAll();
  return {};
}
