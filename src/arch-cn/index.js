// 中式木构库（arch-cn）入口。用法与 API 说明见 src/arch-cn/API.md。
// 归属：chinese-arch 代理。其他模块只引用，不修改。
export { buildHall, gateLeaves } from './hall.js';
export { buildPavilion } from './pavilion.js';
export { buildCorridor } from './corridor.js';
export { buildWall, buildGardenWall, buildWaterGate } from './wall.js';
export { buildGate, buildPaifang } from './gate.js';
export { buildBridge, buildPavingPath } from './bridge.js';
export { buildRoof } from './roof.js';
export { Kit, mergeByMaterial, materialFor } from './kit.js';
export { MeshBuilder } from './geom.js';
export { platform, balustrade, column, paintedBeam, dougongGeometry } from './parts.js';
export { placeOnSite, publishSlots, footprintTo } from './site.js';
// 第 2 轮新增
export { buildTower } from './tower.js';
export { woodRailing, guaLuo, zuoDeng, wallWithWindows, latticePanel, latticeSegments, shijinShape, SHIJIN_SHAPES } from './joinery.js';
export { clipBuilder } from './geom.js';
// 第 7 轮：近景精模档（close.js；mergeByMaterial / placeOnSite 自动接入，未合并的建筑用 closeLod）
export { closeLod, needsClose, bindClose, closeStats, CLOSE_BUILD_R, CLOSE_SHOW_R } from './close.js';
