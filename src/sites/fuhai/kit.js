// 构建工具箱：按材质分组的 MeshBuilder 集合 → 每个材质一个合并网格（按分区分块，便于视锥剔除）。
// 用法：const kit = new Kit('pengdao'); kit.b('marble').push()...; kit.finish(engine)
import * as THREE from 'three';
import { MeshBuilder } from './geom.js';
import * as M from './mats.js';

const FACTORY = {
  marble: M.marble, revet: M.revetment, ground: M.ground, glazed: M.glazed,
  timber: M.timber, walls: M.walls, gold: M.gold, void: M.voidMat,
};

export class Kit {
  /** o.mats：按材质键覆盖材质工厂（第 7 轮近景精模：{ marble: M.marbleNear }） */
  constructor(name, o = {}) { this.name = name; this.builders = new Map(); this.tris = 0; this.mats = o.mats || null; }
  /** 取某材质的 builder（不存在则新建） */
  b(mat) {
    let mb = this.builders.get(mat);
    if (!mb) { mb = new MeshBuilder(); this.builders.set(mat, mb); }
    return mb;
  }
  /** 对所有 builder 同步施加同一个变换（建筑放置用）。fn(mb) 在 push 之后调用 */
  pushAll(x, y, z, rotY = 0) {
    for (const k of Object.keys(FACTORY)) { const mb = this.b(k); mb.push(); mb.translate(x, y, z); if (rotY) mb.rotateY(rotY); }
  }
  popAll() { for (const k of Object.keys(FACTORY)) this.b(k).pop(); }
  /** 生成网格并加入场景；返回 Group */
  finish(engine, { castShadow = true } = {}) {
    const g = new THREE.Group();
    g.name = 'fuhai-' + this.name;
    for (const [k, mb] of this.builders) {
      if (mb.empty) continue;
      const mesh = new THREE.Mesh(mb.geometry(), (this.mats?.[k] || FACTORY[k])());
      mesh.name = `fuhai-${this.name}-${k}`;
      mesh.castShadow = castShadow && k !== 'ground';
      mesh.receiveShadow = true;
      this.tris += mb.triangles;
      g.add(mesh);
    }
    engine.add(g, { castShadow, receiveShadow: true });
    // engine.add 会把 castShadow 设到所有子网格：地面不投影
    g.traverse((m) => { if (m.isMesh && m.name.endsWith('-ground')) m.castShadow = false; });
    return g;
  }
}
