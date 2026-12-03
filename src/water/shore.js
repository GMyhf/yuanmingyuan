// 水面网格与岸边湿痕。
//  buildWaterGeometry()：只在 waterSDF 附近（含岸坡）铺水面网格，避免一张 6 km 的大平面在远处与地形 z-fighting。
//  buildShoreWet()：沿岸线贴在实际地形（捕获的高度图）上的一条薄带，乘法混合压暗：
//     水线以上 0–0.45 m 的湿泥/湿石痕、水线处一道细的藻绿色水渍线，边缘按噪声参差。
import * as THREE from 'three';
import { waterSDF } from '../world/heightfield.js';
import { NOISE_GLSL } from '../core/glsl.js';

// 水系包围盒（世界米）：圆明园 + 长春园 + 绮春园
export const WATER_BOUNDS = [-720, -760, 2200, 1120];

/** 粗网格扫描 waterSDF，返回 { cell, nx, nz, x0, z0, sdf(Float32Array 顶点) } */
export function scanWater(cell = 8, bounds = WATER_BOUNDS) {
  const [x0, z0, x1, z1] = bounds;
  const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell);
  const sdf = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) sdf[j * (nx + 1) + i] = waterSDF(x0 + i * cell, z0 + j * cell);
  return { cell, nx, nz, x0, z0, sdf };
}

/** 水面：sdf 小于 margin 的格子都铺上（岸坡下的部分被地形遮住） */
export function buildWaterGeometry(scan, level = 0, margin = 14) {
  const { cell, nx, nz, x0, z0, sdf } = scan;
  const pos = [], idx = [];
  const vmap = new Int32Array((nx + 1) * (nz + 1)).fill(-1);
  const vid = (i, j) => {
    const k = j * (nx + 1) + i;
    if (vmap[k] < 0) { vmap[k] = pos.length / 3; pos.push(x0 + i * cell, level, z0 + j * cell); }
    return vmap[k];
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = sdf[j * (nx + 1) + i], b = sdf[j * (nx + 1) + i + 1], c = sdf[(j + 1) * (nx + 1) + i], d = sdf[(j + 1) * (nx + 1) + i + 1];
    if (Math.min(a, b, c, d) > margin) continue;
    const v00 = vid(i, j), v10 = vid(i + 1, j), v01 = vid(i, j + 1), v11 = vid(i + 1, j + 1);
    idx.push(v00, v01, v10, v10, v01, v11);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const n = new Float32Array(pos.length); for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

const WET_VERT = /* glsl */`
varying vec3 vW;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }
`;
const WET_FRAG = /* glsl */`
varying vec3 vW;
uniform float uLevel;
uniform sampler2D tH; uniform vec4 uHB;
${NOISE_GLSL}
void main(){
  vec2 uv = (vW.xz - uHB.xy) / (uHB.zw - uHB.xy);
  float h = texture(tH, uv).r - uLevel;          // 该处地形高出水面多少
  float n = cgVnoise2(vW.xz * 0.35) * 0.6 + cgVnoise2(vW.xz * 1.7) * 0.4;
  float top = 0.22 + 0.28 * n;                     // 湿痕上缘参差
  float wet = 1.0 - smoothstep(top * 0.55, top, h);
  wet *= smoothstep(-0.25, 0.02, h);               // 水下部分交给吸收 pass
  // 水线处一道细的藻绿/泥褐水渍
  float line = exp(-pow((h - 0.04 - 0.03 * n) / 0.035, 2.0));
  vec3 m = mix(vec3(1.0), vec3(0.58, 0.56, 0.50), wet);
  m *= mix(vec3(1.0), vec3(0.62, 0.66, 0.52), line * 0.8);
  gl_FragColor = vec4(m, 1.0);
}
`;

/**
 * 岸边湿痕网格：在 |sdf| 较小的格子里按 fine 步长细分，高度取捕获的地形网格高度（+ 抬高量），
 * 只保留地形高度在水线附近的三角形。
 */
export function buildShoreWet(scan, map, { level = 0, step = 1.5, lift = 0.06 } = {}) {
  const { cell, nx, nz, x0, z0, sdf } = scan;
  const sub = Math.max(1, Math.round(cell / step)), st = cell / sub;
  const pos = [], idx = [];
  const H = (x, z) => map.sample(x, z);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = sdf[j * (nx + 1) + i], b = sdf[j * (nx + 1) + i + 1], c = sdf[(j + 1) * (nx + 1) + i], d = sdf[(j + 1) * (nx + 1) + i + 1];
    if (Math.min(a, b, c, d) > 16 || Math.max(a, b, c, d) < -22) continue;
    const cx = x0 + i * cell, cz = z0 + j * cell;
    // 本格的细分顶点高度
    const hs = new Float32Array((sub + 1) * (sub + 1));
    let any = false;
    for (let v = 0; v <= sub; v++) for (let u = 0; u <= sub; u++) {
      const h = H(cx + u * st, cz + v * st);
      hs[v * (sub + 1) + u] = h ?? 99;
    }
    for (let v = 0; v < sub; v++) for (let u = 0; u < sub; u++) {
      const k = v * (sub + 1) + u;
      const q = [hs[k], hs[k + 1], hs[k + sub + 1], hs[k + sub + 2]];
      const lo = Math.min(...q) - level, hi = Math.max(...q) - level;
      if (hi < -0.3 || lo > 0.6) continue;
      any = true;
      const base = pos.length / 3;
      for (const [du, dv, hh] of [[0, 0, q[0]], [1, 0, q[1]], [0, 1, q[2]], [1, 1, q[3]]]) {
        pos.push(cx + (u + du) * st, hh + lift, cz + (v + dv) * st);
      }
      idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
    void any;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    name: 'shoreWet',
    uniforms: { uLevel: { value: level }, tH: { value: map.tex }, uHB: { value: new THREE.Vector4(...map.bounds) } },
    vertexShader: WET_VERT, fragmentShader: WET_FRAG,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    fog: false,
  });
  const m = new THREE.Mesh(g, mat);
  m.name = 'shoreWet';
  m.renderOrder = -22;
  m.userData.noPatch = true; m.userData.isWater = true;
  m.castShadow = m.receiveShadow = false;
  m.userData.castShadow = false; m.userData.receiveShadow = false;
  return m;
}
