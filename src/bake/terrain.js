// 烘焙远山侵蚀网格（归属：terrain）：node tools/bake.mjs terrain → generated/terrain-far-<版本>-160.bin
import { loadFarGrid } from '../terrain/farfield.js';

export async function bake() {
  await loadFarGrid({ cell: 160, log: (m) => console.log(m) });
  return {};
}
