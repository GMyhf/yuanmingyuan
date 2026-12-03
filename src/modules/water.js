// WATER（阶段 0 占位）：常水位 y = 0 的单张水面。water 代理会换成正式水面
// （平面反射、波纹、岸边泡沫、荷叶荷花等）。
import * as THREE from 'three';
import { WATER_LEVEL } from '../world/layout.js';

export async function build(engine) {
  const geo = new THREE.PlaneGeometry(6000, 4000).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshPhysicalMaterial({ color: 0x1c3a3a, roughness: 0.06, metalness: 0, transmission: 0, ior: 1.33 });
  mat.name = 'waterPlaceholder';
  const m = new THREE.Mesh(geo, mat);
  m.position.set(750, WATER_LEVEL, 150);
  engine.add(m, { receiveShadow: true });
}

export async function test(engine) {
  await build(engine);
  return { views: [{ pos: [0, 40, 300], target: [0, 0, 0], fov: 45 }] };
}
