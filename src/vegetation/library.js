// 变体库：构建全部树种的变体（每个 4 级几何 LOD + 1 级 billboard）并登记到 VegSystem。
// 改写自 athenaion src/vegetation/library.js（MIT，见 NOTICE）。变体数量按 engine.quality.detail 缩放。
import { buildTree } from './trees.js';
import { buildPine, PINE_STYLES } from './pine.js';
import { buildJuniper, JUNIPER_STYLES } from './juniper.js';
import { buildWillow } from './willow.js';
import { buildBamboo } from './bamboo.js';
import { coniferAtlas, leafAtlas, willowAtlas, CON, LEAF, WILLOW, GRID, stripRect } from './atlas.js';
import { billboardQuad, cellRect } from './util.js';
import { foliageMaterials, barkMaterial, billboardMaterial } from '../materials/foliage.js';

// 各级 LOD 的像素高度阈值（树高投影到 941 px 高的画面）：> px[0] → LOD0 … < px[3] → billboard
const PX = {
  pine: [150, 60, 24, 9],
  baipi: [140, 55, 22, 8],
  bai: [170, 70, 26, 9],
  willow: [150, 60, 24, 9],
  huai: [120, 48, 20, 8], elm: [120, 48, 20, 8], ginkgo: [120, 48, 20, 8], wutong: [120, 48, 20, 8],
  peach: [80, 32, 14, 6],
  bamboo: [90, 36, 14, 6],
  shrub: [40, 16, 7, 4],
  thicket: [55, 20, 8, 4],
};
export const SPECIES_LIST = Object.keys(PX);

export function buildLibrary(sys, engine) {
  const t0 = performance.now();
  const hi = engine.quality.detail >= 1;
  const con = coniferAtlas(), leaf = leafAtlas(), wil = willowAtlas();
  const lib = Object.fromEntries(SPECIES_LIST.map((k) => [k, []]));
  const counts = hi
    ? { pine: 6, baipi: 3, bai: 6, willow: 5, huai: 4, elm: 3, ginkgo: 2, wutong: 2, peach: 3, bamboo: 3, shrub: 5, thicket: 3 }
    : { pine: 4, baipi: 2, bai: 4, willow: 3, huai: 3, elm: 2, ginkgo: 2, wutong: 2, peach: 2, bamboo: 2, shrub: 3, thicket: 2 };
  const atlasOf = (sp) => (sp === 'pine' || sp === 'baipi' || sp === 'bai' ? con : sp === 'willow' ? wil : leaf);
  // billboard 用的不透明密实面
  const bbRect = {
    pine: cellRect(CON.pinePatch, GRID, 0.1), baipi: cellRect(CON.baipiPatch, GRID, 0.1), bai: cellRect(CON.baiPatch[0], GRID, 0.1),
    willow: stripRect(WILLOW.patch, 0.1), huai: cellRect(LEAF.huaiPatch, GRID, 0.1), elm: cellRect(LEAF.huaiPatch, GRID, 0.1),
    ginkgo: cellRect(LEAF.ginkgoPatch, GRID, 0.1), wutong: cellRect(LEAF.wutongPatch, GRID, 0.1), peach: cellRect(LEAF.peachPatch, GRID, 0.1),
    bamboo: cellRect(LEAF.bambooPatch, GRID, 0.1), shrub: cellRect(LEAF.shrubPatch, GRID, 0.1), thicket: cellRect(LEAF.shrubPatch, GRID, 0.1),
  };
  // billboard 宽度系数（相对冠半径）
  const bbW = { pine: 1.0, baipi: 0.95, bai: 1.05, willow: 1.0, bamboo: 0.9, shrub: 1.0, thicket: 1.0 };
  const tris0 = {};
  for (const sp of SPECIES_LIST) {
    const atlas = atlasOf(sp);
    const fm = foliageMaterials(sp, atlas);
    const materials = { blob: fm.blob, card: fm.card, bark: barkMaterial(sp), bb: billboardMaterial(sp, atlas) };
    (sys.speciesDefs ||= {})[sp] = { materials, px: PX[sp] };   // 第 8 轮：供 overhang.js 等追加变体复用
    for (let i = 0; i < counts[sp]; i++) {
      let t, style = '';
      if (sp === 'pine') { style = PINE_STYLES[i % PINE_STYLES.length]; t = buildPine(300 + i * 37, style); }
      else if (sp === 'bai') { style = JUNIPER_STYLES[i % JUNIPER_STYLES.length]; t = buildJuniper(1000 + i * 17, style); }
      else if (sp === 'willow') t = buildWillow(500 + i * 23);
      else if (sp === 'bamboo') t = buildBamboo(700 + i * 29);
      else t = buildTree(sp, 200 + i * 31);
      t.lods[4] = { bb: billboardQuad(t.H, t.R * (bbW[sp] ?? 0.95), bbRect[sp]), tris: 2 };
      tris0[sp] = Math.max(tris0[sp] || 0, t.lods[0].tris);
      lib[sp].push(sys.addVariant({
        name: `${sp}${style ? '-' + style : ''}-${i}`, kind: sp, style, lods: t.lods, H: t.H, R: t.R, px: PX[sp],
        cullPx: sp === 'shrub' ? 1.2 : 0.8,
        shadowLod: sp === 'shrub' || sp === 'thicket' || sp === 'peach' ? 1 : 2,
        materials,
        nearBuild: t.buildNear,   // 第 7 轮：近景镜头的精模（目前只有垂柳）
        nearPxK: t.nearPxK,       // 第 9 轮：精模门槛按树种放宽（树种 build 返回；缺省 = 画高 × 0.32）
      }));
    }
  }
  const ms = Math.round(performance.now() - t0);
  console.log(`[vegetation] library: ${Object.entries(lib).map(([k, v]) => `${k}×${v.length}`).join(' ')} in ${ms} ms; LOD0 tris ${Object.entries(tris0).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  return lib;
}
