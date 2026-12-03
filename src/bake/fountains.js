// 烘焙喷泉雕塑：node tools/bake.mjs fountains（在渲染节点上执行，写 generated/zodiac-*.bin、animal-*.bin）
// FOUNTAINS_ONLY=rat,ox,deer,hound 只烘焙一部分；FOUNTAINS_LOD=1,2 只烘焙中远景 LOD。
import { zodiacGeometries, ZODIAC } from '../sculpt/zodiac.js';
import { animalGeometry } from '../sculpt/animals.js';

export async function bake() {
  const env = typeof process !== 'undefined' ? process.env : {};
  const only = env.FOUNTAINS_ONLY ? env.FOUNTAINS_ONLY.split(',') : null;
  const lods = env.FOUNTAINS_LOD ? env.FOUNTAINS_LOD.split(',').map(Number) : [0, 1, 2];
  const want = (k) => !only || only.includes(k);
  for (const lod of lods) {
    for (let i = 0; i < 12; i++) if (want(ZODIAC[i])) await zodiacGeometries(i, lod);
    if (want('deer')) await animalGeometry('deer', 0, lod);
    for (let v = 0; v < 3; v++) if (want('hound')) await animalGeometry('hound', v, lod);
  }
}
