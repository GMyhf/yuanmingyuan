// 中式木构库：把生成的建筑放进世界的辅助函数（位置、朝向、占地登记、挂点发布）。
import * as THREE from 'three';
import { headingToRotY } from '../world/layout.js';
import { bindClose } from './close.js';

/**
 * 把建筑 Group 放到世界坐标：pos [x, y, z]（y = 台基底面所在地坪高），heading = 罗盘角（正立面朝向，180 = 朝南）。
 * 同时把占地登记到 engine.footprints（矩形 / 圆 / 路径），并把挂点发布到 engine.slots。
 * @returns {THREE.Group} 同一个 group
 */
export function placeOnSite(engine, group, pos, heading = 180, o = {}) {
  bindClose(engine);
  group.position.set(pos[0], pos[1], pos[2]);
  group.rotation.y = headingToRotY(heading);
  group.updateMatrixWorld(true);
  if (engine && o.footprint !== false) footprintTo(engine, group);
  if (engine && o.slots !== false) publishSlots(engine, group);
  return group;
}

/** 占地登记（矩形按朝向取外接矩形；路径型用 addPath） */
export function footprintTo(engine, group) {
  bindClose(engine);
  const f = group.userData.footprint;
  const F = engine.footprints;
  if (!f || !F) return;
  group.updateMatrixWorld(true);
  const M = group.matrixWorld;
  if (f.path) {
    const pts = f.path.map(([x, z]) => { const v = new THREE.Vector3(x, 0, z).applyMatrix4(M); return [v.x, v.z]; });
    F.addPath(pts, f.width / 2, group.name || 'arch-cn');
    return;
  }
  const c = new THREE.Vector3(0, 0, 0).applyMatrix4(M);
  const tag = group.name || 'arch-cn';
  if (f.r) { F.addCircle(c.x, c.z, f.r, tag); return; }
  F.addRect(c.x, c.z, f.hw, f.hd, group.rotation.y, tag);
}

/** 把 group.userData.slots（局部坐标）转换为世界坐标并 push 到 engine.slots */
export function publishSlots(engine, group) {
  bindClose(engine);
  const S = group.userData.slots;
  if (!S || !engine.slots) return;
  group.updateMatrixWorld(true);
  const M = group.matrixWorld;
  const rot = group.rotation.y;
  for (const [k, arr] of Object.entries(S)) {
    if (!engine.slots[k]) engine.slots[k] = [];
    for (const s of arr) {
      const v = new THREE.Vector3(...s.pos).applyMatrix4(M);
      // 局部 facing（度，0 = 局部 +z 正面）→ 罗盘角
      const localDir = new THREE.Vector3(Math.sin(((s.facing || 0) * Math.PI) / 180), 0, Math.cos(((s.facing || 0) * Math.PI) / 180)).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      const facing = ((Math.atan2(localDir.x, -localDir.z) * 180) / Math.PI + 360) % 360;
      engine.slots[k].push({ ...s, pos: [v.x, v.y, v.z], facing, tag: s.tag || group.name });
    }
  }
}
