// TERRAIN（阶段 0 占位）：按 heightAt() 生成两层网格（园区近景 + 园外远景）。
// terrain 代理会替换为正式实现（岸线驳岸、草地/土路/叠石材质、远山侵蚀、LOD），保持 build/test 签名。
import * as THREE from 'three';
import { heightAt } from '../world/heightfield.js';
import { proceduralMaterial } from '../core/materials.js';

function grid(x0, z0, x1, z1, step) {
  const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + (x0 + x1) / 2, z = p.getZ(i) + (z0 + z1) / 2;
    p.setXYZ(i, x, heightAt(x, z), z);
  }
  g.computeVertexNormals();
  return g;
}

function groundMaterial() {
  return proceduralMaterial({
    name: 'groundPlaceholder',
    params: { color: 0xffffff, roughness: 0.95 },
    // 草地 → 湿岸泥土 → 水下淤泥，按高度过渡；远山偏灰褐
    color: `float n = cgVfbm2(cgP.xz * 0.02, 4);
            vec3 grass = mix(vec3(0.07, 0.10, 0.035), vec3(0.11, 0.13, 0.05), n);
            vec3 mud = vec3(0.13, 0.11, 0.08);
            vec3 rock = vec3(0.16, 0.15, 0.13);
            vec3 c = mix(mud, grass, smoothstep(0.4, 1.1, cgP.y));
            c = mix(c, rock, smoothstep(60.0, 400.0, cgP.y));
            diffuseColor.rgb = c;`,
  });
}

export async function build(engine) {
  const q = engine.quality;
  const mat = groundMaterial();
  const near = new THREE.Mesh(grid(-900, -1000, 2400, 1300, q.terrainRes >= 1 ? 3 : 5), mat);
  const far = new THREE.Mesh(grid(-26000, -26000, 26000, 26000, q.terrainRes >= 1 ? 100 : 160), mat);
  far.position.y = -0.6; // 远景网格略低，避免与近景网格 z-fighting
  engine.add(near, { receiveShadow: true });
  engine.add(far, { receiveShadow: true });
}

export async function test(engine) {
  await build(engine);
  return { views: [{ pos: [-300, 220, 600], target: [300, 0, -100], fov: 45 }] };
}
